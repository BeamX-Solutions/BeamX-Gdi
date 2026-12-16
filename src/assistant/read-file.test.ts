import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import type { FileMeta } from "@/db/queries/files";
import { pdfFacts, readTurnFiles, type FileReadDeps } from "./read-file";

const OWNER = "0193b3a0-0000-7000-8000-0000000000a1";
const CHAT = "0193b3a0-0000-7000-8000-0000000000c1";
const MSG = "0193b3a0-0000-7000-8000-0000000000e1";

const meta = (id: string, over: Partial<FileMeta> = {}): FileMeta => ({
  id,
  userId: OWNER,
  conversationId: CHAT,
  messageId: null,
  blobPathname: `files/${OWNER}/${id}`,
  originalName: "sales.csv",
  contentType: "text/csv",
  sizeBytes: 20,
  pageCount: null,
  status: "uploaded",
  extractedTokens: null,
  failureReason: null,
  createdAt: "2026-12-15 10:00:00+00",
  updatedAt: "2026-12-15 10:00:00+00",
  ...over,
});

const pdfBytes = async (pages: number) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return doc.save();
};

const fakes = (
  files: readonly FileMeta[],
  blobs: Record<string, Uint8Array>,
  over: Partial<FileReadDeps> = {},
) => {
  const calls = {
    ready: [] as { id: string; text: string; tokens: number }[],
    failed: [] as { id: string; reason: string }[],
    released: [] as string[],
    taken: 0,
    givenBack: 0,
    logs: [] as Record<string, unknown>[],
  };
  const deps: FileReadDeps = {
    forTurn: async (_o, _c, ids) => files.filter((f) => ids.includes(f.id)),
    claimRead: async () => true,
    releaseRead: async (id) => {
      calls.released.push(id);
    },
    markReady: async (id, r) => {
      calls.ready.push({ id, text: r.text, tokens: r.tokens });
    },
    markFailed: async (id, reason) => {
      calls.failed.push({ id, reason });
    },
    fetchObject: async (p) => {
      const bytes = blobs[p];
      return bytes === undefined
        ? { ok: false, error: "missing" }
        : { ok: true, bytes };
    },
    takeDailyRead: async () => {
      calls.taken += 1;
      return true;
    },
    giveBackDailyRead: async () => {
      calls.givenBack += 1;
    },
    transcribe: async () => ({ ok: true, text: "Page 1: revenue 1,200,000" }),
    log: (_e, fields) => {
      calls.logs.push(fields);
    },
    now: () => 0,
    ...over,
  };
  return { deps, calls };
};

const input = (fileIds: readonly string[]) => ({
  ownerId: OWNER,
  conversationId: CHAT,
  messageId: MSG,
  fileIds,
});

const enc = (s: string) => new TextEncoder().encode(s);
const ID = (n: number) => `0193b3a0-0000-7000-8000-00000000010${n}`;

describe("readTurnFiles", () => {
  it("reads a CSV in code and stores it as a table", async () => {
    const f = meta(ID(1));
    const { deps, calls } = fakes([f], {
      [f.blobPathname]: enc("Month,Sales\nJan,100"),
    });
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "ready" },
    ]);
    expect(calls.ready[0]?.text).toBe(
      "| Month | Sales |\n| --- | --- |\n| Jan | 100 |",
    );
    expect(calls.taken).toBe(1);
    expect(calls.givenBack).toBe(0);
  });

  it("gives the claim and the slot back when storage does not answer", async () => {
    const f = meta(ID(1));
    const { deps, calls } = fakes(
      [f],
      {},
      {
        fetchObject: async () => ({ ok: false, error: "transient" }),
      },
    );
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "retry" },
    ]);
    expect(calls.released).toEqual([f.id]);
    expect(calls.givenBack).toBe(1);
    expect(calls.failed).toEqual([]);
  });

  it("fails as unreadable when the object is missing or the wrong size", async () => {
    const f = meta(ID(1));
    const { deps, calls } = fakes(
      [f],
      {},
      {
        fetchObject: async () => ({ ok: false, error: "wrong_size" }),
      },
    );
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "failed", reason: "unreadable" },
    ]);
    expect(calls.givenBack).toBe(1);
  });

  it("logs ids, sizes and outcomes, never names or text", async () => {
    const f = meta(ID(1));
    const { deps, calls } = fakes([f], { [f.blobPathname]: enc("a,b\n1,2") });
    await readTurnFiles(deps, input([f.id]));
    expect(JSON.stringify(calls.logs)).not.toMatch(/sales\.csv|a,b/);
    expect(calls.logs[0]).toMatchObject({ fileId: f.id, outcome: "ready" });
  });

  it("reads a PDF through the model with its page count", async () => {
    const f = meta(ID(2), { contentType: "application/pdf" });
    const transcribe = vi.fn(async () => ({
      ok: true as const,
      text: "statement text",
    }));
    const { deps, calls } = fakes(
      [f],
      { [f.blobPathname]: await pdfBytes(2) },
      { transcribe },
    );
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "ready" },
    ]);
    expect(transcribe).toHaveBeenCalledOnce();
    expect(calls.ready[0]?.text).toBe("statement text");
  });

  it("refuses a PDF over 50 pages without calling the model, giving the slot back", async () => {
    const f = meta(ID(3), { contentType: "application/pdf" });
    const transcribe = vi.fn();
    const { deps, calls } = fakes(
      [f],
      { [f.blobPathname]: await pdfBytes(51) },
      { transcribe },
    );
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "failed", reason: "too_many_pages" },
    ]);
    expect(transcribe).not.toHaveBeenCalled();
    expect(calls.givenBack).toBe(1);
  });

  it("fails a renamed file as unreadable", async () => {
    const f = meta(ID(4), { contentType: "application/pdf" });
    const { deps, calls } = fakes([f], {
      [f.blobPathname]: new Uint8Array([0x4d, 0x5a, 0, 0]),
    });
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "failed", reason: "unreadable" },
    ]);
    expect(calls.failed).toEqual([{ id: f.id, reason: "unreadable" }]);
    expect(calls.givenBack).toBe(1);
  });

  it("fails a missing blob and a model that reads nothing", async () => {
    const a = meta(ID(5));
    const b = meta(ID(6), { contentType: "image/png" });
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1,
    ]);
    const { deps } = fakes(
      [a, b],
      { [b.blobPathname]: png },
      {
        transcribe: async () => ({ ok: false }),
      },
    );
    expect(await readTurnFiles(deps, input([a.id, b.id]))).toEqual([
      { fileId: a.id, state: "failed", reason: "unreadable" },
      { fileId: b.id, state: "failed", reason: "unreadable" },
    ]);
  });

  it("puts the file back when the daily cap is reached", async () => {
    const f = meta(ID(1));
    const { deps, calls } = fakes(
      [f],
      { [f.blobPathname]: enc("a\n1") },
      {
        takeDailyRead: async () => false,
      },
    );
    expect(await readTurnFiles(deps, input([f.id]))).toEqual([
      { fileId: f.id, state: "limit" },
    ]);
    expect(calls.released).toEqual([f.id]);
    expect(calls.ready).toEqual([]);
  });

  it("reads nothing twice: a claim lost, or a file already ready", async () => {
    const a = meta(ID(1));
    const b = meta(ID(2), { status: "ready" });
    const { deps, calls } = fakes([a, b], {}, { claimRead: async () => false });
    expect(await readTurnFiles(deps, input([a.id, b.id]))).toEqual([
      { fileId: a.id, state: "reading" },
      { fileId: b.id, state: "ready" },
    ]);
    expect(calls.taken).toBe(0);
  });

  it("marks unknown ids missing and reads at most 3", async () => {
    const files = [1, 2, 3, 4].map((n) => meta(ID(n)));
    const blobs = Object.fromEntries(
      files.map((f) => [f.blobPathname, enc("a\n1")]),
    );
    const { deps } = fakes(files, blobs);
    const states = await readTurnFiles(
      deps,
      input([...files.map((f) => f.id)]),
    );
    expect(states).toHaveLength(3);
    const other = await readTurnFiles(
      deps,
      input(["0193b3a0-0000-7000-8000-000000000999"]),
    );
    expect(other).toEqual([
      { fileId: "0193b3a0-0000-7000-8000-000000000999", state: "missing" },
    ]);
  });
});

describe("pdfFacts", () => {
  it("counts pages and refuses junk", async () => {
    expect(await pdfFacts(await pdfBytes(3))).toEqual({ ok: true, pages: 3 });
    expect(await pdfFacts(enc("%PDF-1.7 broken"))).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });
});
