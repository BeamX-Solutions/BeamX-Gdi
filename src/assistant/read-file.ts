/**
 * Reading the files a chat message sends (spec 0019, "How a read works"). Runs in the
 * chat turn before the model call: each file is claimed once (AC-14), counted against the
 * daily cap (AC-7), checked by its first bytes (AC-3), turned into text once and stored
 * (AC-4). Every I/O step comes in through `deps`, so the rules are tested with fakes.
 *
 * Never throws: a file that cannot be read ends `failed` with a reason, its daily slot
 * given back (AC-6), and the turn goes on.
 */
import { PDFDocument } from "pdf-lib";
import type { FileMeta, ReadFailure } from "@/db/queries/files";
import { csvToText } from "@/files/csv";
import {
  capText,
  estimateTokens,
  MAX_PDF_PAGES,
  MAX_READS_PER_TURN,
  READ_TIMEOUT_MS,
  type StoredContentType,
} from "@/files/rules";
import { bytesMatch } from "@/files/sniff";
import { xlsxToText } from "@/files/xlsx";

/** What the client sees for one file this turn (the `data-file-status` part). */
export type FileReadState =
  | { readonly fileId: string; readonly state: "ready" }
  | { readonly fileId: string; readonly state: "reading" }
  | {
      readonly fileId: string;
      readonly state: "failed";
      readonly reason: ReadFailure;
    }
  /** The daily cap was reached; the file stays and can be read tomorrow (AC-7). */
  | { readonly fileId: string; readonly state: "limit" }
  /** Storage did not answer; the file goes back to `uploaded` and the next turn retries. */
  | { readonly fileId: string; readonly state: "retry" }
  /** Not this user's file, not in this chat, or removed (AC-15). */
  | { readonly fileId: string; readonly state: "missing" };

/** What the model read step returns: the text, or that the model could not read it. */
export type Transcribed =
  { readonly ok: true; readonly text: string } | { readonly ok: false };

export type FileReadDeps = {
  readonly forTurn: (
    ownerId: string,
    conversationId: string,
    fileIds: readonly string[],
  ) => Promise<readonly FileMeta[]>;
  readonly claimRead: (
    ownerId: string,
    fileId: string,
    messageId: string,
  ) => Promise<boolean>;
  readonly releaseRead: (fileId: string) => Promise<void>;
  readonly markReady: (
    fileId: string,
    result: {
      readonly text: string;
      readonly tokens: number;
      readonly pageCount: number | null;
    },
  ) => Promise<void>;
  readonly markFailed: (
    fileId: string,
    reason: ReadFailure,
    pageCount: number | null,
  ) => Promise<void>;
  /** The object's bytes, checked against the row's size (see `fetchObject`). */
  readonly fetchObject: (
    pathname: string,
    expectedSize: number,
  ) => Promise<
    | { readonly ok: true; readonly bytes: Uint8Array }
    | {
        readonly ok: false;
        readonly error: "missing" | "wrong_size" | "transient";
      }
  >;
  /** Reserves one of today's reads; false when the cap is reached. */
  readonly takeDailyRead: (ownerId: string) => Promise<boolean>;
  readonly giveBackDailyRead: (ownerId: string) => Promise<void>;
  /** A PDF or photo read by the `helper` model (records its own usage). */
  readonly transcribe: (input: {
    readonly fileId: string;
    readonly ownerId: string;
    readonly conversationId: string;
    readonly bytes: Uint8Array;
    readonly contentType: "application/pdf" | "image/jpeg" | "image/png";
    readonly signal: AbortSignal;
  }) => Promise<Transcribed>;
  readonly log: (
    event: string,
    fields: Readonly<Record<string, string | number | boolean | null>>,
  ) => void;
  readonly now: () => number;
};

type Extracted =
  | {
      readonly ok: true;
      readonly text: string;
      readonly pageCount: number | null;
    }
  | {
      readonly ok: false;
      readonly reason: ReadFailure;
      readonly pageCount: number | null;
    };

const failed = (
  reason: ReadFailure,
  pageCount: number | null = null,
): Extracted => ({ ok: false, reason, pageCount });

/** Page count and encryption of a PDF, by `pdf-lib` (spec 0019, step 4). */
export const pdfFacts = async (
  bytes: Uint8Array,
): Promise<
  | { readonly ok: true; readonly pages: number }
  | { readonly ok: false; readonly reason: ReadFailure }
> => {
  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    if (doc.isEncrypted) return { ok: false, reason: "password_protected" };
    return { ok: true, pages: doc.getPageCount() };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
};

const extract = async (
  deps: FileReadDeps,
  file: FileMeta,
  bytes: Uint8Array,
  signal: AbortSignal,
): Promise<Extracted> => {
  const contentType = file.contentType as StoredContentType;
  if (!bytesMatch(bytes, contentType)) return failed("unreadable");
  const model = async (
    type: "application/pdf" | "image/jpeg" | "image/png",
    pageCount: number | null,
  ): Promise<Extracted> => {
    const read = await deps.transcribe({
      fileId: file.id,
      ownerId: file.userId,
      conversationId: file.conversationId,
      bytes,
      contentType: type,
      signal,
    });
    return read.ok && read.text.trim() !== ""
      ? { ok: true, text: read.text, pageCount }
      : failed("unreadable", pageCount);
  };
  switch (contentType) {
    case "text/csv": {
      const text = csvToText(new TextDecoder("utf-8").decode(bytes));
      return text === ""
        ? failed("unreadable")
        : { ok: true, text, pageCount: null };
    }
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
      const sheet = await xlsxToText(bytes);
      return sheet.ok && sheet.text !== ""
        ? { ok: true, text: sheet.text, pageCount: null }
        : failed("unreadable");
    }
    case "application/pdf": {
      const facts = await pdfFacts(bytes);
      if (!facts.ok) return failed(facts.reason);
      if (facts.pages > MAX_PDF_PAGES)
        return failed("too_many_pages", facts.pages);
      return model("application/pdf", facts.pages);
    }
    case "image/jpeg":
    case "image/png":
      return model(contentType, null);
    default: {
      const unreachable: never = contentType;
      return unreachable;
    }
  }
};

const withTimeout = async <T>(
  work: (signal: AbortSignal) => Promise<T>,
  onTimeout: T,
): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(onTimeout);
    }, READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
};

const readOne = async (
  deps: FileReadDeps,
  input: { readonly ownerId: string; readonly messageId: string },
  file: FileMeta,
): Promise<FileReadState> => {
  if (file.status === "ready") return { fileId: file.id, state: "ready" };
  if (file.status === "failed")
    return {
      fileId: file.id,
      state: "failed",
      reason: (file.failureReason as ReadFailure | null) ?? "unreadable",
    };
  const started = deps.now();
  const log = (outcome: string, tokens: number) =>
    deps.log("file_read", {
      fileId: file.id,
      size: file.sizeBytes,
      type: file.contentType,
      tokens,
      outcome,
      ms: deps.now() - started,
    });

  // Another request (a resend, a second tab) is reading it: that one finishes it.
  if (!(await deps.claimRead(input.ownerId, file.id, input.messageId)))
    return { fileId: file.id, state: "reading" };
  if (!(await deps.takeDailyRead(input.ownerId))) {
    await deps.releaseRead(file.id);
    log("limit", 0);
    return { fileId: file.id, state: "limit" };
  }

  const fail = async (reason: ReadFailure, pageCount: number | null) => {
    await deps.markFailed(file.id, reason, pageCount).catch(() => undefined);
    await deps.giveBackDailyRead(input.ownerId).catch(() => undefined);
    log(reason, 0);
    return { fileId: file.id, state: "failed", reason } as const;
  };

  try {
    const fetched = await deps.fetchObject(file.blobPathname, file.sizeBytes);
    if (!fetched.ok && fetched.error === "transient") {
      // Not the file's fault: give the claim and the slot back for the next turn.
      await deps.releaseRead(file.id).catch(() => undefined);
      await deps.giveBackDailyRead(input.ownerId).catch(() => undefined);
      log("retry", 0);
      return { fileId: file.id, state: "retry" };
    }
    if (!fetched.ok) return await fail("unreadable", null);
    const { bytes } = fetched;
    const result = await withTimeout(
      (signal) => extract(deps, file, bytes, signal),
      failed("unreadable"),
    );
    if (!result.ok) return await fail(result.reason, result.pageCount);
    const text = capText(result.text);
    const tokens = estimateTokens(text);
    await deps.markReady(file.id, {
      text,
      tokens,
      pageCount: result.pageCount,
    });
    log("ready", tokens);
    return { fileId: file.id, state: "ready" };
  } catch {
    return fail("unreadable", null);
  }
};

/**
 * Reads the files a message sends, at most 3, in parallel. Ids not found for this user
 * and chat are `missing`. The states come back in the order of `fileIds`.
 */
export const readTurnFiles = async (
  deps: FileReadDeps,
  input: {
    readonly ownerId: string;
    readonly conversationId: string;
    readonly messageId: string;
    readonly fileIds: readonly string[];
  },
): Promise<readonly FileReadState[]> => {
  const ids = [...new Set(input.fileIds)].slice(0, MAX_READS_PER_TURN);
  if (ids.length === 0) return [];
  const rows = await deps.forTurn(input.ownerId, input.conversationId, ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return Promise.all(
    ids.map((id) => {
      const file = byId.get(id);
      return file === undefined
        ? Promise.resolve<FileReadState>({ fileId: id, state: "missing" })
        : readOne(deps, input, file);
    }),
  );
};
