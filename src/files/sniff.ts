/**
 * The true type of a file from its first bytes (spec 0019, AC-3). Pure. A file whose
 * bytes do not match its stored type is `unreadable`, whatever its name says.
 */
import type { StoredContentType } from "./rules";
import { XLSX_TYPE } from "./rules";

const startsWith = (bytes: Uint8Array, sig: readonly number[]): boolean =>
  sig.every((b, i) => bytes[i] === b);

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const ZIP = [0x50, 0x4b, 0x03, 0x04];

/** Valid UTF-8 with no NUL bytes: what a CSV must be. */
const isText = (bytes: Uint8Array): boolean => {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
};

export const bytesMatch = (
  bytes: Uint8Array,
  contentType: StoredContentType,
): boolean => {
  switch (contentType) {
    case "application/pdf":
      return startsWith(bytes, PDF);
    case "image/png":
      return startsWith(bytes, PNG);
    case "image/jpeg":
      return startsWith(bytes, JPEG);
    case XLSX_TYPE:
      return startsWith(bytes, ZIP);
    case "text/csv":
      return bytes.length > 0 && isText(bytes);
    default: {
      const unreachable: never = contentType;
      return unreachable;
    }
  }
};
