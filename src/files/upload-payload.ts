/**
 * The upload route's checks on what the browser sends (spec 0019, AC-3). Pure: the
 * route passes the session user, the pathname and the client payload, and gets back the
 * row to create or the status to answer with.
 */
import { z } from "zod";
import {
  blobPathname,
  cleanName,
  FILE_KINDS,
  kindOf,
  MAX_FILE_BYTES,
  type StoredContentType,
} from "./rules";

export const uploadPayloadSchema = z.object({
  conversationId: z.uuid(),
  fileId: z.uuid(),
  name: z.string().min(1).max(1000),
  size: z.int().nonnegative(),
  contentType: z.string().max(200),
});

export type UploadPayload = z.infer<typeof uploadPayloadSchema>;

export type UploadPlan =
  | {
      readonly ok: true;
      readonly row: {
        readonly fileId: string;
        readonly conversationId: string;
        readonly blobPathname: string;
        readonly name: string;
        readonly contentType: StoredContentType;
        readonly sizeBytes: number;
      };
    }
  | { readonly ok: false; readonly status: 400 | 413 | 415 };

export const planUpload = (
  userId: string,
  pathname: string,
  clientPayload: string | null,
): UploadPlan => {
  let raw: unknown;
  try {
    raw = JSON.parse(clientPayload ?? "");
  } catch {
    return { ok: false, status: 400 };
  }
  const payload = uploadPayloadSchema.safeParse(raw);
  if (!payload.success) return { ok: false, status: 400 };
  const p = payload.data;
  // The browser picks the path; it must be this user's path for this file id.
  if (pathname !== blobPathname(userId, p.fileId))
    return { ok: false, status: 400 };
  const kind = kindOf(p.name, p.contentType);
  if (kind === null) return { ok: false, status: 415 };
  if (p.size <= 0) return { ok: false, status: 400 };
  if (p.size > MAX_FILE_BYTES) return { ok: false, status: 413 };
  return {
    ok: true,
    row: {
      fileId: p.fileId,
      conversationId: p.conversationId,
      blobPathname: pathname,
      name: cleanName(p.name),
      contentType: FILE_KINDS[kind].contentType,
      sizeBytes: p.size,
    },
  };
};
