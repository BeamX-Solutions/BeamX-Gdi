import { describe, expect, it, vi } from "vitest";
import { ORPHAN_MIN_AGE_MS, runFileCleanup, type CleanupDeps } from "./cleanup";

const NOW = Date.UTC(2026, 11, 15);
const old = new Date(NOW - ORPHAN_MIN_AGE_MS - 1);
const young = new Date(NOW - 1000);

const deps = (over: Partial<CleanupDeps> = {}): CleanupDeps => ({
  staleUnsent: vi.fn(async () => []),
  removeRow: vi.fn(async () => true),
  deleteBlobs: vi.fn(async () => undefined),
  listBlobs: vi.fn(async () => ({ blobs: [], cursor: undefined })),
  knownPathnames: vi.fn(async () => new Set<string>()),
  now: () => NOW,
  budgetMs: 60_000,
  ...over,
});

describe("runFileCleanup", () => {
  it("removes unsent uploads, blob first", async () => {
    const d = deps({
      staleUnsent: vi
        .fn()
        .mockResolvedValueOnce([
          { id: "f1", userId: "u1", blobPathname: "files/u1/f1" },
        ]),
    });
    expect(await runFileCleanup(d)).toEqual({ unsent: 1, orphans: 0 });
    expect(d.deleteBlobs).toHaveBeenCalledWith(["files/u1/f1"]);
    expect(d.removeRow).toHaveBeenCalledWith("u1", "f1");
  });

  it("deletes old blobs with no row across pages, sparing young ones", async () => {
    const d = deps({
      listBlobs: vi
        .fn()
        .mockResolvedValueOnce({
          blobs: [
            { pathname: "files/u/a", uploadedAt: old, size: 100 },
            { pathname: "files/u/b", uploadedAt: old, size: 100 },
          ],
          cursor: "next",
        })
        .mockResolvedValueOnce({
          blobs: [
            { pathname: "files/u/c", uploadedAt: old, size: 100 },
            { pathname: "files/u/d", uploadedAt: young, size: 100 },
          ],
          cursor: undefined,
        }),
      knownPathnames: vi.fn(
        async (p: readonly string[]) =>
          new Set(p.filter((x) => x === "files/u/b")),
      ),
    });
    expect(await runFileCleanup(d)).toEqual({ unsent: 0, orphans: 2 });
    expect(d.deleteBlobs).toHaveBeenCalledWith(["files/u/a"]);
    expect(d.deleteBlobs).toHaveBeenCalledWith(["files/u/c"]);
    expect(d.listBlobs).toHaveBeenLastCalledWith("next");
  });

  it("deletes an old object over 10 MB even when its row exists", async () => {
    const d = deps({
      listBlobs: vi.fn().mockResolvedValueOnce({
        blobs: [
          { pathname: "files/u/big", uploadedAt: old, size: 11 * 1024 * 1024 },
          { pathname: "files/u/ok", uploadedAt: old, size: 100 },
        ],
        cursor: undefined,
      }),
      knownPathnames: vi.fn(async (p: readonly string[]) => new Set(p)),
    });
    expect(await runFileCleanup(d)).toEqual({ unsent: 0, orphans: 1 });
    expect(d.deleteBlobs).toHaveBeenCalledWith(["files/u/big"]);
  });

  it("stops starting work once the budget is spent", async () => {
    let t = NOW;
    const d = deps({
      now: () => (t += 70_000),
      listBlobs: vi.fn(),
    });
    expect(await runFileCleanup(d)).toEqual({ unsent: 0, orphans: 0 });
    expect(d.listBlobs).not.toHaveBeenCalled();
  });
});
