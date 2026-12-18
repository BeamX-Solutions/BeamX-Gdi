/**
 * Server only. The staff overview's numbers (spec 0022, AC-2 to AC-7), computed from
 * existing tables on every visit, in one `db.batch`. Excluded accounts (staff and
 * `METRICS_EXCLUDE_DOMAINS`) never count; rows whose user is gone (a deleted account's
 * payments and AI usage) still do. Reads only, and no audit row: it names no client.
 */
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../client";
import { includedEmail } from "./exclude";
import type { PeriodBounds, StopCount } from "./overview-math";

export type OverviewScope = {
  readonly staffEmails: readonly string[];
  readonly excludedDomains: readonly string[];
};

/** A figure for this period and the one before it. */
export type Pair = { readonly cur: number; readonly prev: number };

export type ToolCounts = {
  readonly toolId: string;
  readonly started: Pair;
  readonly completed: Pair;
  /** Completed among the runs started in the period (the completion rate's top). */
  readonly completedOfStarted: Pair;
};

export type DayMoney = {
  readonly day: string;
  readonly cashKobo: number;
  readonly creditsUsed: number;
  readonly aiUsd: number;
};

export type Overview = {
  readonly newAccounts: Pair;
  /** Guest accounts started in the period that still exist (links added separately). */
  readonly guestsKept: Pair;
  readonly guestLinks: Pair;
  readonly tools: readonly ToolCounts[];
  readonly stops: {
    readonly cur: readonly StopCount[];
    readonly prev: readonly StopCount[];
  };
  readonly cashKobo: Pair;
  readonly creditsSold: Pair;
  readonly creditsUsed: Pair;
  readonly aiUsd: Pair;
  /** Per tool id, plus `chat` for Chat and other (AC-7). */
  readonly perTool: ReadonlyMap<
    string,
    { readonly creditsUsed: number; readonly aiUsd: number }
  >;
  readonly days: readonly DayMoney[];
};

const n = z.coerce.number();
const pairRow = z.object({ cur: n, prev: n });

const CHARGES = sql`('run_charge', 'chat_charge')`;

export const readOverview = async (
  b: PeriodBounds,
  scope: OverviewScope,
): Promise<Overview> => {
  const included = (email: SQL) =>
    includedEmail(email, scope.staffEmails, scope.excludedDomains);
  const from = sql`${b.from}::timestamptz`;
  const to = sql`${b.to}::timestamptz`;
  const prevFrom = sql`${b.prevFrom}::timestamptz`;
  /** `count`/`sum` split into this period and the previous one by `col`. */
  const split = (agg: (when: SQL) => SQL, col: SQL) => sql`
    ${agg(sql`${col} >= ${from} AND ${col} < ${to}`)} AS cur,
    ${agg(sql`${col} >= ${prevFrom} AND ${col} < ${from}`)} AS prev`;
  const count = (extra: SQL) => (when: SQL) =>
    sql`count(*) FILTER (WHERE ${extra} AND ${when})::int`;
  const sumOf = (expr: SQL, extra: SQL) => (when: SQL) =>
    sql`coalesce(sum(${expr}) FILTER (WHERE ${extra} AND ${when}), 0)::float8`;
  const lagosDay = (col: SQL) =>
    sql`((${col}) AT TIME ZONE 'Africa/Lagos')::date::text`;
  const userCreated = sql`(u.created_at AT TIME ZONE 'UTC')`;

  const [
    accounts,
    guests,
    links,
    tools,
    stops,
    cash,
    ledger,
    ai,
    toolLedger,
    toolAi,
    dayCash,
    dayUsed,
    dayAi,
  ] = await db.batch([
    db.execute(sql`
      SELECT ${split(count(sql`u.is_anonymous IS NOT TRUE`), userCreated)}
      FROM "user" u
      WHERE ${userCreated} >= ${prevFrom} AND ${included(sql`u.email`)}`),
    db.execute(sql`
      SELECT ${split(count(sql`u.is_anonymous IS TRUE`), userCreated)}
      FROM "user" u
      WHERE ${userCreated} >= ${prevFrom} AND ${included(sql`u.email`)}`),
    db.execute(sql`
      SELECT ${split(count(sql`TRUE`), sql`a.at`)}
      FROM audit_event a LEFT JOIN "user" u ON u.id = a.subject_user_id
      WHERE a.action = 'guest_link' AND a.at >= ${prevFrom}
        AND ${included(sql`u.email`)}`),
    db.execute(sql`
      SELECT r.tool_id,
        count(*) FILTER (WHERE r.created_at >= ${from} AND r.created_at < ${to})::int AS started_cur,
        count(*) FILTER (WHERE r.created_at >= ${prevFrom} AND r.created_at < ${from})::int AS started_prev,
        count(*) FILTER (WHERE r.completed_at >= ${from} AND r.completed_at < ${to})::int AS completed_cur,
        count(*) FILTER (WHERE r.completed_at >= ${prevFrom} AND r.completed_at < ${from})::int AS completed_prev,
        count(*) FILTER (WHERE r.status = 'completed'
          AND r.created_at >= ${from} AND r.created_at < ${to})::int AS done_cur,
        count(*) FILTER (WHERE r.status = 'completed'
          AND r.created_at >= ${prevFrom} AND r.created_at < ${from})::int AS done_prev
      FROM tool_run r JOIN "user" u ON u.id = r.user_id
      WHERE (r.created_at >= ${prevFrom} OR r.completed_at >= ${prevFrom})
        AND ${included(sql`u.email`)}
      GROUP BY r.tool_id`),
    // AC-5: unfinished runs and the newest question the client answered.
    db.execute(sql`
      WITH unfinished AS (
        SELECT r.id, r.tool_id, r.tool_version,
               CASE WHEN r.created_at >= ${from} THEN 'cur' ELSE 'prev' END AS period
        FROM tool_run r JOIN "user" u ON u.id = r.user_id
        WHERE r.created_at >= ${prevFrom} AND r.created_at < ${to}
          AND ${included(sql`u.email`)}
          AND (r.status = 'abandoned'
            OR (r.status IN ('in_progress', 'paused')
              AND greatest(r.updated_at,
                (SELECT max(a.updated_at) FROM tool_run_answer a WHERE a.run_id = r.id))
                < now() - interval '24 hours'))
      )
      SELECT f.period, f.tool_id, f.tool_version, last.question_id, count(*)::int AS runs
      FROM unfinished f
      LEFT JOIN LATERAL (
        SELECT a.question_id FROM tool_run_answer a
        WHERE a.run_id = f.id AND a.source IN ('client', 'chat')
        ORDER BY a.created_at DESC, a.id DESC LIMIT 1
      ) last ON TRUE
      GROUP BY f.period, f.tool_id, f.tool_version, last.question_id`),
    db.execute(sql`
      SELECT ${split(sumOf(sql`p.amount_kobo`, sql`TRUE`), sql`p.paid_at`)}
      FROM payment p LEFT JOIN "user" u ON u.id = p.user_id
      WHERE p.status = 'succeeded' AND p.paid_at >= ${prevFrom}
        AND ${included(sql`u.email`)}`),
    db.execute(sql`
      SELECT
        ${sumOf(sql`l.amount`, sql`l.kind = 'purchase'`)(sql`l.created_at >= ${from} AND l.created_at < ${to}`)} AS sold_cur,
        ${sumOf(sql`l.amount`, sql`l.kind = 'purchase'`)(sql`l.created_at >= ${prevFrom} AND l.created_at < ${from}`)} AS sold_prev,
        ${sumOf(sql`-l.amount`, sql`l.kind IN ${CHARGES}`)(sql`l.created_at >= ${from} AND l.created_at < ${to}`)} AS used_cur,
        ${sumOf(sql`-l.amount`, sql`l.kind IN ${CHARGES}`)(sql`l.created_at >= ${prevFrom} AND l.created_at < ${from}`)} AS used_prev
      FROM credit_ledger l JOIN "user" u ON u.id = l.user_id
      WHERE l.created_at >= ${prevFrom} AND ${included(sql`u.email`)}`),
    db.execute(sql`
      SELECT
        coalesce(sum(a.cost_usd) FILTER (WHERE a.created_at >= ${from} AND a.created_at < ${to}), 0)::text AS cur,
        coalesce(sum(a.cost_usd) FILTER (WHERE a.created_at >= ${prevFrom} AND a.created_at < ${from}), 0)::text AS prev
      FROM ai_usage a LEFT JOIN "user" u ON u.id = a.user_id
      WHERE a.created_at >= ${prevFrom} AND ${included(sql`u.email`)}`),
    // AC-7: a run_charge whose run was deleted counts under Chat and other.
    db.execute(sql`
      SELECT CASE WHEN l.kind = 'run_charge' AND r.tool_id IS NOT NULL
                  THEN r.tool_id ELSE 'chat' END AS key,
             coalesce(sum(-l.amount), 0)::float8 AS credits
      FROM credit_ledger l JOIN "user" u ON u.id = l.user_id
      LEFT JOIN tool_run r ON r.id = l.run_id
      WHERE l.kind IN ${CHARGES} AND l.created_at >= ${from} AND l.created_at < ${to}
        AND ${included(sql`u.email`)}
      GROUP BY 1`),
    db.execute(sql`
      SELECT coalesce(r.tool_id, 'chat') AS key, coalesce(sum(a.cost_usd), 0)::text AS usd
      FROM ai_usage a LEFT JOIN "user" u ON u.id = a.user_id
      LEFT JOIN tool_run r ON r.id = a.run_id
      WHERE a.created_at >= ${from} AND a.created_at < ${to}
        AND ${included(sql`u.email`)}
      GROUP BY 1`),
    db.execute(sql`
      SELECT ${lagosDay(sql`p.paid_at`)} AS day, coalesce(sum(p.amount_kobo), 0)::float8 AS v
      FROM payment p LEFT JOIN "user" u ON u.id = p.user_id
      WHERE p.status = 'succeeded' AND p.paid_at >= ${from} AND p.paid_at < ${to}
        AND ${included(sql`u.email`)}
      GROUP BY 1`),
    db.execute(sql`
      SELECT ${lagosDay(sql`l.created_at`)} AS day, coalesce(sum(-l.amount), 0)::float8 AS v
      FROM credit_ledger l JOIN "user" u ON u.id = l.user_id
      WHERE l.kind IN ${CHARGES} AND l.created_at >= ${from} AND l.created_at < ${to}
        AND ${included(sql`u.email`)}
      GROUP BY 1`),
    db.execute(sql`
      SELECT ${lagosDay(sql`a.created_at`)} AS day, coalesce(sum(a.cost_usd), 0)::text AS v
      FROM ai_usage a LEFT JOIN "user" u ON u.id = a.user_id
      WHERE a.created_at >= ${from} AND a.created_at < ${to}
        AND ${included(sql`u.email`)}
      GROUP BY 1`),
  ]);

  const pair = (rows: { readonly rows: readonly unknown[] }): Pair =>
    pairRow.parse(rows.rows[0] ?? { cur: 0, prev: 0 });
  const ledgerRow = z
    .object({ sold_cur: n, sold_prev: n, used_cur: n, used_prev: n })
    .parse(
      ledger.rows[0] ?? {
        sold_cur: 0,
        sold_prev: 0,
        used_cur: 0,
        used_prev: 0,
      },
    );
  const toolRows = z
    .array(
      z.object({
        tool_id: z.string(),
        started_cur: n,
        started_prev: n,
        completed_cur: n,
        completed_prev: n,
        done_cur: n,
        done_prev: n,
      }),
    )
    .parse(tools.rows);
  const stopRows = z
    .array(
      z.object({
        period: z.enum(["cur", "prev"]),
        tool_id: z.string(),
        tool_version: z.string(),
        question_id: z.string().nullable(),
        runs: n,
      }),
    )
    .parse(stops.rows)
    .map((r) => ({
      period: r.period,
      count: {
        toolId: r.tool_id,
        toolVersion: r.tool_version,
        questionId: r.question_id,
        runs: r.runs,
      },
    }));
  const keyed = z.array(z.object({ key: z.string(), credits: n }));
  const keyedUsd = z.array(z.object({ key: z.string(), usd: n }));
  const perTool = new Map<string, { creditsUsed: number; aiUsd: number }>();
  for (const r of keyed.parse(toolLedger.rows))
    perTool.set(r.key, { creditsUsed: r.credits, aiUsd: 0 });
  for (const r of keyedUsd.parse(toolAi.rows))
    perTool.set(r.key, {
      creditsUsed: perTool.get(r.key)?.creditsUsed ?? 0,
      aiUsd: r.usd,
    });
  const byDay = (rows: { readonly rows: readonly unknown[] }) =>
    new Map(
      z
        .array(z.object({ day: z.string(), v: n }))
        .parse(rows.rows)
        .map((r) => [r.day, r.v]),
    );
  const cashDays = byDay(dayCash);
  const usedDays = byDay(dayUsed);
  const aiDays = byDay(dayAi);

  return {
    newAccounts: pair(accounts),
    guestsKept: pair(guests),
    guestLinks: pair(links),
    tools: toolRows.map((r) => ({
      toolId: r.tool_id,
      started: { cur: r.started_cur, prev: r.started_prev },
      completed: { cur: r.completed_cur, prev: r.completed_prev },
      completedOfStarted: { cur: r.done_cur, prev: r.done_prev },
    })),
    stops: {
      cur: stopRows.filter((s) => s.period === "cur").map((s) => s.count),
      prev: stopRows.filter((s) => s.period === "prev").map((s) => s.count),
    },
    cashKobo: pair(cash),
    creditsSold: { cur: ledgerRow.sold_cur, prev: ledgerRow.sold_prev },
    creditsUsed: { cur: ledgerRow.used_cur, prev: ledgerRow.used_prev },
    aiUsd: pair(ai),
    perTool,
    days: b.days.map((day) => ({
      day,
      cashKobo: cashDays.get(day) ?? 0,
      creditsUsed: usedDays.get(day) ?? 0,
      aiUsd: aiDays.get(day) ?? 0,
    })),
  };
};
