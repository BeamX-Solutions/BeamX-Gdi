"use client";

import { put } from "@vercel/blob/client";
import { useRef, useState } from "react";
import type { FileData } from "@/assistant/part-schemas";
import { newId } from "@/db/id";
import { blobPathname } from "@/files/rules";
import { planPick, uploadFailureCopy, type Attachment } from "./attachments";

const UPLOAD_ROUTE = "/api/files/upload";

/**
 * Asks the token route for a client token. The route speaks `handleUpload`'s event
 * format; calling it here (not through `upload()`) keeps its status, so the refusal
 * copy can name the rule that was broken.
 */
const clientToken = async (
  pathname: string,
  payload: string,
  signal: AbortSignal,
): Promise<
  { ok: true; token: string } | { ok: false; status: number | null }
> => {
  try {
    const res = await fetch(UPLOAD_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "blob.generate-client-token",
        payload: { pathname, clientPayload: payload, multipart: false },
      }),
      signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const body: unknown = await res.json();
    const token =
      typeof body === "object" && body !== null && "clientToken" in body
        ? body.clientToken
        : null;
    return typeof token === "string"
      ? { ok: true, token }
      : { ok: false, status: null };
  } catch {
    return { ok: false, status: null };
  }
};

const removeFile = (fileId: string) =>
  fetch(`/api/files/${fileId}`, { method: "DELETE" }).catch(() => undefined);

export type AttachmentsState = {
  readonly items: readonly Attachment[];
  readonly notice: string | null;
  readonly pick: (files: readonly File[]) => void;
  readonly remove: (fileId: string) => void;
  readonly dismissNotice: () => void;
  /** Empties the composer after a send; the files now belong to the message. */
  readonly clear: () => void;
};

/**
 * The files waiting in the composer (spec 0019, AC-1, AC-15). Each one uploads straight
 * to the private Blob store as soon as it is picked; Send waits for the uploads.
 */
export function useAttachments({
  conversationId,
  userId,
  sentInChat,
}: {
  readonly conversationId: string;
  /** The signed in account, or null for a guest (who never uploads). */
  readonly userId: string | null;
  /** Files already sent in this chat (they count toward the 5 file rule). */
  readonly sentInChat: number;
}): AttachmentsState {
  const [items, setItems] = useState<readonly Attachment[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const uploads = useRef(new Map<string, AbortController>());

  const setStatus = (fileId: string, status: Attachment["status"]) =>
    setItems((list) =>
      list.map((a) => (a.fileId === fileId ? { ...a, status } : a)),
    );

  const start = async (user: string, file: File, data: FileData) => {
    const controller = new AbortController();
    uploads.current.set(data.fileId, controller);
    const pathname = blobPathname(user, data.fileId);
    const payload = JSON.stringify({
      conversationId,
      fileId: data.fileId,
      name: file.name,
      size: file.size,
      contentType: data.contentType,
    });
    const token = await clientToken(pathname, payload, controller.signal);
    if (controller.signal.aborted) return;
    if (!token.ok) {
      uploads.current.delete(data.fileId);
      setItems((list) => list.filter((a) => a.fileId !== data.fileId));
      setNotice(uploadFailureCopy(token.status));
      return;
    }
    try {
      await put(pathname, file, {
        access: "private",
        token: token.token,
        contentType: data.contentType,
        abortSignal: controller.signal,
      });
      setStatus(data.fileId, "done");
    } catch {
      if (controller.signal.aborted) return;
      setStatus(data.fileId, "error");
      setNotice(uploadFailureCopy(null));
    } finally {
      uploads.current.delete(data.fileId);
    }
  };

  const pick = (files: readonly File[]) => {
    if (userId === null || files.length === 0) return;
    const plan = planPick(
      files,
      sentInChat + items.length,
      items.length,
      newId,
    );
    setNotice(plan.notice);
    if (plan.accept.length === 0) return;
    setItems((list) => [
      ...list,
      ...plan.accept.map(({ data }) => ({
        ...data,
        status: "uploading" as const,
      })),
    ]);
    for (const { file, data } of plan.accept) void start(userId, file, data);
  };

  const remove = (fileId: string) => {
    uploads.current.get(fileId)?.abort();
    uploads.current.delete(fileId);
    setItems((list) => list.filter((a) => a.fileId !== fileId));
    // The row may exist even when the upload was cut short: delete it either way.
    void removeFile(fileId);
  };

  return {
    items,
    notice,
    pick,
    remove,
    dismissNotice: () => setNotice(null),
    clear: () => setItems([]),
  };
}
