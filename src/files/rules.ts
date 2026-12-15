/**
 * File upload rules (spec 0019). Pure, shared by the composer, the upload route and the
 * read step, so both sides refuse the same files with the same words.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_PAGES = 50;
export const MAX_FILES_PER_CHAT = 5;
export const MAX_READS_PER_TURN = 3;
export const MAX_READS_PER_DAY = 10;
export const READ_TIMEOUT_MS = 60_000;
export const MAX_TEXT_CHARS = 200_000;
export const CONTEXT_TOKEN_CAP = 20_000;
export const UNSENT_TTL_HOURS = 24;
/** A `reading` row older than this was left by a function that died: read it again. */
export const STALE_READING_MINUTES = 5;

export const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const FILE_KINDS = {
  pdf: { contentType: "application/pdf", label: "PDF" },
  csv: { contentType: "text/csv", label: "CSV" },
  xlsx: { contentType: XLSX_TYPE, label: "Excel sheet" },
  jpg: { contentType: "image/jpeg", label: "photo" },
  png: { contentType: "image/png", label: "photo" },
} as const;

export type FileKind = keyof typeof FILE_KINDS;
export type StoredContentType = (typeof FILE_KINDS)[FileKind]["contentType"];

export const ALLOWED_CONTENT_TYPES: readonly StoredContentType[] = [
  ...new Set(Object.values(FILE_KINDS).map((k) => k.contentType)),
];

export const ACCEPT_ATTRIBUTE = ".pdf,.csv,.xlsx,.jpg,.jpeg,.png";

const EXTENSIONS: Readonly<Record<string, FileKind>> = {
  pdf: "pdf",
  csv: "csv",
  xlsx: "xlsx",
  jpg: "jpg",
  jpeg: "jpg",
  png: "png",
};

/** Browsers label CSV files many ways; any of these with a `.csv` name is a CSV. */
const CSV_LABELS = new Set([
  "",
  "text/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "application/csv",
]);

/**
 * The stored type for a picked file, from its extension (spec 0019: the byte check at
 * read time is the real guard), or null when the type is not allowed.
 */
export const kindOf = (name: string, browserType: string): FileKind | null => {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  const kind = EXTENSIONS[ext];
  if (!kind) return null;
  if (kind === "csv") return CSV_LABELS.has(browserType) ? "csv" : null;
  const expected = FILE_KINDS[kind].contentType;
  return browserType === "" || browserType === expected ? kind : null;
};

export type FileRefusal =
  | { readonly code: "wrong_type" }
  | { readonly code: "too_big" }
  | { readonly code: "too_many" }
  | { readonly code: "empty" };

/** Why a file cannot be attached, or null when it can (AC-3). */
export const refusalOf = (
  file: { readonly name: string; readonly size: number; readonly type: string },
  filesInChat: number,
): FileRefusal | null => {
  if (kindOf(file.name, file.type) === null) return { code: "wrong_type" };
  if (file.size <= 0) return { code: "empty" };
  if (file.size > MAX_FILE_BYTES) return { code: "too_big" };
  if (filesInChat >= MAX_FILES_PER_CHAT) return { code: "too_many" };
  return null;
};

export const refusalCopy = (refusal: FileRefusal): string => {
  switch (refusal.code) {
    case "wrong_type":
      return "You can attach a PDF, a CSV or Excel sheet, or a JPG or PNG photo.";
    case "too_big":
      return "Each file can be at most 10 MB.";
    case "too_many":
      return `A chat can hold at most ${MAX_FILES_PER_CHAT} files. Remove one or start a new chat.`;
    case "empty":
      return "That file is empty.";
    default: {
      const unreachable: never = refusal;
      return unreachable;
    }
  }
};

/**
 * A file name safe to store and show: no path parts or control characters, spaces
 * collapsed, at most 200 characters, never empty.
 */
export const cleanName = (raw: string): string => {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return cleaned === "" || cleaned === "." || cleaned === ".."
    ? "file"
    : cleaned;
};

/** The blob path for a file (spec 0019 invariant). */
export const blobPathname = (userId: string, fileId: string): string =>
  `files/${userId}/${fileId}`;

/** The estimated token count of extracted text: characters divided by 4, rounded up. */
export const estimateTokens = (text: string): number =>
  Math.ceil(text.length / 4);

/** Text cut to the stored cap. */
export const capText = (text: string): string =>
  text.length > MAX_TEXT_CHARS ? text.slice(0, MAX_TEXT_CHARS) : text;
