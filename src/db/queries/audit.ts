/**
 * The audit trail (spec 0021, AC-6 to AC-9): who looked at or changed client data. Rows
 * hold ids, amounts, counts and the staff reason, never content, and outlive the
 * accounts they name (no foreign keys).
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../client";
import { newId } from "../id";
import { auditEvent } from "../schema";
import { decodeListCursor, encodeListCursor } from "./codecs";
import { err, ok, type Result } from "@/lib/result";

export type AuditAction = (typeof auditEvent.$inferSelect)["action"];

/** What each action may carry in `details`: numbers only, never content. */
export const auditDetailsSchemas = {
  staff_view_client: z.strictObject({}),
  staff_view_report: z.strictObject({}),
  staff_credit_adjust: z.strictObject({
    amount: z.int(),
    newBalance: z.int(),
  }),
  staff_denied: z.strictObject({}),
  guest_link: z.strictObject({}),
  account_delete: z.strictObject({}),
  // Spec 0022: the leads list. Filters and counts only, never a note's text.
  staff_view_leads: z.strictObject({ tab: z.enum(["asked", "prospects"]) }),
  staff_export_leads: z.strictObject({
    tab: z.enum(["asked", "prospects"]),
    tool: z.enum(["any", "stellar", "beacon"]),
    status: z.enum([
      "any",
      "new",
      "contacted",
      "call_booked",
      "won",
      "not_interested",
    ]),
    period: z.enum(["7", "30", "90", "all"]),
    count: z.int().nonnegative(),
  }),
  staff_lead_update: z.strictObject({
    status: z.enum([
      "new",
      "contacted",
      "call_booked",
      "won",
      "not_interested",
    ]),
  }),
  // Spec 0023: Hub's client id and how it answered, never the details sent.
  staff_send_to_hub: z.strictObject({
    hubClientId: z.int().positive(),
    outcome: z.enum(["created", "linked"]),
  }),
} as const satisfies Record<AuditAction, z.ZodType>;

export type AuditEntry = {
  readonly action: AuditAction;
  readonly actorUserId: string | null;
  readonly subjectUserId: string | null;
  readonly targetId?: string | null;
  readonly reason?: string | null;
  readonly details?: Record<string, unknown>;
};

/** The insert for one row, details checked against the action's schema (throws on a bad shape: a bug). */
export const recordStatement = (entry: AuditEntry) => {
  const details = auditDetailsSchemas[entry.action].parse(entry.details ?? {});
  return db.insert(auditEvent).values({
    id: newId(),
    action: entry.action,
    actorUserId: entry.actorUserId,
    subjectUserId: entry.subjectUserId,
    targetId: entry.targetId ?? null,
    reason: entry.reason?.slice(0, 500) ?? null,
    details,
  });
};

export const record = async (entry: AuditEntry): Promise<void> => {
  await recordStatement(entry);
};

/**
 * A `staff_denied` row, at most one per user per hour (AC-1), so a client reloading
 * `/staff` cannot fill the table. One statement.
 */
export const recordDenied = async (actorUserId: string): Promise<void> => {
  await db.execute(sql`
    INSERT INTO audit_event (id, actor_user_id, action, details)
    SELECT ${newId()}::uuid, ${actorUserId}::uuid, 'staff_denied', '{}'::jsonb
    WHERE NOT EXISTS (
      SELECT 1 FROM audit_event
      WHERE actor_user_id = ${actorUserId}::uuid AND action = 'staff_denied'
        AND at > now() - interval '1 hour'
    )
  `);
};

export type AuditRow = typeof auditEvent.$inferSelect;

export const AUDIT_PAGE = 50;

/** Newest first, 50 a page, optionally for one staff member or one client (AC-8). */
export const list = async (options: {
  readonly actor?: string;
  readonly subject?: string;
  readonly cursor?: string;
}): Promise<
  Result<
    { readonly items: readonly AuditRow[]; readonly next: string | null },
    { readonly code: "invalid_cursor" }
  >
> => {
  const after =
    options.cursor === undefined ? null : decodeListCursor(options.cursor);
  if (options.cursor !== undefined && after === null)
    return err({ code: "invalid_cursor" });
  const rows = await db
    .select()
    .from(auditEvent)
    .where(
      and(
        options.actor ? eq(auditEvent.actorUserId, options.actor) : undefined,
        options.subject
          ? eq(auditEvent.subjectUserId, options.subject)
          : undefined,
        after
          ? sql`(${auditEvent.at}, ${auditEvent.id}) < (${after[0]}::timestamptz, ${after[1]}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(auditEvent.at), desc(auditEvent.id))
    .limit(AUDIT_PAGE + 1);
  const items = rows.slice(0, AUDIT_PAGE);
  const last = items.at(-1);
  return ok({
    items,
    next:
      rows.length > AUDIT_PAGE && last
        ? encodeListCursor({ lastMessageAt: last.at, id: last.id })
        : null,
  });
};

/** Deletes rows older than two years (AC-9); returns how many. */
export const purgeOld = async (): Promise<number> => {
  const rows = await db
    .delete(auditEvent)
    .where(sql`${auditEvent.at} < now() - interval '2 years'`)
    .returning({ id: auditEvent.id });
  return rows.length;
};
