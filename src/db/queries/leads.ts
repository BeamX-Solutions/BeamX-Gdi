/**
 * Server only. The staff leads list (spec 0022, AC-10 to AC-16). Like `staff.ts`, these
 * read other users' rows: callers must have passed `requireStaff()`.
 *
 * Membership is computed in SQL on every read, never stored (AC-10). One builder,
 * `leadsQuery`, serves the page and the CSV export, so both match exactly the same rows.
 * Every read writes its audit row in the same `db.batch` (AC-15, AC-16): a failed audit
 * write fails the read.
 */
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../client";
import { newId } from "../id";
import { auditDetailsSchemas } from "./audit";
import { decodeListCursor, encodeListCursor } from "./codecs";
import { includedEmail } from "./exclude";
import {
  leadStatuses,
  type LeadFilters,
  type LeadStatus,
  type LeadTool,
} from "./lead-filters";
import { err, ok, type Result } from "@/lib/result";

export const LEADS_PAGE = 50;
export const LEADS_EXPORT_MAX = 1000;

/** Who never appears (AC-2, AC-13) and who may be listed as a Prospect (AC-10). */
export type LeadScope = {
  readonly staffEmails: readonly string[];
  readonly excludedDomains: readonly string[];
  /** The privacy version a Prospect must have accepted (AC-19). */
  readonly privacyVersion: string;
};

const nullableText = z.string().nullable();

const leadRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: nullableText,
  lead_at: z.string(),
  run_id: nullableText,
  tool_id: nullableText,
  tool_version: nullableText,
  scores: z.unknown(),
  completed_at: nullableText,
  call_status: nullableText,
  opened_at: nullableText,
  start_time: nullableText,
  lead_status: z.enum(leadStatuses).nullable(),
  note: nullableText,
  status_updated_at: nullableText,
  status_updated_by: nullableText,
  business_name: z.unknown(),
  industry: z.unknown(),
  hub_client_id: z.number().int().nullable(),
  hub_outcome: z.enum(["created", "linked"]).nullable(),
});

/** One lead as the page and the export read it; scores and facts are parsed by the caller. */
export type LeadRow = {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  /** The lead's date (AC-12): newest call intent, or the report's completion. */
  readonly leadAt: string;
  readonly report: {
    readonly runId: string;
    readonly toolId: string;
    readonly toolVersion: string;
    readonly scores: unknown;
    readonly completedAt: string;
  } | null;
  /** Asked for a call only: booked (with the start time) or opened. */
  readonly call:
    | { readonly kind: "booked"; readonly startTime: string | null }
    | { readonly kind: "opened"; readonly openedAt: string | null }
    | null;
  readonly status: LeadStatus;
  readonly note: string | null;
  readonly statusUpdatedAt: string | null;
  readonly statusUpdatedBy: string | null;
  /** Raw stored fact values (`parseFact` them). */
  readonly businessName: unknown;
  readonly industry: unknown;
  /** Sent to Hub (spec 0023, AC-9), whatever the status is now. */
  readonly hubLink: {
    readonly hubClientId: number;
    readonly outcome: "created" | "linked";
  } | null;
};

const toLead = (r: z.infer<typeof leadRowSchema>): LeadRow => ({
  userId: r.id,
  email: r.email,
  name: r.name,
  leadAt: r.lead_at,
  report:
    r.run_id && r.tool_id && r.tool_version && r.completed_at
      ? {
          runId: r.run_id,
          toolId: r.tool_id,
          toolVersion: r.tool_version,
          scores: r.scores,
          completedAt: r.completed_at,
        }
      : null,
  call:
    r.call_status === null
      ? null
      : r.call_status === "booked"
        ? { kind: "booked", startTime: r.start_time }
        : { kind: "opened", openedAt: r.opened_at },
  status: r.lead_status ?? "new",
  note: r.note,
  statusUpdatedAt: r.status_updated_at,
  statusUpdatedBy: r.status_updated_by,
  businessName: r.business_name,
  industry: r.industry,
  hubLink:
    r.hub_client_id !== null && r.hub_outcome !== null
      ? { hubClientId: r.hub_client_id, outcome: r.hub_outcome }
      : null,
});

/** A Beacon run with any category under 50% (AC-10). Casts only real numbers. */
const weakBeacon = (scores: SQL): SQL => sql`EXISTS (
  SELECT 1 FROM jsonb_each(
    CASE WHEN jsonb_typeof(${scores}->'categories') = 'object'
         THEN ${scores}->'categories' ELSE '{}'::jsonb END
  ) e
  WHERE CASE WHEN jsonb_typeof(e.value->'percentage') = 'number'
             THEN (e.value->>'percentage')::numeric < 50 ELSE false END
)`;

const toolFilter = (tool: LeadTool): SQL =>
  tool === "any"
    ? sql`l.tool_id IN ('stellar', 'beacon')`
    : sql`l.tool_id = ${tool}`;

/**
 * The rows for one tab and its filters, newest lead first, after `cursor`, at most
 * `limit` (AC-10, AC-12, AC-13). Pure SQL building, no I/O.
 */
export const leadsQuery = (
  filters: LeadFilters,
  scope: LeadScope,
  after: readonly [string, string] | null,
  limit: number,
): SQL => {
  const latest = sql`
    SELECT DISTINCT ON (r.user_id, r.tool_id)
           r.id, r.user_id, r.tool_id, r.tool_version, r.scores, r.completed_at
    FROM tool_run r
    WHERE r.status = 'completed' AND r.completed_at IS NOT NULL
      AND r.tool_id IN ('stellar', 'beacon')
    ORDER BY r.user_id, r.tool_id, r.completed_at DESC, r.id DESC`;

  const asked = sql`
    SELECT DISTINCT ON (c.user_id)
           c.user_id, c.status, c.opened_at, c.start_time,
           coalesce(greatest(c.opened_at, c.booked_at), c.created_at) AS lead_at
    FROM consultation c
    WHERE c.opened_at IS NOT NULL OR c.status = 'booked'
    ORDER BY c.user_id,
             coalesce(greatest(c.opened_at, c.booked_at), c.created_at) DESC, c.id DESC`;

  const prospect = sql`
    SELECT DISTINCT ON (l.user_id) l.*, l.completed_at AS lead_at
    FROM latest l
    WHERE ${toolFilter(filters.tool)}
      AND ((l.tool_id = 'stellar' AND l.scores->>'level' IN ('red', 'yellow'))
        OR (l.tool_id = 'beacon' AND ${weakBeacon(sql`l.scores`)}))
    ORDER BY l.user_id, l.completed_at DESC, l.id DESC`;

  const lead =
    filters.tab === "asked"
      ? sql`
        FROM asked a
        JOIN "user" u ON u.id = a.user_id
        ${filters.tool === "any" ? sql`LEFT` : sql``} JOIN LATERAL (
          SELECT l.* FROM latest l
          WHERE l.user_id = u.id AND ${toolFilter(filters.tool)}
          ORDER BY l.completed_at DESC, l.id DESC LIMIT 1
        ) rep ON TRUE
        CROSS JOIN LATERAL (SELECT a.lead_at) d`
      : sql`
        FROM prospect rep
        JOIN "user" u ON u.id = rep.user_id
        CROSS JOIN LATERAL (SELECT rep.lead_at) d
        LEFT JOIN asked a ON FALSE`;

  const conditions: SQL[] = [
    sql`u.is_anonymous IS NOT TRUE`,
    sql`NOT EXISTS (SELECT 1 FROM contact_preference cp WHERE cp.user_id = u.id)`,
    includedEmail(sql`u.email`, scope.staffEmails, scope.excludedDomains),
  ];
  if (filters.tab === "prospects") {
    conditions.push(
      sql`NOT EXISTS (SELECT 1 FROM asked x WHERE x.user_id = u.id)`,
      sql`EXISTS (
        SELECT 1 FROM policy_acceptance pa
        WHERE pa.user_id = u.id AND pa.policy = 'privacy'
          AND pa.version >= ${scope.privacyVersion})`,
    );
  }
  if (filters.status === "new") conditions.push(sql`ls.user_id IS NULL`);
  else if (filters.status !== "any")
    conditions.push(sql`ls.status = ${filters.status}::lead_status_kind`);
  if (filters.period !== "all")
    conditions.push(
      sql`d.lead_at >= now() - make_interval(days => ${Number(filters.period)})`,
    );
  if (after)
    conditions.push(
      sql`(d.lead_at, u.id) < (${after[0]}::timestamptz, ${after[1]}::uuid)`,
    );

  return sql`
    WITH latest AS (${latest}), asked AS (${asked}), prospect AS (${prospect})
    SELECT u.id, u.email, u.name, d.lead_at::text AS lead_at,
           rep.id::text AS run_id, rep.tool_id, rep.tool_version, rep.scores,
           rep.completed_at::text AS completed_at,
           a.status::text AS call_status, a.opened_at::text AS opened_at,
           a.start_time::text AS start_time,
           ls.status::text AS lead_status, ls.note,
           ls.updated_at::text AS status_updated_at, upd.email AS status_updated_by,
           bp.facts->'business_name'->'value' AS business_name,
           bp.facts->'industry'->'value' AS industry,
           hl.hub_client_id, hl.outcome::text AS hub_outcome
    ${lead}
    LEFT JOIN lead_status ls ON ls.user_id = u.id
    LEFT JOIN "user" upd ON upd.id = ls.updated_by
    LEFT JOIN business_profile bp ON bp.user_id = u.id
    LEFT JOIN hub_link hl ON hl.user_id = u.id
    WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY d.lead_at DESC, u.id DESC
    LIMIT ${limit}`;
};

const parseRows = (rows: { readonly rows: readonly unknown[] }): LeadRow[] =>
  rows.rows.map((r) => toLead(leadRowSchema.parse(r)));

export type LeadsPage = {
  readonly items: readonly LeadRow[];
  readonly next: string | null;
};

/** One page of `/staff/leads`, with its `staff_view_leads` audit row (AC-16). */
export const leadsPage = async (
  staffUserId: string,
  filters: LeadFilters,
  scope: LeadScope,
  cursor: string | undefined,
): Promise<Result<LeadsPage, { readonly code: "invalid_cursor" }>> => {
  const after =
    cursor === undefined || cursor === "" ? null : decodeListCursor(cursor);
  if (cursor && after === null) return err({ code: "invalid_cursor" });
  const details = auditDetailsSchemas.staff_view_leads.parse({
    tab: filters.tab,
  });
  const [, rows] = await db.batch([
    db.execute(sql`
      INSERT INTO audit_event (id, actor_user_id, action, details)
      VALUES (${newId()}::uuid, ${staffUserId}::uuid, 'staff_view_leads',
              ${JSON.stringify(details)}::jsonb)`),
    db.execute(leadsQuery(filters, scope, after, LEADS_PAGE + 1)),
  ]);
  const all = parseRows(rows);
  const items = all.slice(0, LEADS_PAGE);
  const last = items.at(-1);
  return ok({
    items,
    next:
      all.length > LEADS_PAGE && last
        ? encodeListCursor({ lastMessageAt: last.leadAt, id: last.userId })
        : null,
  });
};

/**
 * Up to 1,000 rows for the CSV (AC-15), with the `staff_export_leads` audit row holding
 * the tab, the filters and the count, written in the same batch before anything is sent.
 */
export const leadsExport = async (
  staffUserId: string,
  filters: LeadFilters,
  scope: LeadScope,
): Promise<readonly LeadRow[]> => {
  const query = leadsQuery(filters, scope, null, LEADS_EXPORT_MAX);
  const base = { ...filters };
  // Checked with a placeholder count; the real count comes from the same query in SQL.
  auditDetailsSchemas.staff_export_leads.parse({ ...base, count: 0 });
  const [, rows] = await db.batch([
    db.execute(sql`
      INSERT INTO audit_event (id, actor_user_id, action, details)
      SELECT ${newId()}::uuid, ${staffUserId}::uuid, 'staff_export_leads',
             ${JSON.stringify(base)}::jsonb
               || jsonb_build_object('count', (SELECT count(*) FROM (${query}) q))`),
    db.execute(query),
  ]);
  return parseRows(rows);
};

export type SetLeadInput = {
  readonly clientId: string;
  readonly status: LeadStatus;
  /** Trimmed; null when empty. */
  readonly note: string | null;
};

/**
 * Sets a lead's status and note in one statement that also writes the
 * `staff_lead_update` audit row, only when something changed (AC-14). New with no note
 * deletes the row. New with a note has nothing to store under (no row means New), so it
 * is refused. Guests are never leads.
 */
export const setLeadStatus = async (
  staffUserId: string,
  input: SetLeadInput,
): Promise<
  Result<{ readonly changed: boolean }, { readonly code: "note_needs_status" }>
> => {
  if (input.status === "new" && input.note !== null)
    return err({ code: "note_needs_status" });
  const audit = (from: SQL) => sql`
    INSERT INTO audit_event (id, actor_user_id, action, subject_user_id, details)
    SELECT ${newId()}::uuid, ${staffUserId}::uuid, 'staff_lead_update', w.user_id,
           jsonb_build_object('status', ${input.status}::text)
    FROM ${from} w
    RETURNING subject_user_id`;
  const statement =
    input.status === "new"
      ? sql`
        WITH changed AS (
          DELETE FROM lead_status WHERE user_id = ${input.clientId}::uuid
          RETURNING user_id
        ) ${audit(sql`changed`)}`
      : sql`
        WITH changed AS (
          INSERT INTO lead_status (user_id, status, note, updated_by, updated_at)
          SELECT u.id, ${input.status}::lead_status_kind, ${input.note},
                 ${staffUserId}::uuid, now()
          FROM "user" u
          WHERE u.id = ${input.clientId}::uuid AND u.is_anonymous IS NOT TRUE
          ON CONFLICT (user_id) DO UPDATE
            SET status = excluded.status, note = excluded.note,
                updated_by = excluded.updated_by, updated_at = now()
            WHERE lead_status.status IS DISTINCT FROM excluded.status
               OR lead_status.note IS DISTINCT FROM excluded.note
          RETURNING user_id
        ) ${audit(sql`changed`)}`;
  const result = await db.execute(statement);
  return ok({ changed: result.rows.length > 0 });
};
