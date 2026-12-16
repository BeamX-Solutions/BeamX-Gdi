/**
 * The daily file cleanup (spec 0019, AC-9): files uploaded but never sent after 24
 * hours, then objects that have no row (a chat or account deleted, a delete cut short)
 * or are larger than 10 MB. Pure: the cron route passes the queries and the storage
 * calls in.
 */

import { MAX_FILE_BYTES } from "./rules";

export type CleanupDeps = {
  readonly staleUnsent: (limit: number) => Promise<
    readonly {
      readonly id: string;
      readonly userId: string;
      readonly blobPathname: string;
    }[]
  >;
  readonly removeRow: (userId: string, fileId: string) => Promise<boolean>;
  readonly deleteBlobs: (pathnames: readonly string[]) => Promise<void>;
  /** One page of blobs under `files/`. */
  readonly listBlobs: (cursor: string | undefined) => Promise<{
    readonly blobs: readonly {
      readonly pathname: string;
      readonly uploadedAt: Date;
      readonly size: number;
    }[];
    readonly cursor: string | undefined;
  }>;
  readonly knownPathnames: (
    pathnames: readonly string[],
  ) => Promise<ReadonlySet<string>>;
  readonly now: () => number;
  /** Stop starting new work after this long; tomorrow's run picks up the rest. */
  readonly budgetMs: number;
};

/** A blob this young may belong to an upload whose row is still being written. */
export const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;
const BATCH = 100;

export const runFileCleanup = async (
  deps: CleanupDeps,
): Promise<{ readonly unsent: number; readonly orphans: number }> => {
  const started = deps.now();
  const inBudget = () => deps.now() - started < deps.budgetMs;

  let unsent = 0;
  while (inBudget()) {
    const stale = await deps.staleUnsent(BATCH);
    if (stale.length === 0) break;
    // Blob first: a row left behind is swept again tomorrow, a blob left behind is
    // caught by the orphan pass.
    await deps.deleteBlobs(stale.map((f) => f.blobPathname));
    const removed = await Promise.all(
      stale.map((f) => deps.removeRow(f.userId, f.id)),
    );
    unsent += removed.filter(Boolean).length;
    if (stale.length < BATCH) break;
  }

  let orphans = 0;
  let cursor: string | undefined;
  do {
    if (!inBudget()) break;
    const page = await deps.listBlobs(cursor);
    const old = page.blobs.filter(
      (b) => started - b.uploadedAt.getTime() > ORPHAN_MIN_AGE_MS,
    );
    const known = await deps.knownPathnames(old.map((b) => b.pathname));
    // An oversized object goes whatever its row says: the read step refuses it anyway.
    const gone = old
      .filter((b) => b.size > MAX_FILE_BYTES || !known.has(b.pathname))
      .map((b) => b.pathname);
    if (gone.length > 0) await deps.deleteBlobs(gone);
    orphans += gone.length;
    cursor = page.cursor;
  } while (cursor !== undefined);

  return { unsent, orphans };
};
