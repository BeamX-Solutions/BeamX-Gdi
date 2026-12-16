/**
 * `POST /api/files/upload` (spec 0019, AC-1, AC-3, AC-7): makes the `file` row, then
 * answers with a presigned PUT URL for the private Neon bucket, so the browser uploads
 * straight to storage. The five file rule and the owner check run here, before any URL
 * exists. A repeat request for the same unsent file gets a fresh URL. Signed in
 * accounts only. The URL is never logged.
 */
import { headers } from "next/headers";
import { sessionUser } from "@/auth/session";
import { isUniqueViolation } from "@/db/errors";
import * as files from "@/db/queries/files";
import { presignUpload, storageReady } from "@/files/blob-store";
import { isRepeatUpload, planUpload } from "@/files/upload-payload";
import { limitKeys, limitStore } from "@/lib/limits";
import { logEvent } from "@/lib/log";

/** Uploads per account per hour (spec 0019, AC-7). */
const UPLOADS_PER_HOUR = 30;

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const refused = (status: number) => json(status, { code: "refused" });

export async function POST(request: Request): Promise<Response> {
  if (!storageReady()) return json(503, { code: "uploads_unavailable" });
  const user = await sessionUser(await headers());
  if (user === null || user.isAnonymous) return json(401, { code: "sign_in" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { code: "bad_request" });
  }
  const plan = planUpload(user.id, body);
  if (!plan.ok) return refused(plan.status);
  const { row } = plan;

  const signed = () =>
    presignUpload(row.blobPathname, row.contentType, row.sizeBytes);

  // A retry (an expired URL, a dropped connection) for a file this user already made.
  const existing = await files.getOwned(user.id, row.fileId);
  if (existing !== null) {
    if (!isRepeatUpload(existing, row)) return refused(409);
    const again = await signed();
    return again === null
      ? json(503, { code: "uploads_unavailable" })
      : json(200, again);
  }

  const hour = new Date().toISOString().slice(0, 13);
  const taken = await limitStore.take(
    "file_upload",
    limitKeys.fileUploads(user.id, hour),
  );
  if (taken !== null && taken > UPLOADS_PER_HOUR) return refused(429);

  try {
    const created = await files.createUpload({
      userId: user.id,
      conversationId: row.conversationId,
      fileId: row.fileId,
      blobPathname: row.blobPathname,
      name: row.name,
      contentType: row.contentType,
      sizeBytes: row.sizeBytes,
    });
    if (!created.ok)
      return refused(created.error.code === "other_owner" ? 403 : 409);
  } catch (e) {
    // A file id another account already used.
    if (
      isUniqueViolation(e, "file_pkey") ||
      isUniqueViolation(e, "file_blob_pathname_unique")
    )
      return refused(409);
    throw e;
  }
  logEvent("file_upload_url", {
    fileId: row.fileId,
    size: row.sizeBytes,
    type: row.contentType,
  });
  const url = await signed();
  return url === null
    ? json(503, { code: "uploads_unavailable" })
    : json(200, url);
}
