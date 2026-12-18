import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { billingConfig } from "@/billing/config";
import { AdjustCreditsForm } from "@/components/staff/adjust-credits-form";
import {
  formatDay,
  formatNaira,
  scoreOf,
  signed,
} from "@/components/staff/staff-format";
import { isUuid } from "@/db/queries/codecs";
import * as staffQueries from "@/db/queries/staff";
import { getTool } from "@/tools/registry";
import { adjustCreditsAction } from "../../actions";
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

const LINK = "font-medium underline-offset-4 hover:underline";
const MORE =
  "inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline";

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Table({
  head,
  children,
}: {
  readonly head: readonly string[];
  readonly children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            {head.map((h) => (
              <th key={h} className="px-4 py-2 font-medium">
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
  <p className="text-sm text-muted-foreground">{text}</p>
);

const CELL = "px-4 py-2";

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
  const page = await staffQueries.clientPage(staff.id, id, {
    runs: runsCursor,
    ledger: ledgerCursor,
  });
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
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold break-words">{client.email}</h1>
        <p className="text-sm text-muted-foreground">
          {[client.name.trim(), `signed up ${formatDay(client.createdAt)}`]
            .filter((part) => part !== "")
            .join(" · ")}
          {client.isAnonymous ? " · guest" : ""}
        </p>
      </div>

      <Section title="Runs">
        {runs.items.length === 0 ? (
          <Empty text="No runs yet." />
        ) : (
          <Table head={["Tool", "Status", "Started", "Score", "Report"]}>
            {runs.items.map((r) => {
              const score = scoreOf(r.scores);
              return (
                <tr key={r.id} className="border-b last:border-0">
                  <td className={CELL}>{toolName(r.toolId)}</td>
                  <td className={CELL}>{r.status.replace("_", " ")}</td>
                  <td className={CELL}>{formatDay(r.createdAt)}</td>
                  <td className={`${CELL} tabular-nums`}>
                    {score === null ? "None" : `${score} / 100`}
                  </td>
                  <td className={CELL}>
                    {r.reportStatus === "ready" ? (
                      <Link href={`${base}/runs/${r.id}`} className={LINK}>
                        Open report
                      </Link>
                    ) : (
                      (r.reportStatus ?? "None")
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        {runs.next ? (
          <Link href={`${base}?runs=${runs.next}`} className={MORE}>
            Older runs
          </Link>
        ) : runsCursor ? (
          <Link href={base} className={MORE}>
            Back to the newest runs
          </Link>
        ) : null}
      </Section>

      <Section title="Credits">
        <p className="text-sm">
          {account === null ? (
            "No credit account yet."
          ) : (
            <>
              Balance{" "}
              <span className="font-semibold tabular-nums">
                {account.balance}
              </span>
              , on hold <span className="tabular-nums">{account.held}</span>
            </>
          )}
        </p>
        <div className="rounded-xl border bg-card p-4 text-card-foreground md:p-5">
          <AdjustCreditsForm
            clientId={client.id}
            account={account}
            starterGrant={billingConfig.grants.starter}
            onSubmit={adjustCreditsAction}
          />
        </div>
        {ledger.items.length === 0 ? (
          <Empty text="No ledger entries." />
        ) : (
          <Table
            head={["Date", "Kind", "Change", "Balance after", "Reason", "By"]}
          >
            {ledger.items.map((l) => (
              <tr key={l.id} className="border-b last:border-0">
                <td className={CELL}>{formatDay(l.createdAt)}</td>
                <td className={CELL}>{l.kind.replace("_", " ")}</td>
                <td className={`${CELL} tabular-nums`}>{signed(l.amount)}</td>
                <td className={`${CELL} tabular-nums`}>{l.balanceAfter}</td>
                <td className={`${CELL} break-words`}>{l.reason ?? ""}</td>
                <td className={`${CELL} break-all`}>{l.actor}</td>
              </tr>
            ))}
          </Table>
        )}
        {ledger.next ? (
          <Link href={`${base}?ledger=${ledger.next}`} className={MORE}>
            Older entries
          </Link>
        ) : ledgerCursor ? (
          <Link href={base} className={MORE}>
            Back to the newest entries
          </Link>
        ) : null}
      </Section>

      <Section title="Payments">
        {payments.length === 0 ? (
          <Empty text="No payments." />
        ) : (
          <Table head={["Date", "Amount", "Credits", "Status"]}>
            {payments.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className={CELL}>{formatDay(p.paidAt ?? p.createdAt)}</td>
                <td className={`${CELL} tabular-nums`}>
                  {p.currency === "NGN"
                    ? formatNaira(p.amountKobo)
                    : `${p.amountKobo / 100} ${p.currency}`}
                </td>
                <td className={`${CELL} tabular-nums`}>{p.credits}</td>
                <td className={CELL}>{p.status}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="Strategy calls">
        {bookings.length === 0 ? (
          <Empty text="No calls offered or booked." />
        ) : (
          <Table head={["Status", "Call time", "Booked", "Canceled"]}>
            {bookings.map((b) => (
              <tr key={b.id} className="border-b last:border-0">
                <td className={CELL}>{b.status}</td>
                <td className={CELL}>{formatDay(b.startTime)}</td>
                <td className={CELL}>{formatDay(b.bookedAt)}</td>
                <td className={CELL}>{formatDay(b.canceledAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </>
  );
}
