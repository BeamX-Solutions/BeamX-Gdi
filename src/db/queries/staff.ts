/**
 * The staff console's reads (spec 0021). The ONLY queries that read another user's rows:
 * each takes the client id explicitly, and callers must have passed `requireStaff()`.
 * Every client page and report read writes its audit row in the same `db.batch`
 * (AC-6), so a failed audit write fails the read too.
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../client";
import { newId } from "../id";
import {
  consultation,
  creditAccount,
  creditLedger,
  payment,
  report,
  toolRun,
  toolRunAnswer,
  user,
} from "../schema";
import { decodeListCursor, encodeListCursor } from "./codecs";
import { err, ok, type Result } from "@/lib/result";

export const STAFF_PAGE = 20;

type InvalidCursor = { readonly code: "invalid_cursor" };

export type Page<T> = {
  readonly items: readonly T[];
  readonly next: string | null;
};

/** `%`, `_` and `\` matched literally in a LIKE prefix (AC-2). */
export const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** A search term: trimmed, lowercased, at least 2 characters, at most 100. */
export const searchTerm = (raw: string): string | null => {
  const term = raw.trim().toLowerCase();
  return term.length >= 2 && term.length <= 100 ? term : null;
};

const cursorOf = (raw: string | undefined) => {
  if (raw === undefined || raw === "")
    return { ok: true as const, after: null };
  const after = decodeListCursor(raw);
  return after ? { ok: true as const, after } : { ok: false as const };
};

const pageOf = <T extends { readonly id: string }>(
  rows: readonly T[],
  at: (row: T) => string,
): Page<T> => {
  const items = rows.slice(0, STAFF_PAGE);
  const last = items.at(-1);
  return {
    items,
    next:
      rows.length > STAFF_PAGE && last
        ? encodeListCursor({ lastMessageAt: at(last), id: last.id })
        : null,
  };
};

export type ClientHit = {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly createdAt: string;
  /** Null when the client has no credit account ("None"). */
  readonly balance: number | null;
};

const hitSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  created_at: z.string(),
  balance: z.number().nullable(),
});

/**
 * Signed up accounts whose email or name starts with `term`, case insensitive, newest
 * first, 20 a page (AC-2). Uses the `lower(...) text_pattern_ops` indexes.
 */
export const searchClients = async (
  term: string,
  cursor?: string,
): Promise<Result<Page<ClientHit>, InvalidCursor>> => {
  const c = cursorOf(cursor);
  if (!c.ok) return err({ code: "invalid_cursor" });
  const prefix = `${escapeLike(term)}%`;
  const rows = await db.execute(sql`
    SELECT u.id, u.email, u.name,
           (u.created_at AT TIME ZONE 'UTC')::text AS created_at, a.balance
    FROM "user" u
    LEFT JOIN credit_account a ON a.user_id = u.id
    WHERE u.is_anonymous IS NOT TRUE
      AND (lower(u.email) LIKE ${prefix} OR lower(u.name) LIKE ${prefix})
      ${c.after ? sql`AND (u.created_at AT TIME ZONE 'UTC', u.id) < (${c.after[0]}::timestamptz, ${c.after[1]}::uuid)` : sql``}
    ORDER BY u.created_at DESC, u.id DESC
    LIMIT ${STAFF_PAGE + 1}
  `);
  const hits = rows.rows.flatMap((raw) => {
    const row = hitSchema.safeParse(raw);
    return row.success
      ? [
          {
            id: row.data.id,
            email: row.data.email,
            name: row.data.name,
            createdAt: row.data.created_at,
            balance: row.data.balance,
          },
        ]
      : [];
  });
  return ok(pageOf(hits, (h) => h.createdAt));
};

export type ClientRun = {
  readonly id: string;
  readonly toolId: string;
  readonly status: (typeof toolRun.$inferSelect)["status"];
  readonly createdAt: string;
  readonly scores: unknown;
  readonly reportStatus: string | null;
};

export type LedgerEntry = {
  readonly id: string;
  readonly kind: (typeof creditLedger.$inferSelect)["kind"];
  readonly amount: number;
  readonly balanceAfter: number;
  readonly reason: string | null;
  /** Who made the entry: an email, "system", or a user id once that account is gone. */
  readonly actor: string;
  readonly createdAt: string;
};

export type ClientPayment = {
  readonly id: string;
  readonly credits: number;
  readonly amountKobo: number;
  readonly currency: string;
  readonly status: (typeof payment.$inferSelect)["status"];
  readonly createdAt: string;
  readonly paidAt: string | null;
};

export type ClientBooking = {
  readonly id: string;
  readonly status: (typeof consultation.$inferSelect)["status"];
  readonly startTime: string | null;
  readonly bookedAt: string | null;
  readonly canceledAt: string | null;
};

export type ClientPage = {
  readonly client: {
    readonly id: string;
    readonly email: string;
    readonly name: string;
    readonly createdAt: string;
    readonly isAnonymous: boolean;
  };
  readonly account: {
    readonly balance: number;
    readonly held: number;
  } | null;
  readonly runs: Page<ClientRun>;
  readonly ledger: Page<LedgerEntry>;
  readonly payments: readonly ClientPayment[];
  readonly bookings: readonly ClientBooking[];
};

const clientSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  created_at: z.string(),
  is_anonymous: z.boolean().nullable(),
});

/**
 * Everything on `/staff/clients/<id>` in one `db.batch`, with the `staff_view_client`
 * audit row (AC-3, AC-6). The audit row is written only when the client exists.
 */
export const clientPage = async (
  staffUserId: string,
  clientId: string,
  cursors: { readonly runs?: string; readonly ledger?: string },
): Promise<
  Result<ClientPage, { readonly code: "not_found" } | InvalidCursor>
> => {
  const runsAfter = cursorOf(cursors.runs);
  const ledgerAfter = cursorOf(cursors.ledger);
  if (!runsAfter.ok || !ledgerAfter.ok) return err({ code: "invalid_cursor" });
  const [, clients, accounts, runs, ledger, payments, bookings] =
    await db.batch([
      db.execute(sql`
        INSERT INTO audit_event (id, actor_user_id, action, subject_user_id)
        SELECT ${newId()}::uuid, ${staffUserId}::uuid, 'staff_view_client', u.id
        FROM "user" u WHERE u.id = ${clientId}::uuid
      `),
      db.execute(sql`
        SELECT id, email, name, (created_at AT TIME ZONE 'UTC')::text AS created_at,
               is_anonymous
        FROM "user" WHERE id = ${clientId}::uuid
      `),
      db
        .select({ balance: creditAccount.balance, held: creditAccount.held })
        .from(creditAccount)
        .where(eq(creditAccount.userId, clientId)),
      db
        .select({
          id: toolRun.id,
          toolId: toolRun.toolId,
          status: toolRun.status,
          createdAt: toolRun.createdAt,
          scores: toolRun.scores,
          reportStatus: report.status,
        })
        .from(toolRun)
        .leftJoin(report, eq(report.runId, toolRun.id))
        .where(
          and(
            eq(toolRun.userId, clientId),
            runsAfter.after
              ? sql`(${toolRun.createdAt}, ${toolRun.id}) < (${runsAfter.after[0]}::timestamptz, ${runsAfter.after[1]}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(toolRun.createdAt), desc(toolRun.id))
        .limit(STAFF_PAGE + 1),
      db
        .select({
          id: creditLedger.id,
          kind: creditLedger.kind,
          amount: creditLedger.amount,
          balanceAfter: creditLedger.balanceAfter,
          reason: creditLedger.reason,
          // A staff correction stores the staff user id; show their email while the
          // account exists. Script rows already hold an email, "system" stays as is.
          actor: sql<string>`coalesce((select ${user.email} from ${user} where ${user.id}::text = ${creditLedger.actor}), ${creditLedger.actor})`,
          createdAt: creditLedger.createdAt,
        })
        .from(creditLedger)
        .where(
          and(
            eq(creditLedger.userId, clientId),
            ledgerAfter.after
              ? sql`(${creditLedger.createdAt}, ${creditLedger.id}) < (${ledgerAfter.after[0]}::timestamptz, ${ledgerAfter.after[1]}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(creditLedger.createdAt), desc(creditLedger.id))
        .limit(STAFF_PAGE + 1),
      // Never the Paystack reference (spec 0017's rule for exported payments too).
      db
        .select({
          id: payment.id,
          credits: payment.credits,
          amountKobo: payment.amountKobo,
          currency: payment.currency,
          status: payment.status,
          createdAt: payment.createdAt,
          paidAt: payment.paidAt,
        })
        .from(payment)
        .where(eq(payment.userId, clientId))
        .orderBy(desc(payment.createdAt))
        .limit(50),
      db
        .select({
          id: consultation.id,
          status: consultation.status,
          startTime: consultation.startTime,
          bookedAt: consultation.bookedAt,
          canceledAt: consultation.canceledAt,
        })
        .from(consultation)
        .where(eq(consultation.userId, clientId))
        .orderBy(desc(consultation.createdAt))
        .limit(50),
    ]);
  const client = clientSchema.safeParse(clients.rows[0]);
  if (!client.success) return err({ code: "not_found" });
  return ok({
    client: {
      id: client.data.id,
      email: client.data.email,
      name: client.data.name,
      createdAt: client.data.created_at,
      isAnonymous: client.data.is_anonymous === true,
    },
    account: accounts[0] ?? null,
    runs: pageOf(runs, (r) => r.createdAt),
    ledger: pageOf(ledger, (l) => l.createdAt),
    payments,
    bookings,
  });
};

export type StaffRun = {
  readonly run: typeof toolRun.$inferSelect;
  readonly answers: readonly (typeof toolRunAnswer.$inferSelect)[];
  readonly report: typeof report.$inferSelect | null;
};

/**
 * A client's run with its answers and report, for the read only report view (AC-4), with
 * the `staff_view_report` audit row in the same batch (AC-6). A run that does not belong
 * to `clientId` is `not_found` and writes no audit row.
 */
export const clientRun = async (
  staffUserId: string,
  clientId: string,
  runId: string,
): Promise<Result<StaffRun, { readonly code: "not_found" }>> => {
  const owned = and(eq(toolRun.id, runId), eq(toolRun.userId, clientId));
  const [, runs, answers, reports] = await db.batch([
    db.execute(sql`
      INSERT INTO audit_event (id, actor_user_id, action, subject_user_id, target_id)
      SELECT ${newId()}::uuid, ${staffUserId}::uuid, 'staff_view_report', r.user_id, r.id
      FROM tool_run r WHERE r.id = ${runId}::uuid AND r.user_id = ${clientId}::uuid
    `),
    db.select().from(toolRun).where(owned),
    db
      .select({ answer: toolRunAnswer })
      .from(toolRunAnswer)
      .innerJoin(toolRun, eq(toolRun.id, toolRunAnswer.runId))
      .where(owned)
      .orderBy(asc(toolRunAnswer.createdAt), asc(toolRunAnswer.id)),
    db
      .select({ report })
      .from(report)
      .innerJoin(toolRun, eq(toolRun.id, report.runId))
      .where(owned),
  ]);
  const run = runs[0];
  if (!run) return err({ code: "not_found" });
  return ok({
    run,
    answers: answers.map((a) => a.answer),
    report: reports[0]?.report ?? null,
  });
};

/** The emails of the user ids an audit page names, for display. */
export const emailsOf = async (
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> => {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(inArray(user.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.email]));
};
