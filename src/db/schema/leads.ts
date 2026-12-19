import { sql } from "drizzle-orm";
import {
  check,
  integer,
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

/** How Hub answered a send (spec 0023, AC-7, AC-8). */
export const hubLinkOutcome = pgEnum("hub_link_outcome", ["created", "linked"]);

/**
 * A client sent to Hub, BeamX's client portal (spec 0023, AC-9). One row per client,
 * written only by `queries/hub.ts` with its audit row in the same statement, after Hub
 * answered. Never removed by a lead status change. Deleted with the client; guests never
 * have one.
 */
export const hubLink = pgTable(
  "hub_link",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Hub's `clients.id`. */
    hubClientId: integer("hub_client_id").notNull(),
    outcome: hubLinkOutcome("outcome").notNull(),
    /** The staff member who sent it; null once their account is gone. */
    sentByUserId: uuid("sent_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    sentAt: ts("sent_at").notNull().defaultNow(),
  },
  (t) => [check("hub_link_client_id", sql`${t.hubClientId} > 0`)],
);
