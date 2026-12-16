/**
 * The upload route's checks on what the browser sends (spec 0019, AC-3). Pure: the
 * route passes the session user and the JSON body, and gets back the row to create (with
 * the object key the server picks) or the status to answer with.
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

export const planUpload = (userId: string, body: unknown): UploadPlan => {
  const payload = uploadPayloadSchema.safeParse(body);
  if (!payload.success) return { ok: false, status: 400 };
  const p = payload.data;
  const kind = kindOf(p.name, p.contentType);
  if (kind === null) return { ok: false, status: 415 };
  if (p.size <= 0) return { ok: false, status: 400 };
  if (p.size > MAX_FILE_BYTES) return { ok: false, status: 413 };
  return {
    ok: true,
    row: {
      fileId: p.fileId,
      conversationId: p.conversationId,
      // The server picks the key: always under the session user.
      blobPathname: blobPathname(userId, p.fileId),
      name: cleanName(p.name),
      contentType: FILE_KINDS[kind].contentType,
      sizeBytes: p.size,
    },
  };
};

/**
 * A repeat request for a file already made (spec 0019): the same user, the same chat,
 * still `uploaded` and not yet sent gets a fresh upload URL instead of 409.
 */
export const isRepeatUpload = (
  existing: {
    readonly conversationId: string;
    readonly status: string;
    readonly messageId: string | null;
    readonly contentType: string;
    readonly sizeBytes: number;
  },
  row: {
    readonly conversationId: string;
    readonly contentType: string;
    readonly sizeBytes: number;
  },
): boolean =>
  existing.conversationId === row.conversationId &&
  existing.status === "uploaded" &&
  existing.messageId === null &&
  existing.contentType === row.contentType &&
  existing.sizeBytes === row.sizeBytes;
