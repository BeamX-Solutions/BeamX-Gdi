"use client";

import { useRef, useState } from "react";
import { z } from "zod";
import type { FileData } from "@/assistant/part-schemas";
import { newId } from "@/db/id";
import { planPick, uploadFailureCopy, type Attachment } from "./attachments";

const UPLOAD_ROUTE = "/api/files/upload";

const uploadUrl = z.object({
  url: z.url(),
  headers: z.record(z.string(), z.string()),
});

type UrlResult =
  | { ok: true; url: string; headers: Record<string, string> }
  | { ok: false; status: number | null };

/** Asks our route for a presigned PUT URL; keeps its status for the refusal copy. */
const askForUrl = async (
  payload: Readonly<Record<string, string | number>>,
  signal: AbortSignal,
): Promise<UrlResult> => {
  try {
    const res = await fetch(UPLOAD_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const body = uploadUrl.safeParse(await res.json());
    return body.success
      ? { ok: true, url: body.data.url, headers: body.data.headers }
      : { ok: false, status: null };
  } catch {
    return { ok: false, status: null };
  }
};

/** Sends the file to storage; the browser sets `Content-Length` from the file itself. */
const putFile = async (
  target: { url: string; headers: Record<string, string> },
  file: File,
  signal: AbortSignal,
): Promise<boolean> => {
  try {
    const res = await fetch(target.url, {
      method: "PUT",
      headers: target.headers,
      body: file,
      signal,
    });
    return res.ok;
  } catch {
    return false;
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
 * to the private bucket through a presigned URL as soon as it is picked; Send waits for
 * the uploads. A refused PUT (an expired URL) asks for a fresh URL once.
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

  const start = async (file: File, data: FileData) => {
    const controller = new AbortController();
    const { signal } = controller;
    uploads.current.set(data.fileId, controller);
    const payload = {
      conversationId,
      fileId: data.fileId,
      name: file.name,
      size: file.size,
      contentType: data.contentType,
    };
    try {
      const first = await askForUrl(payload, signal);
      if (signal.aborted) return;
      if (!first.ok) {
        setItems((list) => list.filter((a) => a.fileId !== data.fileId));
        setNotice(uploadFailureCopy(first.status));
        return;
      }
      let sent = await putFile(first, file, signal);
      if (!sent && !signal.aborted) {
        const again = await askForUrl(payload, signal);
        sent = again.ok && (await putFile(again, file, signal));
      }
      if (signal.aborted) return;
      setStatus(data.fileId, sent ? "done" : "error");
      if (!sent) setNotice(uploadFailureCopy(null));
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
    for (const { file, data } of plan.accept) void start(file, data);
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
