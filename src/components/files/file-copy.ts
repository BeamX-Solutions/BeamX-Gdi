import type { FileStatusData } from "@/assistant/part-schemas";

/** A chip's read state: `sent` until the reply reports on it (spec 0019). */
export type ChipState = FileStatusData["state"] | "sent";

/** The short status line under a sent file's name. */
export const fileStateLabel = (
  state: ChipState,
  reason?: FileStatusData["reason"],
): string => {
  switch (state) {
    case "sent":
      return "Sent";
    case "reading":
      return "Reading";
    case "ready":
      return "Read";
    case "limit":
      return "Daily file limit reached";
    case "retry":
      return "Couldn't open it yet, will try again";
    case "missing":
      return "File removed";
    case "failed":
      switch (reason) {
        case "too_many_pages":
          return "Couldn't read: over 50 pages";
        case "password_protected":
          return "Couldn't read: password protected";
        case "unreadable":
        case undefined:
          return "Couldn't read this file";
        default: {
          const unreachable: never = reason;
          return unreachable;
        }
      }
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
};

/** File size in plain units: 820 KB, 3.4 MB. */
export const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** True for the states that mean the model never saw the file. */
export const chipFailed = (state: ChipState): boolean =>
  state === "failed" ||
  state === "limit" ||
  state === "retry" ||
  state === "missing";

/** A file the reply could not use, for the notice card (spec 0019, AC-6, AC-7). */
export type NoticeFile = {
  readonly name: string;
  readonly state: "failed" | "limit" | "retry";
  readonly reason?: FileStatusData["reason"];
};

export type FileNotice = {
  /** `failed`: a file could not be read. `limit`: it waits (the daily cap or storage). */
  readonly tone: "failed" | "limit";
  readonly title: string;
  readonly message: string;
};

const why = (reason: FileStatusData["reason"]): string => {
  switch (reason) {
    case "too_many_pages":
      return "it has more than 50 pages";
    case "password_protected":
      return "it is password protected";
    case "unreadable":
    case undefined:
      return "it is damaged or not the kind of file its name says";
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
};

/** "a.pdf", "a.pdf and b.csv", "a.pdf, b.csv and c.png". */
const names = (files: readonly NoticeFile[]): string => {
  const all = files.map((f) => f.name);
  return all.length <= 1
    ? (all[0] ?? "")
    : `${all.slice(0, -1).join(", ")} and ${all.at(-1) ?? ""}`;
};

/**
 * What the card under a reply says about the files it could not use, or null when every
 * file was read. A limit card says when the client can attach again: after midnight,
 * Lagos time (spec 0019, value sourcing). Pure.
 */
export const fileNoticeCopy = (
  files: readonly NoticeFile[],
): FileNotice | null => {
  const failed = files.filter((f) => f.state === "failed");
  const limited = files.filter((f) => f.state === "limit");
  const waiting = files.filter((f) => f.state === "retry");
  const lines = [
    ...failed.map(
      (f) =>
        `We could not read ${f.name} because ${why(f.reason)}. Try another copy, or paste the figures here.`,
    ),
    ...(limited.length === 0
      ? []
      : [
          `You have used today's 10 file reads, so ${names(limited)} ${limited.length === 1 ? "was" : "were"} not read. You can attach files again after midnight, Lagos time, and we will read ${limited.length === 1 ? "it" : "them"} with your next message then.`,
        ]),
    ...(waiting.length === 0
      ? []
      : [
          `We could not open ${names(waiting)} just now. We will try again with your next message.`,
        ]),
  ];
  if (lines.length === 0) return null;
  const title =
    failed.length > 0
      ? failed.length === 1 && limited.length + waiting.length === 0
        ? "We could not read your file"
        : "Some files could not be read"
      : limited.length > 0
        ? "Daily file limit reached"
        : "Your file is not open yet";
  return {
    tone: failed.length > 0 ? "failed" : "limit",
    title,
    message: lines.join(" "),
  };
};
