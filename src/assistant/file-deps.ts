/**
 * Server only. The real dependencies of the file read step (spec 0019): the files
 * queries, the private Blob store, the daily read counter in Upstash, and the `helper`
 * model with usage recorded through the spend guard.
 */
import { get } from "@vercel/blob";
import * as files from "@/db/queries/files";
import * as usage from "@/db/queries/usage";
import { MAX_READS_PER_DAY } from "@/files/rules";
import { env } from "@/lib/env";
import { lagosDate, limitKeys, limitStore } from "@/lib/limits";
import { logEvent } from "@/lib/log";
import { withSpend } from "@/lib/spend-cap";
import { resolveModel } from "./model-provider";
import type { FileReadDeps } from "./read-file";
import { createTranscribe } from "./read-file-model";

/** The private blob's bytes, or null when it is missing (or Blob is not set up). */
export const fetchBlob = async (
  pathname: string,
): Promise<Uint8Array | null> => {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token) return null;
  const found = await get(pathname, {
    access: "private",
    token,
    useCache: false,
  });
  if (found === null || found.statusCode !== 200) return null;
  return new Uint8Array(await new Response(found.stream).arrayBuffer());
};

const readsKey = (ownerId: string) =>
  limitKeys.fileReads(ownerId, lagosDate(new Date()));

export const fileReadDeps: FileReadDeps = {
  forTurn: files.forTurn,
  claimRead: files.claimRead,
  releaseRead: files.releaseRead,
  markReady: files.markReady,
  markFailed: files.markFailed,
  fetchBlob,
  // A Redis error lets the read through (null), like every other limit (spec 0008).
  takeDailyRead: async (ownerId) => {
    const taken = await limitStore.take("file_read", readsKey(ownerId));
    if (taken === null || taken <= MAX_READS_PER_DAY) return true;
    await limitStore.giveBack("file_read", readsKey(ownerId));
    return false;
  },
  giveBackDailyRead: (ownerId) =>
    limitStore.giveBack("file_read", readsKey(ownerId)),
  transcribe: createTranscribe({
    model: () => resolveModel("helper"),
    recordUsage: withSpend(usage.record),
    log: logEvent,
  }),
  log: logEvent,
  now: () => Date.now(),
};
