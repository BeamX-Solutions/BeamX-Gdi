/**
 * Tool chaining reads (spec 0020). Owner scoped like every query here: the user id
 * always comes from the server session.
 */
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../client";
import { toolRun } from "../schema";

export type ChainSourceRow = {
  readonly id: string;
  readonly toolId: string;
  readonly scores: unknown;
  readonly completedAt: string;
};

const sourceColumns = {
  id: toolRun.id,
  toolId: toolRun.toolId,
  scores: toolRun.scores,
  completedAt: toolRun.completedAt,
};

const asSource = (
  row:
    | {
        id: string;
        toolId: string;
        scores: unknown;
        completedAt: string | null;
      }
    | undefined,
): ChainSourceRow | null =>
  row?.completedAt ? { ...row, completedAt: row.completedAt } : null;

/** A completed run of this user, or null (AC-10: any other id is ignored). */
export const completedRun = async (
  userId: string,
  runId: string,
): Promise<ChainSourceRow | null> => {
  const rows = await db
    .select(sourceColumns)
    .from(toolRun)
    .where(
      and(
        eq(toolRun.id, runId),
        eq(toolRun.userId, userId),
        eq(toolRun.status, "completed"),
      ),
    )
    .limit(1);
  return asSource(rows[0]);
};

/**
 * The latest completed run of any of `toolIds` finished on or after `since`, by
 * `completed_at` (AC-6: Luna started in words picks up the newest Stellar or Beacon run).
 */
export const latestCompleted = async (
  userId: string,
  toolIds: readonly string[],
  since: string,
): Promise<ChainSourceRow | null> => {
  if (toolIds.length === 0) return null;
  const rows = await db
    .select(sourceColumns)
    .from(toolRun)
    .where(
      and(
        eq(toolRun.userId, userId),
        eq(toolRun.status, "completed"),
        inArray(toolRun.toolId, [...toolIds]),
        gte(toolRun.completedAt, since),
      ),
    )
    .orderBy(desc(toolRun.completedAt))
    .limit(1);
  return asSource(rows[0]);
};

export type LaterRun = {
  readonly id: string;
  readonly status: "completed" | "in_progress" | "paused";
  readonly conversationId: string | null;
};

/**
 * A run of `toolId` started after `after` (AC-7): a completed one first, else the newest
 * one still in progress or paused. Abandoned runs never count.
 */
export const laterRun = async (
  userId: string,
  toolId: string,
  after: string,
): Promise<LaterRun | null> => {
  const rows = await db
    .select({
      id: toolRun.id,
      status: toolRun.status,
      conversationId: toolRun.conversationId,
    })
    .from(toolRun)
    .where(
      and(
        eq(toolRun.userId, userId),
        eq(toolRun.toolId, toolId),
        gte(toolRun.createdAt, after),
        inArray(toolRun.status, ["completed", "in_progress", "paused"]),
      ),
    )
    .orderBy(
      sql`(${toolRun.status} = 'completed') DESC`,
      desc(toolRun.createdAt),
    )
    .limit(1);
  const row = rows[0];
  if (!row || row.status === "abandoned") return null;
  return { ...row, status: row.status };
};

/** The source run a run followed, if it is still there (AC-11 clears it on delete). */
export const sourceOf = async (
  userId: string,
  runId: string,
): Promise<string | null> => {
  const rows = await db
    .select({ sourceRunId: toolRun.sourceRunId })
    .from(toolRun)
    .where(and(eq(toolRun.id, runId), eq(toolRun.userId, userId)))
    .limit(1);
  return rows[0]?.sourceRunId ?? null;
};
