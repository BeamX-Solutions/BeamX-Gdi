import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { newId } from "../id";

const ts = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "string" });

export const auditAction = pgEnum("audit_action", [
  "staff_view_client",
  "staff_view_report",
  "staff_credit_adjust",
  "staff_denied",
  "guest_link",
  "account_delete",
  // Spec 0022.
  "staff_view_leads",
  "staff_export_leads",
  "staff_lead_update",
  // Spec 0023.
  "staff_send_to_hub",
]);

/**
 * Who looked at or changed client data, and when (spec 0021, AC-6, AC-7, AC-9). No
 * foreign keys, so a row outlives the accounts it names; it holds ids, amounts, counts
 * and the staff reason, never content. Rows older than two years are deleted daily.
 */
export const auditEvent = pgTable(
  "audit_event",
  {
    id: uuid("id").primaryKey().$defaultFn(newId),
    at: ts("at").notNull().defaultNow(),
    /** The staff member, or the account itself for its own events; null for system. */
    actorUserId: uuid("actor_user_id"),
    action: auditAction("action").notNull(),
    subjectUserId: uuid("subject_user_id"),
    /** A run, report or ledger entry id, or the linked guest's id for `guest_link`. */
    targetId: uuid("target_id"),
    reason: text("reason"),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    index("audit_event_at_idx").on(t.at.desc()),
    index("audit_event_actor_idx").on(t.actorUserId, t.at.desc()),
    index("audit_event_subject_idx").on(t.subjectUserId, t.at.desc()),
  ],
);
