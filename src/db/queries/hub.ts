/**
 * Server only. Send to Hub (spec 0023). Like `staff.ts`, these read another user's rows:
 * callers must have passed the staff guard.
 *
 * `hubContext` reads everything the send needs in one batch. `recordLink` writes the
 * `hub_link` row and its `staff_send_to_hub` audit row in one statement, the audit row
 * only when the link row was actually inserted (AC-9), so a double press audits once.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../client";
import { newId } from "../id";
import { auditDetailsSchemas } from "./audit";
import { leadStatuses, type LeadStatus } from "./lead-filters";

export type HubOutcome = "created" | "linked";

export type HubLink = {
  readonly hubClientId: number;
  readonly outcome: HubOutcome;
  readonly sentAt: string;
};

/** A completed report, newest per tool; scores are parsed by the caller. */
export type HubReportRow = {
  readonly toolId: string;
  readonly toolVersion: string;
  readonly scores: unknown;
  readonly completedAt: string;
};

export type HubContext = {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: LeadStatus;
  readonly contactOff: boolean;
  readonly link: HubLink | null;
  /** The raw stored `business_name` fact value (`parseFact` it). */
  readonly businessName: unknown;
  readonly reports: readonly HubReportRow[];
};

const outcomeSchema = z.enum(["created", "linked"]);

const contextRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  lead_status: z.enum(leadStatuses).nullable(),
  contact_off: z.boolean(),
  hub_client_id: z.number().int().nullable(),
  outcome: outcomeSchema.nullable(),
  sent_at: z.string().nullable(),
  business_name: z.unknown(),
});

const reportRowSchema = z.object({
  tool_id: z.string(),
  tool_version: z.string(),
  scores: z.unknown(),
  completed_at: z.string(),
});

/** The newest completed report per tool, newest first (AC-5). */
const latestReportsByTool = (clientId: string) => sql`
  SELECT * FROM (
    SELECT DISTINCT ON (r.tool_id)
           r.tool_id, r.tool_version, r.scores, r.completed_at::text AS completed_at
    FROM tool_run r
    WHERE r.user_id = ${clientId}::uuid AND r.status = 'completed'
      AND r.completed_at IS NOT NULL
    ORDER BY r.tool_id, r.completed_at DESC, r.id DESC
  ) latest
  ORDER BY latest.completed_at DESC`;

/**
 * Everything the send and its preview need for one client, or null for a guest or an
 * unknown id (AC-1 to AC-5). One round trip.
 */
export const hubContext = async (
  clientId: string,
): Promise<HubContext | null> => {
  const [people, reports] = await db.batch([
    db.execute(sql`
      SELECT u.id, u.email, u.name, ls.status::text AS lead_status,
             EXISTS (SELECT 1 FROM contact_preference cp WHERE cp.user_id = u.id)
               AS contact_off,
             hl.hub_client_id, hl.outcome::text AS outcome, hl.sent_at::text AS sent_at,
             bp.facts->'business_name'->'value' AS business_name
      FROM "user" u
      LEFT JOIN lead_status ls ON ls.user_id = u.id
      LEFT JOIN hub_link hl ON hl.user_id = u.id
      LEFT JOIN business_profile bp ON bp.user_id = u.id
      WHERE u.id = ${clientId}::uuid AND u.is_anonymous IS NOT TRUE`),
    db.execute(latestReportsByTool(clientId)),
  ]);
  const first = people.rows[0];
  if (first === undefined) return null;
  const row = contextRowSchema.parse(first);
  return {
    userId: row.id,
    email: row.email,
    name: row.name,
    status: row.lead_status ?? "new",
    contactOff: row.contact_off,
    link:
      row.hub_client_id !== null && row.outcome !== null && row.sent_at !== null
        ? {
            hubClientId: row.hub_client_id,
            outcome: row.outcome,
            sentAt: row.sent_at,
          }
        : null,
    businessName: row.business_name,
    reports: reports.rows.map((r) => {
      const p = reportRowSchema.parse(r);
      return {
        toolId: p.tool_id,
        toolVersion: p.tool_version,
        scores: p.scores,
        completedAt: p.completed_at,
      };
    }),
  };
};

/**
 * Records a send Hub accepted, with its audit row, in one statement (AC-9). `inserted` is
 * false when a link already existed (a double press): nothing is written then.
 */
export const recordLink = async (
  staffUserId: string,
  clientId: string,
  hubClientId: number,
  outcome: HubOutcome,
): Promise<{ readonly inserted: boolean }> => {
  // Checks the shape the audit row will hold (throws on a bug, never on a user input).
  auditDetailsSchemas.staff_send_to_hub.parse({ hubClientId, outcome });
  const result = await db.execute(sql`
    WITH ins AS (
      INSERT INTO hub_link (user_id, hub_client_id, outcome, sent_by_user_id, sent_at)
      SELECT u.id, ${hubClientId}, ${outcome}::hub_link_outcome, ${staffUserId}::uuid, now()
      FROM "user" u
      WHERE u.id = ${clientId}::uuid AND u.is_anonymous IS NOT TRUE
      ON CONFLICT (user_id) DO NOTHING
      RETURNING user_id, hub_client_id, outcome
    )
    INSERT INTO audit_event (id, actor_user_id, action, subject_user_id, details)
    SELECT ${newId()}::uuid, ${staffUserId}::uuid, 'staff_send_to_hub', ins.user_id,
           jsonb_build_object('hubClientId', ins.hub_client_id,
                              'outcome', ins.outcome::text)
    FROM ins
    RETURNING subject_user_id`);
  return { inserted: result.rows.length > 0 };
};
