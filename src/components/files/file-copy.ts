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
