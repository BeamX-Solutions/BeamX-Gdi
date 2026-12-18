import Link from "next/link";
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
};

const amountOf = (details: Record<string, unknown>): string => {
  const amount = details.amount;
  return typeof amount === "number" ? signed(amount) : "";
};

const CELL = "px-4 py-2";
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
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          Who looked at or changed client data. Kept for 2 years.
          {filters.actor || filters.subject ? (
            <>
              {" "}
              <Link href="/staff/audit" className={`${LINK} text-primary`}>
                Clear the filter
              </Link>
            </>
          ) : null}
        </p>
      </div>
      {!page.ok ? (
        <p className="text-sm text-muted-foreground">
          That page link is out of date.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing recorded.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th className={`${CELL} font-medium`}>When</th>
                <th className={`${CELL} font-medium`}>Who</th>
                <th className={`${CELL} font-medium`}>What</th>
                <th className={`${CELL} font-medium`}>Client</th>
                <th className={`${CELL} font-medium`}>Change</th>
                <th className={`${CELL} font-medium`}>Reason</th>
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
                  <td className={CELL}>{ACTION_LABEL[r.action]}</td>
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
