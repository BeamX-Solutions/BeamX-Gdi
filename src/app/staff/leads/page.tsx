import Link from "next/link";
import {
  EmptyState,
  PageHeader,
  Panel,
  Pill,
} from "@/components/page/page-parts";
import {
  leadStatusLabel,
  leadStatusTone,
  leadVerdictTone,
} from "@/components/staff/lead-format";
import { hubControl } from "@/components/staff/hub-format";
import { HubSend } from "@/components/staff/hub-send";
import { LeadStatusEditor } from "@/components/staff/lead-status-editor";
import { SELECT_CLASS } from "@/components/staff/select-field";
import { formatDay, formatTime } from "@/components/staff/staff-format";
import { Button } from "@/components/ui/button";
import { DownloadIcon } from "lucide-react";
import {
  leadFiltersQuery,
  leadStatuses,
  parseLeadFilters,
  type LeadFilters,
  type LeadTab,
} from "@/db/queries/lead-filters";
import * as leads from "@/db/queries/leads";
import {
  previewHubSendAction,
  sendToHubAction,
  setLeadStatusAction,
} from "../actions";
import { hubConfig, hubHref } from "../hub-view";
import { currentStaff } from "../guard";
import { leadScope, leadView, type LeadView } from "./lead-view";

// Staff data is read fresh on every visit (spec 0021, AC-10), so the page blocks by design.
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const LINK = "underline-offset-4 hover:underline";

const TABS: readonly { readonly tab: LeadTab; readonly label: string }[] = [
  { tab: "asked", label: "Asked for a call" },
  { tab: "prospects", label: "Prospects" },
];

const TAB_HINT: Readonly<Record<LeadTab, string>> = {
  asked: "Clients who opened the booking dialog or booked a strategy call.",
  prospects:
    "Clients whose latest Stellar was Red or Yellow, or whose latest Beacon has an area under 50%. Listed once they accepted the current privacy notice.",
};

/**
 * The consulting leads list (spec 0022, AC-10 to AC-16): two tabs, filters in the URL,
 * 50 a page, a status and note per lead, and a CSV of the same rows. Each render writes
 * a `staff_view_leads` audit row with its reads.
 */
export default async function StaffLeadsPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const staff = await currentStaff();
  const params = await searchParams;
  const filters = parseLeadFilters(params);
  const cursor = typeof params.cursor === "string" ? params.cursor : undefined;
  const page = await leads.leadsPage(staff.id, filters, leadScope(), cursor);
  const views = page.ok ? page.value.items.map(leadView) : [];
  const hubConnected = hubConfig() !== null;

  return (
    <>
      <PageHeader
        title="Leads"
        description={TAB_HINT[filters.tab]}
        actions={
          <Button asChild variant="outline">
            <a
              href={`/staff/leads/export${leadFiltersQuery(filters)}`}
              download
            >
              <DownloadIcon aria-hidden />
              Export CSV
            </a>
          </Button>
        }
      />

      <nav aria-label="Lead groups" className="flex gap-1 border-b">
        {TABS.map(({ tab, label }) => {
          const current = tab === filters.tab;
          return (
            <Link
              key={tab}
              href={`/staff/leads${leadFiltersQuery({ ...filters, tab })}`}
              aria-current={current ? "page" : undefined}
              className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium transition-colors ${
                current
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      <Panel flush title={<FilterForm filters={filters} />}>
        {!page.ok ? (
          <EmptyState>
            That page link is out of date.{" "}
            <Link
              href={`/staff/leads${leadFiltersQuery(filters)}`}
              className={`${LINK} text-primary`}
            >
              Start from the first page
            </Link>
          </EmptyState>
        ) : views.length === 0 ? (
          <EmptyState>No leads match.</EmptyState>
        ) : (
          <ul className="divide-y">
            {views.map((v) => (
              <LeadItem
                key={v.row.userId}
                view={v}
                tab={filters.tab}
                hubConnected={hubConnected}
              />
            ))}
          </ul>
        )}
      </Panel>

      {page.ok && page.value.next ? (
        <Link
          href={`/staff/leads${leadFiltersQuery(filters, { cursor: page.value.next })}`}
          className={`${LINK} self-start text-sm text-primary`}
        >
          Older leads
        </Link>
      ) : null}
    </>
  );
}

function FilterForm({ filters }: { readonly filters: LeadFilters }) {
  return (
    <form
      method="get"
      action="/staff/leads"
      className="flex w-full flex-col gap-3 py-2 font-normal md:flex-row md:flex-wrap md:items-end"
    >
      {filters.tab !== "asked" ? (
        <input type="hidden" name="tab" value={filters.tab} />
      ) : null}
      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground md:w-40">
        Tool
        <select
          name="tool"
          defaultValue={filters.tool}
          className={SELECT_CLASS}
        >
          <option value="any">Any</option>
          <option value="stellar">Stellar</option>
          <option value="beacon">Beacon</option>
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground md:w-44">
        Lead status
        <select
          name="status"
          defaultValue={filters.status}
          className={SELECT_CLASS}
        >
          <option value="any">Any</option>
          {leadStatuses.map((s) => (
            <option key={s} value={s}>
              {leadStatusLabel[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground md:w-40">
        Period
        <select
          name="period"
          defaultValue={filters.period}
          className={SELECT_CLASS}
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="all">All time</option>
        </select>
      </label>
      <Button type="submit">Apply</Button>
    </form>
  );
}

function LeadItem({
  view,
  tab,
  hubConnected,
}: {
  readonly view: LeadView;
  readonly tab: LeadTab;
  readonly hubConnected: boolean;
}) {
  const { row } = view;
  const client = `/staff/clients/${row.userId}`;
  const who =
    [row.name, view.businessName, view.industry]
      .filter((x) => x !== null && x !== "")
      .join(" · ") || "No name or business yet";
  return (
    <li className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-start md:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5 text-sm">
        <Link
          href={client}
          className={`${LINK} text-base font-semibold break-all`}
        >
          {row.email}
        </Link>
        <p className="text-muted-foreground">{who}</p>
        <div className="flex flex-wrap items-center gap-2">
          {row.report ? (
            <>
              <Link
                href={`${client}/runs/${row.report.runId}`}
                className={`${LINK} font-medium text-primary`}
              >
                {view.tool}
                {view.score === "" ? "" : ` ${view.score}/100`}
              </Link>
              {view.verdict ? (
                <Pill tone={leadVerdictTone(view.verdict)}>{view.verdict}</Pill>
              ) : null}
              <span className="text-muted-foreground">{view.reportDay}</span>
            </>
          ) : (
            <span className="text-muted-foreground">No report</span>
          )}
        </div>
        {tab === "asked" && view.callStatus ? (
          <p>
            {view.callStatus}
            {view.callTime ? (
              <span className="text-muted-foreground tabular-nums">
                {" "}
                · {view.callTime}
              </span>
            ) : null}
          </p>
        ) : null}
        {row.note ? (
          <p className="rounded-md bg-secondary px-3 py-2 whitespace-pre-line text-muted-foreground">
            {row.note}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col items-start gap-2 text-sm md:items-end">
        <Pill tone={leadStatusTone(row.status)}>{view.statusLabel}</Pill>
        {row.statusUpdatedAt ? (
          <span className="text-xs text-muted-foreground">
            {row.statusUpdatedBy ?? "Former staff"},{" "}
            {formatDay(row.statusUpdatedAt)} {formatTime(row.statusUpdatedAt)}
          </span>
        ) : null}
        <LeadStatusEditor
          clientId={row.userId}
          email={row.email}
          status={row.status}
          note={row.note}
          onSave={setLeadStatusAction}
        />
        <HubSend
          clientId={row.userId}
          email={row.email}
          control={hubControl({
            status: row.status,
            // The list never shows a client who turned contact off (spec 0022, AC-13).
            contactOff: false,
            link: row.hubLink,
            connected: hubConnected,
            hrefFor: hubHref,
          })}
          onPreview={previewHubSendAction}
          onSend={sendToHubAction}
        />
      </div>
    </li>
  );
}
