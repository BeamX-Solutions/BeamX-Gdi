import { sql } from "drizzle-orm";
import {
  check,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

const ts = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "string" });

/** A lead's progress as staff set it (spec 0022, AC-14). No row means New. */
export const leadStatusKind = pgEnum("lead_status_kind", [
  "contacted",
  "call_booked",
  "won",
  "not_interested",
]);

/**
 * Staff progress on one client as a consulting lead (spec 0022, AC-14). One row per
 * client, written only by `queries/leads.ts` with its audit row in the same statement.
 * Deleted with the client; guests never have one.
 */
export const leadStatus = pgTable(
  "lead_status",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    status: leadStatusKind("status").notNull(),
    note: text("note"),
    /** The staff member who last changed it; null once their account is gone. */
    updatedBy: uuid("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "lead_status_note_length",
      sql`${t.note} IS NULL OR char_length(${t.note}) BETWEEN 1 AND 500`,
    ),
  ],
);

/**
 * A client who asked BeamX not to contact them about their reports (spec 0022, AC-18).
 * No row means contact is allowed. Deleted with the client; guests never have one.
 */
export const contactPreference = pgTable("contact_preference", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  optedOutAt: ts("opted_out_at").notNull().defaultNow(),
});
