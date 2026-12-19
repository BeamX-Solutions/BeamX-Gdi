import Link from "next/link";
import type { ReactNode } from "react";
import { billingConfig } from "@/billing/config";
import { ErrorCard } from "@/components/feedback/error-card";
import {
  PageHeader,
  Panel,
  Pill,
  StatCard,
  StatGrid,
  table,
} from "@/components/page/page-parts";
import { DayChart } from "@/components/staff/day-chart";
import { formatDay, formatNaira } from "@/components/staff/staff-format";
import {
  aiNaira,
  formatRate,
  margin,
  parsePeriod,
  periodBounds,
  rate,
  topStops,
  type OverviewPeriod,
} from "@/db/queries/overview-math";
import { readOverview, type Overview, type Pair } from "@/db/queries/overview";
import { env } from "@/lib/env";
import { lagosDate, limitKeys, limits, limitStore } from "@/lib/limits";
import { logEvent } from "@/lib/log";
import { getReader, tools } from "@/tools/registry";
import { currentStaff } from "../guard";

// Live numbers on every visit (AC-3), so the page blocks by design, like the layout.
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const money = billingConfig.chat.usdToNgn;
const cfg = {
  ngnPerCredit: billingConfig.ngnPerCredit,
  usdToNgn: money,
};

const naira = (amount: number): string =>
  amount < 0
    ? `-${formatNaira(Math.round(-amount) * 100)}`
    : formatNaira(Math.round(amount) * 100);
/** A Lagos day `YYYY-MM-DD` as `12 Dec 2026` (noon UTC is the same Lagos day). */
const dayLabel = (day: string): string => formatDay(`${day}T12:00:00Z`);
const whole = (n: number): string => Math.round(n).toLocaleString("en");
const dollars = (usd: number): string => `$${usd.toFixed(2)}`;

const promptOf = (
  toolId: string,
  version: string,
  questionId: string,
): string | null => {
  const reader = getReader(toolId, version);
  return reader.ok
    ? (reader.value.questions.find((q) => q.id === questionId)?.prompt ?? null)
    : null;
};

/**
 * The business overview (spec 0022, AC-3 to AC-9): growth, tools, money and AI spend for
 * the last 7 or 30 Lagos days, each against the period before. Live on every visit; no
 * audit row, since it names no client.
 */
export default async function StaffOverviewPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  await currentStaff();
  const period = parsePeriod((await searchParams).period);
  const now = new Date();
  const bounds = periodBounds(lagosDate(now), Number(period));
  const scope = {
    staffEmails: env.STAFF_EMAILS,
    excludedDomains: env.METRICS_EXCLUDE_DOMAINS,
  };
  const [overview, spendToday] = await Promise.all([
    readOverview(bounds, scope).catch((e: unknown) => {
      logEvent("staff_overview_failed", {
        error: e instanceof Error ? e.name : "unknown",
      });
      return null;
    }),
    // AC-8: the spend cap's own key; null when Redis fails.
    limitStore.tryRead("spend", limitKeys.spend(lagosDate(now))),
  ]);

  return (
    <>
      <PageHeader
        title="Overview"
        description={`${dayLabel(bounds.days.at(-1) ?? "")} to today, Lagos time. Staff and test accounts are left out.`}
        actions={<PeriodSwitch period={period} />}
      />
      {overview === null ? (
        <>
          <SpendToday spend={spendToday} cap={limits.spendCapUsd} />
          <ErrorCard
            kind="ai_error"
            title="The overview did not load"
            message="We could not read the numbers just now. Nothing was changed."
            action={{
              label: "Try again",
              href: `/staff/overview?period=${period}`,
            }}
          />
        </>
      ) : (
        <OverviewBody
          overview={overview}
          period={period}
          spend={<SpendToday spend={spendToday} cap={limits.spendCapUsd} />}
        />
      )}
    </>
  );
}

function PeriodSwitch({ period }: { readonly period: OverviewPeriod }) {
  return (
    <nav
      aria-label="Period"
      className="flex gap-1 rounded-lg border bg-card p-1 shadow-xs"
    >
      {(["7", "30"] as const).map((p) => (
        <Link
          key={p}
          href={`/staff/overview?period=${p}`}
          aria-current={p === period ? "page" : undefined}
          className={`inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium transition-colors ${
            p === period
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Last {p} days
        </Link>
      ))}
    </nav>
  );
}

function SpendToday({
  spend,
  cap,
}: {
  readonly spend: number | null;
  readonly cap: number;
}) {
  const share = spend === null ? null : rate(spend, cap);
  const reached = spend !== null && spend >= cap;
  return (
    <Panel
      title="AI spend today"
      action={
        spend === null ? null : reached ? (
          <Pill tone="risk">Cap reached</Pill>
        ) : (
          <Pill tone="good">Under the cap</Pill>
        )
      }
    >
      {spend === null ? (
        <p className="text-lg font-medium">Unavailable</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-2xl font-semibold tabular-nums">
            {dollars(spend)}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              of {dollars(cap)} cap ({formatRate(share)})
            </span>
          </p>
          <div
            aria-hidden
            className="h-2 overflow-hidden rounded-full bg-secondary"
          >
            <div
              className={`h-full rounded-full ${reached ? "bg-destructive" : "bg-primary"}`}
              style={{ width: `${share ?? 0}%` }}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}

/** A figure with its comparison, as a row in a panel list. */
function Figure({
  label,
  value,
  previous,
}: {
  readonly label: string;
  readonly value: string;
  readonly previous: string | null;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {previous === null ? null : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {previous}
          </span>
        )}
      </dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function OverviewBody({
  overview: o,
  period,
  spend,
}: {
  readonly overview: Overview;
  readonly period: OverviewPeriod;
  readonly spend: ReactNode;
}) {
  const vs = (text: string) => `${text} in the previous ${period} days`;
  const prev = (p: Pair, show: (n: number) => string) => vs(show(p.prev));
  // Guests are purged after 30 days, so older windows undercount them (AC-3).
  const guestPrev = period === "7";
  const guestsStarted: Pair = {
    cur: o.guestsKept.cur + o.guestLinks.cur,
    prev: o.guestsKept.prev + o.guestLinks.prev,
  };
  const marginPair: Pair = {
    cur: margin(o.creditsUsed.cur, o.aiUsd.cur, cfg),
    prev: margin(o.creditsUsed.prev, o.aiUsd.prev, cfg),
  };

  // Registered tools get a row; anything else (retired tool ids) joins Chat and other.
  const registered = new Set(tools.map((t) => t.id));
  const other = [...o.perTool].reduce(
    (sum, [key, v]) =>
      registered.has(key)
        ? sum
        : {
            creditsUsed: sum.creditsUsed + v.creditsUsed,
            aiUsd: sum.aiUsd + v.aiUsd,
          },
    { creditsUsed: 0, aiUsd: 0 },
  );
  const moneyRows = [
    ...tools.map((t) => ({
      label: t.name,
      ...(o.perTool.get(t.id) ?? { creditsUsed: 0, aiUsd: 0 }),
    })),
    { label: "Chat and other", ...other },
  ];
  const chartDays = [...o.days].reverse().map((d) => ({
    day: d.day,
    label: dayLabel(d.day),
    value: d.creditsUsed * cfg.ngnPerCredit,
  }));

  return (
    <>
      <StatGrid className="md:grid-cols-4">
        <StatCard
          label="New accounts"
          value={whole(o.newAccounts.cur)}
          note={prev(o.newAccounts, whole)}
        />
        <StatCard
          label="Guest to account rate"
          value={formatRate(rate(o.guestLinks.cur, guestsStarted.cur))}
          note={
            guestPrev
              ? vs(formatRate(rate(o.guestLinks.prev, guestsStarted.prev)))
              : null
          }
        />
        <StatCard
          label="Cash in"
          value={formatNaira(o.cashKobo.cur)}
          note={prev(o.cashKobo, formatNaira)}
        />
        <StatCard
          label="Margin"
          tone={marginPair.cur < 0 ? "risk" : "primary"}
          value={naira(marginPair.cur)}
          note={prev(marginPair, naira)}
        />
      </StatGrid>

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <Panel
          title="Credits used by day"
          className="lg:col-span-2"
          flush
          action={
            <span className="text-xs text-muted-foreground">
              Value in naira
            </span>
          }
        >
          <div className="px-4 pt-4">
            <DayChart days={chartDays} format={naira} />
          </div>
          <div
            className={`${table.wrap} mt-2 max-h-80 overflow-y-auto border-t`}
          >
            <table className={table.table}>
              <caption className="sr-only">Money by day</caption>
              <thead className={`${table.head} sticky top-0 bg-card`}>
                <tr className={table.headRow}>
                  <th className={table.th}>Day</th>
                  <th className={table.thNum}>Cash in</th>
                  <th className={table.thNum}>Credits used</th>
                  <th className={table.thNum}>AI cost</th>
                  <th className={table.thNum}>Margin</th>
                </tr>
              </thead>
              <tbody>
                {o.days.map((d) => (
                  <tr key={d.day} className={table.row}>
                    <th
                      scope="row"
                      className={`${table.cell} text-left font-medium whitespace-nowrap`}
                    >
                      {dayLabel(d.day)}
                    </th>
                    <td className={table.num}>{formatNaira(d.cashKobo)}</td>
                    <td className={table.num}>
                      {naira(d.creditsUsed * cfg.ngnPerCredit)}
                    </td>
                    <td className={table.num}>
                      {naira(aiNaira(d.aiUsd, cfg))}
                    </td>
                    <td className={table.num}>
                      {naira(margin(d.creditsUsed, d.aiUsd, cfg))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="flex flex-col gap-6">
          {spend}
          <Panel title="This period" flush>
            <dl className="divide-y">
              <Figure
                label="Guests started"
                value={whole(guestsStarted.cur)}
                previous={guestPrev ? prev(guestsStarted, whole) : null}
              />
              <Figure
                label="Credits sold"
                value={whole(o.creditsSold.cur)}
                previous={prev(o.creditsSold, whole)}
              />
              <Figure
                label="Credits used"
                value={whole(o.creditsUsed.cur)}
                previous={prev(o.creditsUsed, whole)}
              />
              <Figure
                label="AI cost"
                value={naira(aiNaira(o.aiUsd.cur, cfg))}
                previous={vs(naira(aiNaira(o.aiUsd.prev, cfg)))}
              />
            </dl>
            <p className="border-t px-4 py-3 text-xs text-muted-foreground">
              Credits are valued at ₦{billingConfig.ngnPerCredit} and AI dollars
              at ₦{money.toLocaleString("en")}. Margin is credits used minus AI
              cost.
            </p>
          </Panel>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Panel title="Tools" flush>
          <ul className="divide-y">
            {tools.map((t) => {
              const c = o.tools.find((x) => x.toolId === t.id);
              const started = c?.started.cur ?? 0;
              const share = rate(c?.completedOfStarted.cur ?? 0, started);
              const lines = topStops(o.stops.cur, t.id, promptOf);
              const before = topStops(o.stops.prev, t.id, promptOf, 100);
              return (
                <li key={t.id} className="flex flex-col gap-3 px-4 py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-0.5">
                      <h3 className="font-semibold">{t.name}</h3>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {whole(started)} started ·{" "}
                        {whole(c?.completed.cur ?? 0)} completed
                      </p>
                    </div>
                    <Pill
                      tone={
                        share === null
                          ? "neutral"
                          : share >= 70
                            ? "good"
                            : share >= 40
                              ? "caution"
                              : "risk"
                      }
                    >
                      {formatRate(share)} complete
                    </Pill>
                  </div>
                  <div
                    aria-hidden
                    className="h-1.5 overflow-hidden rounded-full bg-secondary"
                  >
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${share ?? 0}%` }}
                    />
                  </div>
                  {lines.length > 0 ? (
                    <ul
                      aria-label={`Where ${t.name} runs stop`}
                      className="flex flex-col gap-1 text-sm text-muted-foreground"
                    >
                      {lines.map((l) => (
                        <li
                          key={l.label}
                          className="flex justify-between gap-4"
                        >
                          <span className="min-w-0 wrap-anywhere">
                            {l.label}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {l.runs}
                            {period === "7"
                              ? ` (${before.find((b) => b.label === l.label)?.runs ?? 0} before)`
                              : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Money by tool" flush>
          <div className={table.wrap}>
            <table className={table.table}>
              <thead className={table.head}>
                <tr className={table.headRow}>
                  <th className={table.th}>Tool</th>
                  <th className={table.thNum}>Credits</th>
                  <th className={table.thNum}>Value</th>
                  <th className={table.thNum}>AI cost</th>
                  <th className={table.thNum}>Margin</th>
                </tr>
              </thead>
              <tbody>
                {moneyRows.map((r) => (
                  <tr key={r.label} className={table.row}>
                    <th
                      scope="row"
                      className={`${table.cell} text-left font-medium whitespace-nowrap`}
                    >
                      {r.label}
                    </th>
                    <td className={table.num}>{whole(r.creditsUsed)}</td>
                    <td className={table.num}>
                      {naira(r.creditsUsed * cfg.ngnPerCredit)}
                    </td>
                    <td className={table.num}>
                      {naira(aiNaira(r.aiUsd, cfg))}
                    </td>
                    <td className={table.num}>
                      {naira(margin(r.creditsUsed, r.aiUsd, cfg))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
