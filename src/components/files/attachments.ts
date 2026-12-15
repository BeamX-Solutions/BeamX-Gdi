/**
 * The composer's attachment rules (spec 0019, AC-1, AC-3), pure so they are unit
 * tested. The upload route checks the same rules again on its own.
 */
import type { FileData } from "@/assistant/part-schemas";
import {
  FILE_KINDS,
  kindOf,
  MAX_READS_PER_TURN,
  refusalCopy,
  refusalOf,
} from "@/files/rules";

/** A file waiting in the composer: uploading, uploaded, or failed to upload. */
export type Attachment = FileData & {
  readonly status: "uploading" | "done" | "error";
};

export type PickPlan = {
  /** The files to upload, with their stored type. */
  readonly accept: readonly { readonly file: File; readonly data: FileData }[];
  /** A plain line naming the first rule a refused file broke, or null. */
  readonly notice: string | null;
};

const PER_MESSAGE_NOTICE = `You can send up to ${MAX_READS_PER_TURN} files in one message.`;

/**
 * Splits picked files into the ones to upload and a notice for the rest. `inChat`
 * counts the files the chat already holds (sent ones plus those in the composer).
 */
export const planPick = (
  files: readonly File[],
  inChat: number,
  inComposer: number,
  makeId: () => string,
): PickPlan => {
  const accept: { file: File; data: FileData }[] = [];
  let notice: string | null = null;
  for (const file of files) {
    const refusal = refusalOf(file, inChat + accept.length);
    const kind = kindOf(file.name, file.type);
    if (refusal !== null || kind === null) {
      notice ??= refusal === null ? null : refusalCopy(refusal);
      continue;
    }
    if (inComposer + accept.length >= MAX_READS_PER_TURN) {
      notice ??= PER_MESSAGE_NOTICE;
      continue;
    }
    accept.push({
      file,
      data: {
        fileId: makeId(),
        name: file.name.slice(0, 200) || "file",
        contentType: FILE_KINDS[kind].contentType,
        size: file.size,
      },
    });
  }
  return { accept, notice };
};

/** True while any file is still uploading: Send waits for it. */
export const uploading = (items: readonly Attachment[]): boolean =>
  items.some((a) => a.status === "uploading");

/** The `data-file` parts a sent message carries: only finished uploads. */
export const sentFiles = (items: readonly Attachment[]): readonly FileData[] =>
  items
    .filter((a) => a.status === "done")
    .map(({ fileId, name, contentType, size }) => ({
      fileId,
      name,
      contentType,
      size,
    }));

/**
 * The copy for a failed upload, from the token route status (spec 0019 API table), or
 * null when the request never got an answer.
 */
export const uploadFailureCopy = (status: number | null): string => {
  switch (status) {
    case 409:
      return refusalCopy({ code: "too_many" });
    case 413:
      return refusalCopy({ code: "too_big" });
    case 415:
      return refusalCopy({ code: "wrong_type" });
    case 429:
      return "You have attached a lot of files this hour. Try again later.";
    case 401:
      return "Your session ended. Sign in again to attach files.";
    case 503:
      return "Attaching files is not available right now.";
    case null:
    default:
      return "That file didn't upload. Check your connection and try again.";
  }
};
