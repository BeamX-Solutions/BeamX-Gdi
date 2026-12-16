/**
 * Files attached to chats (spec 0019). Owner scoped like every query here: the user id
 * always comes from the server session. The blob itself is handled by the caller; these
 * queries keep the row, its status and its extracted text.
 */
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { db } from "../client";
import { file } from "../schema";
import { err, ok, type Result } from "@/lib/result";
import {
  MAX_FILES_PER_CHAT,
  MAX_READS_PER_TURN,
  STALE_READING_MINUTES,
  UNSENT_TTL_HOURS,
} from "@/files/rules";

export type FileRow = typeof file.$inferSelect;

/** A file without its extracted text: what chips, counts and checks need. */
export type FileMeta = Omit<FileRow, "extractedText">;

const metaColumns = {
  id: file.id,
  userId: file.userId,
  conversationId: file.conversationId,
  messageId: file.messageId,
  blobPathname: file.blobPathname,
  originalName: file.originalName,
  contentType: file.contentType,
  sizeBytes: file.sizeBytes,
  pageCount: file.pageCount,
  status: file.status,
  extractedTokens: file.extractedTokens,
  failureReason: file.failureReason,
  createdAt: file.createdAt,
  updatedAt: file.updatedAt,
};

export type CreateUploadError =
  { readonly code: "other_owner" } | { readonly code: "too_many" };

/**
 * The upload route's row, made before the client token is issued (spec 0019). One
 * `db.batch`: create the chat under this user if absent (the `turnContext` rule for a
 * signed in user), lock the chat row, then count its files and insert in a later
 * statement, so the count sees any upload that committed while this one waited: two
 * uploads at once cannot pass the five file rule.
 */
export const createUpload = async (input: {
  readonly userId: string;
  readonly conversationId: string;
  readonly fileId: string;
  readonly blobPathname: string;
  readonly name: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}): Promise<Result<null, CreateUploadError>> => {
  const { userId, conversationId } = input;
  const [, owner, inserted] = await db.batch([
    db.execute(sql`
      INSERT INTO conversation (id, user_id)
      VALUES (${conversationId}::uuid, ${userId}::uuid)
      ON CONFLICT (id) DO NOTHING
    `),
    db.execute<{ user_id: string }>(sql`
      SELECT user_id FROM conversation WHERE id = ${conversationId}::uuid FOR UPDATE
    `),
    db.execute<{ id: string }>(sql`
      INSERT INTO file
        (id, user_id, conversation_id, blob_pathname, original_name, content_type,
         size_bytes)
      SELECT ${input.fileId}::uuid, ${userId}::uuid, ${conversationId}::uuid,
             ${input.blobPathname}, ${input.name}, ${input.contentType},
             ${input.sizeBytes}::int
      FROM conversation c
      WHERE c.id = ${conversationId}::uuid AND c.user_id = ${userId}::uuid
        AND (SELECT count(*) FROM file f WHERE f.conversation_id = c.id)
            < ${MAX_FILES_PER_CHAT}
      RETURNING id
    `),
  ]);
  if (inserted.rows.length > 0) return ok(null);
  const ownerId = owner.rows[0]?.user_id;
  return err(
    ownerId !== undefined && ownerId !== userId
      ? { code: "other_owner" }
      : { code: "too_many" },
  );
};

/** The user's file, or null (another user's file is null too). */
export const getOwned = async (
  userId: string,
  fileId: string,
): Promise<FileMeta | null> => {
  const [row] = await db
    .select(metaColumns)
    .from(file)
    .where(and(eq(file.id, fileId), eq(file.userId, userId)));
  return row ?? null;
};

/** The chat's files, oldest first, without their text (chips and the five file count). */
export const listForChat = async (
  userId: string,
  conversationId: string,
): Promise<readonly FileMeta[]> =>
  db
    .select(metaColumns)
    .from(file)
    .where(
      and(eq(file.userId, userId), eq(file.conversationId, conversationId)),
    )
    .orderBy(file.createdAt, file.id);

/** These files of the user in this chat, with no text, for the read step. */
export const forTurn = async (
  userId: string,
  conversationId: string,
  fileIds: readonly string[],
): Promise<readonly FileMeta[]> =>
  fileIds.length === 0
    ? []
    : db
        .select(metaColumns)
        .from(file)
        .where(
          and(
            eq(file.userId, userId),
            eq(file.conversationId, conversationId),
            inArray(file.id, [...fileIds]),
          ),
        );

/**
 * Claims the read of a sent file (spec 0019, AC-14): `uploaded` (or a `reading` row left
 * by a function that died) becomes `reading`, with the message that sent it. Exactly one
 * of two racing requests gets true.
 */
export const claimRead = async (
  userId: string,
  fileId: string,
  messageId: string,
): Promise<boolean> => {
  const rows = await db
    .update(file)
    .set({ status: "reading", messageId })
    .where(
      and(
        eq(file.id, fileId),
        eq(file.userId, userId),
        sql`(${file.status} = 'uploaded' OR (${file.status} = 'reading'
          AND ${file.updatedAt} < now() - make_interval(mins => ${STALE_READING_MINUTES})))`,
      ),
    )
    .returning({ id: file.id });
  return rows.length > 0;
};

/** Gives a claimed read back (the daily cap was reached): `reading` to `uploaded`. */
export const releaseRead = async (fileId: string): Promise<void> => {
  await db
    .update(file)
    .set({ status: "uploaded" })
    .where(and(eq(file.id, fileId), eq(file.status, "reading")));
};

/**
 * Files sent earlier in the chat that went back to `uploaded` (a storage error or the
 * daily cap), oldest first, at most three: the next turn reads them again.
 */
export const retryIds = async (
  userId: string,
  conversationId: string,
): Promise<readonly string[]> => {
  const rows = await db
    .select({ id: file.id })
    .from(file)
    .where(
      and(
        eq(file.userId, userId),
        eq(file.conversationId, conversationId),
        eq(file.status, "uploaded"),
        isNotNull(file.messageId),
      ),
    )
    .orderBy(asc(file.createdAt))
    .limit(MAX_READS_PER_TURN);
  return rows.map((r) => r.id);
};

export const markReady = async (
  fileId: string,
  result: {
    readonly text: string;
    readonly tokens: number;
    readonly pageCount: number | null;
  },
): Promise<void> => {
  await db
    .update(file)
    .set({
      status: "ready",
      extractedText: result.text,
      extractedTokens: result.tokens,
      pageCount: result.pageCount,
      failureReason: null,
    })
    .where(and(eq(file.id, fileId), eq(file.status, "reading")));
};

export type ReadFailure =
  "too_many_pages" | "password_protected" | "unreadable";

export const markFailed = async (
  fileId: string,
  reason: ReadFailure,
  pageCount: number | null = null,
): Promise<void> => {
  await db
    .update(file)
    .set({ status: "failed", failureReason: reason, pageCount })
    .where(and(eq(file.id, fileId), eq(file.status, "reading")));
};

export type ReadyFile = {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly tokens: number;
};

/** The chat's `ready` files, newest first, with their text (chat context and prefill). */
export const readyTexts = async (
  userId: string,
  conversationId: string,
): Promise<readonly ReadyFile[]> => {
  const rows = await db
    .select({
      id: file.id,
      name: file.originalName,
      text: file.extractedText,
      tokens: file.extractedTokens,
    })
    .from(file)
    .where(
      and(
        eq(file.userId, userId),
        eq(file.conversationId, conversationId),
        eq(file.status, "ready"),
      ),
    )
    .orderBy(desc(file.createdAt), desc(file.id));
  return rows.flatMap((r) =>
    r.text === null
      ? []
      : [{ id: r.id, name: r.name, text: r.text, tokens: r.tokens ?? 0 }],
  );
};

/** Deletes the row after its blob is gone; answers keep, their link cleared (AC-9). */
export const removeRow = async (
  userId: string,
  fileId: string,
): Promise<boolean> => {
  const rows = await db
    .delete(file)
    .where(and(eq(file.id, fileId), eq(file.userId, userId)))
    .returning({ id: file.id });
  return rows.length > 0;
};

/** Blob paths of a chat's files, removed before the chat row cascades (AC-9). */
export const pathnamesForChat = async (
  userId: string,
  conversationId: string,
): Promise<readonly string[]> =>
  (
    await db
      .select({ p: file.blobPathname })
      .from(file)
      .where(
        and(eq(file.userId, userId), eq(file.conversationId, conversationId)),
      )
  ).map((r) => r.p);

/** Blob paths of every file of the user, removed before the account goes (AC-9). */
export const pathnamesForUser = async (
  userId: string,
): Promise<readonly string[]> =>
  (
    await db
      .select({ p: file.blobPathname })
      .from(file)
      .where(eq(file.userId, userId))
  ).map((r) => r.p);

/** Files uploaded but never sent, older than 24 hours (the daily cleanup). */
export const staleUnsent = async (
  limit: number,
): Promise<
  readonly {
    readonly id: string;
    readonly userId: string;
    readonly blobPathname: string;
  }[]
> =>
  db
    .select({
      id: file.id,
      userId: file.userId,
      blobPathname: file.blobPathname,
    })
    .from(file)
    .where(
      and(
        eq(file.status, "uploaded"),
        isNull(file.messageId),
        lt(
          file.createdAt,
          sql`now() - make_interval(hours => ${UNSENT_TTL_HOURS})`,
        ),
      ),
    )
    .limit(limit);

/** Which of these blob paths still have a row (the orphan blob sweep). */
export const knownPathnames = async (
  pathnames: readonly string[],
): Promise<ReadonlySet<string>> => {
  if (pathnames.length === 0) return new Set();
  const rows = await db
    .select({ p: file.blobPathname })
    .from(file)
    .where(inArray(file.blobPathname, [...pathnames]));
  return new Set(rows.map((r) => r.p));
};
