/**
 * `POST /api/files/upload` (spec 0019, AC-1, AC-3, AC-7): the token route for direct
 * uploads from the browser to the private Blob store. The `file` row is made before the
 * token is issued (never in `onUploadCompleted`, which may not arrive), so the five file
 * rule and the owner check run here. Signed in accounts only.
 */
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { headers } from "next/headers";
import { sessionUser } from "@/auth/session";
import { isUniqueViolation } from "@/db/errors";
import * as files from "@/db/queries/files";
import { planUpload } from "@/files/upload-payload";
import { MAX_FILE_BYTES } from "@/files/rules";
import { env } from "@/lib/env";
import { limitKeys, limitStore } from "@/lib/limits";
import { logEvent } from "@/lib/log";

/** Uploads per account per hour (spec 0019, AC-7). */
const UPLOADS_PER_HOUR = 30;
/** A token is good for 10 minutes: long enough for 10 MB on a slow line. */
const TOKEN_MS = 10 * 60 * 1000;

class Refused extends Error {
  constructor(readonly status: number) {
    super("refused");
  }
}

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const token = env.BLOB_READ_WRITE_TOKEN;
  if (!token) return json(503, { code: "uploads_unavailable" });
  const user = await sessionUser(await headers());
  if (user === null || user.isAnonymous) return json(401, { code: "sign_in" });

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return json(400, { code: "bad_request" });
  }
  // Only token requests are handled; completion callbacks are not used (see above).
  if (body.type !== "blob.generate-client-token")
    return json(200, { response: "ok" });

  try {
    const result = await handleUpload({
      token,
      request,
      body,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const plan = planUpload(user.id, pathname, clientPayload);
        if (!plan.ok) throw new Refused(plan.status);
        const hour = new Date().toISOString().slice(0, 13);
        const taken = await limitStore.take(
          "file_upload",
          limitKeys.fileUploads(user.id, hour),
        );
        if (taken !== null && taken > UPLOADS_PER_HOUR) throw new Refused(429);
        const created = await files.createUpload({
          userId: user.id,
          conversationId: plan.row.conversationId,
          fileId: plan.row.fileId,
          blobPathname: plan.row.blobPathname,
          name: plan.row.name,
          contentType: plan.row.contentType,
          sizeBytes: plan.row.sizeBytes,
        });
        if (!created.ok)
          throw new Refused(created.error.code === "other_owner" ? 403 : 409);
        logEvent("file_upload_token", {
          fileId: plan.row.fileId,
          size: plan.row.sizeBytes,
          type: plan.row.contentType,
        });
        return {
          allowedContentTypes: [plan.row.contentType],
          maximumSizeInBytes: Math.min(plan.row.sizeBytes, MAX_FILE_BYTES),
          addRandomSuffix: false,
          allowOverwrite: false,
          validUntil: Date.now() + TOKEN_MS,
        };
      },
    });
    return json(200, result);
  } catch (e) {
    if (e instanceof Refused) return json(e.status, { code: "refused" });
    // A unique path clash means this file id was already used: a repeat request.
    if (
      isUniqueViolation(e, "file_pkey") ||
      isUniqueViolation(e, "file_blob_pathname_unique")
    )
      return json(409, { code: "refused" });
    throw e;
  }
}
