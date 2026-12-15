/**
 * Server only. The private Blob store behind client files (spec 0019). Every call is a
 * no op or null when `BLOB_READ_WRITE_TOKEN` is not set (local runs without a store).
 */
import { del, get, list } from "@vercel/blob";
import { env } from "@/lib/env";

/** The blob's stream and its size, or null when it is missing. */
export const openBlob = async (
  pathname: string,
): Promise<{ stream: ReadableStream<Uint8Array>; size: number } | null> => {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token) return null;
  const found = await get(pathname, {
    access: "private",
    token,
    useCache: false,
  });
  if (found === null || found.statusCode !== 200) return null;
  return { stream: found.stream, size: found.blob.size };
};

/** The blob's bytes, or null when it is missing. */
export const fetchBlob = async (
  pathname: string,
): Promise<Uint8Array | null> => {
  const opened = await openBlob(pathname);
  return opened === null
    ? null
    : new Uint8Array(await new Response(opened.stream).arrayBuffer());
};

export const deleteBlobs = async (
  pathnames: readonly string[],
): Promise<void> => {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token || pathnames.length === 0) return;
  await del([...pathnames], { token });
};

/** One page of the blobs under `files/`. */
export const listFileBlobs = async (cursor: string | undefined) => {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token) return { blobs: [], cursor: undefined };
  const page = await list({
    prefix: "files/",
    limit: 1000,
    token,
    ...(cursor === undefined ? {} : { cursor }),
  });
  return {
    blobs: page.blobs.map((b) => ({
      pathname: b.pathname,
      uploadedAt: b.uploadedAt,
    })),
    cursor: page.hasMore ? page.cursor : undefined,
  };
};
