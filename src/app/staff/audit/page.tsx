import Link from "next/link";
import {
  EmptyState,
  PageHeader,
  Panel,
  Pill,
  table,
  type PillTone,
} from "@/components/page/page-parts";
import { formatDay, formatTime, signed } from "@/components/staff/staff-format";
import * as audit from "@/db/queries/audit";
import { isUuid } from "@/db/queries/codecs";
import * as staffQueries from "@/db/queries/staff";
import { currentStaff } from "../guard";

// Staff data is read fresh on every visit (spec 0021, AC-10), so the page blocks by design.
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" && v !== "" ? v : undefined;

const ACTION_LABEL: Readonly<Record<audit.AuditAction, string>> = {
  staff_view_client: "Viewed client",
  staff_view_report: "Viewed report",
  staff_credit_adjust: "Corrected credits",
  staff_denied: "Refused staff access",
  guest_link: "Guest linked to account",
  account_delete: "Deleted account",
  staff_view_leads: "Viewed leads",
  staff_export_leads: "Exported leads",
  staff_lead_update: "Updated lead",
  staff_send_to_hub: "Sent to Hub",
};

const amountOf = (details: Record<string, unknown>): string => {
  const amount = details.amount;
  return typeof amount === "number" ? signed(amount) : "";
};

const CELL = table.cell;

/** Changes stand out from views; a refused access is red. */
const ACTION_TONE: Readonly<Record<audit.AuditAction, PillTone>> = {
  staff_view_client: "neutral",
  staff_view_report: "neutral",
  staff_view_leads: "neutral",
  staff_export_leads: "blue",
  staff_lead_update: "blue",
  staff_send_to_hub: "good",
  staff_credit_adjust: "caution",
  guest_link: "good",
  account_delete: "risk",
  staff_denied: "risk",
};
const LINK = "underline-offset-4 hover:underline";

/**
 * The audit log (spec 0021, AC-8): newest first, 50 a page, filtered by staff member
 * (`actor`) or client (`subject`).
 */
export default async function StaffAuditPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  await currentStaff();
  const params = await searchParams;
  const actor = one(params.actor);
  const subject = one(params.subject);
  const filters = {
    ...(actor && isUuid(actor) ? { actor } : {}),
    ...(subject && isUuid(subject) ? { subject } : {}),
  };
  const page = await audit.list({ ...filters, cursor: one(params.cursor) });
  const rows = page.ok ? page.value.items : [];
  const emails = await staffQueries.emailsOf(
    rows.flatMap((r) =>
      [r.actorUserId, r.subjectUserId].filter((x) => x !== null),
    ),
  );
  const who = (id: string | null) =>
    id === null ? "System" : (emails.get(id) ?? id);
  const query = (extra: Record<string, string>) =>
    `/staff/audit?${new URLSearchParams({ ...filters, ...extra }).toString()}`;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who looked at or changed client data. Kept for 2 years."
        actions={
          filters.actor || filters.subject ? (
            <Link
              href="/staff/audit"
              className={`${LINK} inline-flex min-h-11 items-center text-sm font-medium text-primary`}
            >
              Clear the filter
            </Link>
          ) : null
        }
      />
      <Panel flush>
        {!page.ok ? (
          <EmptyState>That page link is out of date.</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>Nothing recorded.</EmptyState>
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.head}>
                <tr className={table.headRow}>
                  <th className={table.th}>When</th>
                  <th className={table.th}>Who</th>
                  <th className={table.th}>What</th>
                  <th className={table.th}>Client</th>
                  <th className={table.th}>Change</th>
                  <th className={table.th}>Reason</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className={`${CELL} whitespace-nowrap`}>
                      {formatDay(r.at)}{" "}
                      <span className="text-muted-foreground tabular-nums">
                        {formatTime(r.at)}
                      </span>
                    </td>
                    <td className={`${CELL} break-all`}>
                      {r.actorUserId ? (
                        <Link
                          href={query({ actor: r.actorUserId })}
                          className={LINK}
                        >
                          {who(r.actorUserId)}
                        </Link>
                      ) : (
                        "System"
                      )}
                    </td>
                    <td className={CELL}>
                      <Pill tone={ACTION_TONE[r.action]}>
                        {ACTION_LABEL[r.action]}
                      </Pill>
                    </td>
                    <td className={`${CELL} break-all`}>
                      {r.subjectUserId ? (
                        <Link
                          href={query({ subject: r.subjectUserId })}
                          className={LINK}
                        >
                          {who(r.subjectUserId)}
                        </Link>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className={`${CELL} tabular-nums`}>
                      {amountOf(r.details)}
                    </td>
                    <td className={`${CELL} break-words`}>{r.reason ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {page.ok && page.value.next ? (
        <Link
          href={query({ cursor: page.value.next })}
          className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Older entries
        </Link>
      ) : null}
    </>
  );
}
