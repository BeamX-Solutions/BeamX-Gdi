import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { billingConfig } from "@/billing/config";
import {
  EmptyState,
  PageHeader,
  Panel,
  Pill,
  StatCard,
  StatGrid,
  table,
} from "@/components/page/page-parts";
import { AdjustCreditsForm } from "@/components/staff/adjust-credits-form";
import {
  HUB_CONTACT_OFF_LINE,
  hubControl,
} from "@/components/staff/hub-format";
import { HubSend } from "@/components/staff/hub-send";
import {
  leadStatusLabel,
  leadStatusTone,
} from "@/components/staff/lead-format";
import {
  formatDay,
  formatNaira,
  scoreOf,
  signed,
  statusPill,
} from "@/components/staff/staff-format";
import { ChevronLeftIcon } from "lucide-react";
import { isUuid } from "@/db/queries/codecs";
import * as hubQueries from "@/db/queries/hub";
import * as staffQueries from "@/db/queries/staff";
import { getTool } from "@/tools/registry";
import {
  adjustCreditsAction,
  previewHubSendAction,
  sendToHubAction,
} from "../../actions";
import { hubConfig, hubHref } from "../../hub-view";
import { currentStaff } from "../../guard";

// Staff data is read fresh on every visit (spec 0021, AC-10), so the page blocks by design.
export const instant = false;

type Props = {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" && v !== "" ? v : undefined;

const toolName = (id: string): string => {
  const tool = getTool(id);
  return tool.ok ? tool.value.name : id;
};

const LINK = "font-medium text-primary underline-offset-4 hover:underline";
const MORE =
  "inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline";

function Table({
  head,
  children,
}: {
  readonly head: readonly string[];
  readonly children: ReactNode;
}) {
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead className={table.head}>
          <tr className={table.headRow}>
            {head.map((h) => (
              <th key={h} className={table.th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const Empty = ({ text }: { readonly text: string }) => (
  <EmptyState>{text}</EmptyState>
);

const StatusPill = ({ status }: { readonly status: string }) => {
  const p = statusPill(status);
  return <Pill tone={p.tone}>{p.label}</Pill>;
};

const CELL = `${table.cell} whitespace-nowrap`;
const Foot = ({ children }: { readonly children: ReactNode }) => (
  <div className="border-t px-4">{children}</div>
);

/**
 * One client (spec 0021, AC-3, AC-5, AC-6): who they are, their runs, credits with the
 * ledger, payments and bookings, and the credit correction. Reading the page writes one
 * `staff_view_client` audit row in the same batch.
 */
export default async function StaffClientPage({ params, searchParams }: Props) {
  const staff = await currentStaff();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const runsCursor = one(query.runs);
  const ledgerCursor = one(query.ledger);
  const [page, hub] = await Promise.all([
    staffQueries.clientPage(staff.id, id, {
      runs: runsCursor,
      ledger: ledgerCursor,
    }),
    hubQueries.hubContext(id),
  ]);
  if (!page.ok) {
    if (page.error.code === "not_found") notFound();
    return (
      <Empty text="That page link is out of date. Open the client again." />
    );
  }
  const { client, account, runs, ledger, payments, bookings } = page.value;
  const base = `/staff/clients/${client.id}`;

  return (
    <>
      <PageHeader
        crumbs={
          <Link
            href="/staff"
            className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline md:min-h-6"
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
            Clients
          </Link>
        }
        title={client.email}
        description={
          [client.name.trim(), `signed up ${formatDay(client.createdAt)}`]
            .filter((part) => part !== "")
            .join(" · ") + (client.isAnonymous ? " · guest" : "")
        }
        actions={client.isAnonymous ? <Pill>Guest</Pill> : null}
      />

      <StatGrid className="md:grid-cols-4">
        <StatCard
          label="Credit balance"
          tone="primary"
          value={account === null ? "None" : String(account.balance)}
        />
        <StatCard
          label="On hold"
          value={account === null ? "None" : String(account.held)}
        />
        <StatCard label="Payments" value={String(payments.length)} />
        <StatCard label="Strategy calls" value={String(bookings.length)} />
      </StatGrid>

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Panel title="Runs" flush>
            {runs.items.length === 0 ? (
              <Empty text="No runs yet." />
            ) : (
              <Table head={["Tool", "Status", "Started", "Score", "Report"]}>
                {runs.items.map((r) => {
                  const score = scoreOf(r.scores);
                  return (
                    <tr key={r.id} className={table.row}>
                      <td className={`${CELL} font-medium`}>
                        {toolName(r.toolId)}
                      </td>
                      <td className={CELL}>
                        <StatusPill status={r.status} />
                      </td>
                      <td className={CELL}>{formatDay(r.createdAt)}</td>
                      <td className={`${CELL} tabular-nums`}>
                        {score === null ? "None" : `${score} / 100`}
                      </td>
                      <td className={CELL}>
                        {r.reportStatus === "ready" ? (
                          <Link href={`${base}/runs/${r.id}`} className={LINK}>
                            Open report
                          </Link>
                        ) : r.reportStatus ? (
                          <StatusPill status={r.reportStatus} />
                        ) : (
                          "None"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
            {runs.next ? (
              <Foot>
                <Link href={`${base}?runs=${runs.next}`} className={MORE}>
                  Older runs
                </Link>
              </Foot>
            ) : runsCursor ? (
              <Foot>
                <Link href={base} className={MORE}>
                  Back to the newest runs
                </Link>
              </Foot>
            ) : null}
          </Panel>

          <Panel title="Credit ledger" flush>
            {ledger.items.length === 0 ? (
              <Empty text="No ledger entries." />
            ) : (
              <Table
                head={[
                  "Date",
                  "Kind",
                  "Change",
                  "Balance after",
                  "Reason",
                  "By",
                ]}
              >
                {ledger.items.map((l) => (
                  <tr key={l.id} className={table.row}>
                    <td className={CELL}>{formatDay(l.createdAt)}</td>
                    <td className={CELL}>{l.kind.replace("_", " ")}</td>
                    <td
                      className={`${CELL} font-medium tabular-nums ${l.amount < 0 ? "text-verdict-risk-strong" : "text-verdict-good-strong"}`}
                    >
                      {signed(l.amount)}
                    </td>
                    <td className={`${CELL} tabular-nums`}>{l.balanceAfter}</td>
                    <td className={`${table.cell} min-w-40 break-words`}>
                      {l.reason ?? ""}
                    </td>
                    <td className={`${table.cell} break-all`}>{l.actor}</td>
                  </tr>
                ))}
              </Table>
            )}
            {ledger.next ? (
              <Foot>
                <Link href={`${base}?ledger=${ledger.next}`} className={MORE}>
                  Older entries
                </Link>
              </Foot>
            ) : ledgerCursor ? (
              <Foot>
                <Link href={base} className={MORE}>
                  Back to the newest entries
                </Link>
              </Foot>
            ) : null}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {hub !== null ? (
            <Panel title="Lead">
              <div className="flex flex-col items-start gap-3 text-sm">
                <Pill tone={leadStatusTone(hub.status)}>
                  {leadStatusLabel[hub.status]}
                </Pill>
                {hub.contactOff && hub.link === null ? (
                  <p className="text-muted-foreground">
                    {HUB_CONTACT_OFF_LINE}.
                  </p>
                ) : null}
                <HubSend
                  clientId={hub.userId}
                  email={hub.email}
                  control={hubControl({
                    status: hub.status,
                    contactOff: hub.contactOff,
                    link: hub.link,
                    connected: hubConfig() !== null,
                    hrefFor: hubHref,
                  })}
                  onPreview={previewHubSendAction}
                  onSend={sendToHubAction}
                />
              </div>
            </Panel>
          ) : null}

          <Panel title="Correct credits">
            <AdjustCreditsForm
              clientId={client.id}
              account={account}
              starterGrant={billingConfig.grants.starter}
              onSubmit={adjustCreditsAction}
            />
          </Panel>

          <Panel title="Payments" flush>
            {payments.length === 0 ? (
              <Empty text="No payments." />
            ) : (
              <ul className="divide-y">
                {payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium tabular-nums">
                        {p.currency === "NGN"
                          ? formatNaira(p.amountKobo)
                          : `${p.amountKobo / 100} ${p.currency}`}
                      </span>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {p.credits} credits ·{" "}
                        {formatDay(p.paidAt ?? p.createdAt)}
                      </span>
                    </div>
                    <StatusPill status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Strategy calls" flush>
            {bookings.length === 0 ? (
              <Empty text="No calls offered or booked." />
            ) : (
              <ul className="divide-y">
                {bookings.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex flex-col gap-0.5 text-sm">
                      <span className="font-medium">
                        {b.startTime ? formatDay(b.startTime) : "No time yet"}
                      </span>
                      <span className="text-muted-foreground">
                        {b.canceledAt
                          ? `Canceled ${formatDay(b.canceledAt)}`
                          : b.bookedAt
                            ? `Booked ${formatDay(b.bookedAt)}`
                            : "Offered in chat"}
                      </span>
                    </div>
                    <StatusPill status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
