import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { billingConfig } from "@/billing/config";
import { ErrorCard } from "@/components/feedback/error-card";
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

const CELL = "px-4 py-2";
const NUM = `${CELL} text-right tabular-nums`;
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
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Overview</h1>
          <p className="text-sm text-muted-foreground">
            {dayLabel(bounds.days.at(-1) ?? "")} to today, Lagos time. Staff and
            test accounts are left out.
          </p>
        </div>
        <PeriodSwitch period={period} />
      </div>
      <SpendToday spend={spendToday} cap={limits.spendCapUsd} />
      {overview === null ? (
        <ErrorCard
          kind="ai_error"
          title="The overview did not load"
          message="We could not read the numbers just now. Nothing was changed."
          action={{
            label: "Try again",
            href: `/staff/overview?period=${period}`,
          }}
        />
      ) : (
        <OverviewBody overview={overview} period={period} />
      )}
    </>
  );
}

function PeriodSwitch({ period }: { readonly period: OverviewPeriod }) {
  return (
    <nav aria-label="Period" className="flex gap-1 rounded-lg border p-1">
      {(["7", "30"] as const).map((p) => (
        <Link
          key={p}
          href={`/staff/overview?period=${p}`}
          aria-current={p === period ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium ${
            p === period
              ? "bg-secondary text-secondary-foreground"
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
  return (
    <section className="flex flex-col gap-1 rounded-xl border p-4">
      <h2 className="text-sm text-muted-foreground">AI spend today</h2>
      {spend === null ? (
        <p className="text-lg font-medium">Unavailable</p>
      ) : (
        <p className="text-lg font-medium tabular-nums">
          {dollars(spend)}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            of {dollars(cap)} cap ({formatRate(share)})
          </span>
          {spend >= cap ? (
            <span className="ml-2 text-sm font-medium text-destructive">
              Cap reached
            </span>
          ) : null}
        </p>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  previous,
}: {
  readonly label: string;
  readonly value: string;
  /** Null to leave the comparison out (guest figures on the 30 day view). */
  readonly previous: string | null;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      {previous === null ? null : (
        <dd className="text-sm text-muted-foreground tabular-nums">
          {previous}
        </dd>
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function OverviewBody({
  overview: o,
  period,
}: {
  readonly overview: Overview;
  readonly period: OverviewPeriod;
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

  return (
    <>
      <Section title="Growth">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="New accounts"
            value={whole(o.newAccounts.cur)}
            previous={prev(o.newAccounts, whole)}
          />
          <Stat
            label="Guests started"
            value={whole(guestsStarted.cur)}
            previous={guestPrev ? prev(guestsStarted, whole) : null}
          />
          <Stat
            label="Guest to account rate"
            value={formatRate(rate(o.guestLinks.cur, guestsStarted.cur))}
            previous={
              guestPrev
                ? vs(formatRate(rate(o.guestLinks.prev, guestsStarted.prev)))
                : null
            }
          />
        </dl>
      </Section>

      <Section title="Money">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat
            label="Cash in"
            value={formatNaira(o.cashKobo.cur)}
            previous={prev(o.cashKobo, formatNaira)}
          />
          <Stat
            label="Credits sold"
            value={whole(o.creditsSold.cur)}
            previous={prev(o.creditsSold, whole)}
          />
          <Stat
            label="Credits used"
            value={whole(o.creditsUsed.cur)}
            previous={prev(o.creditsUsed, whole)}
          />
          <Stat
            label="AI cost"
            value={naira(aiNaira(o.aiUsd.cur, cfg))}
            previous={vs(naira(aiNaira(o.aiUsd.prev, cfg)))}
          />
          <Stat
            label="Margin"
            value={naira(marginPair.cur)}
            previous={prev(marginPair, naira)}
          />
        </dl>
        <p className="text-sm text-muted-foreground">
          Credits are valued at ₦{billingConfig.ngnPerCredit} and AI dollars at
          ₦{money.toLocaleString("en")}. Margin is credits used minus AI cost.
        </p>
      </Section>

      <Section title="Tools">
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th className={`${CELL} font-medium`}>Tool</th>
                <th className={`${NUM} font-medium`}>Started</th>
                <th className={`${NUM} font-medium`}>Completed</th>
                <th className={`${NUM} font-medium`}>Completion rate</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((t) => {
                const c = o.tools.find((x) => x.toolId === t.id);
                const started = c?.started.cur ?? 0;
                const lines = topStops(o.stops.cur, t.id, promptOf);
                const before = topStops(o.stops.prev, t.id, promptOf, 100);
                return (
                  <Fragment key={t.id}>
                    <tr className={lines.length > 0 ? "" : "border-b"}>
                      <th
                        scope="row"
                        className={`${CELL} text-left font-medium`}
                      >
                        {t.name}
                      </th>
                      <td className={NUM}>{whole(started)}</td>
                      <td className={NUM}>{whole(c?.completed.cur ?? 0)}</td>
                      <td className={NUM}>
                        {formatRate(
                          rate(c?.completedOfStarted.cur ?? 0, started),
                        )}
                      </td>
                    </tr>
                    {lines.length > 0 ? (
                      <tr className="border-b">
                        <td colSpan={4} className={`${CELL} pt-0`}>
                          <ul
                            aria-label={`Where ${t.name} runs stop`}
                            className="flex flex-col gap-1 text-muted-foreground"
                          >
                            {lines.map((l) => (
                              <li key={l.label}>
                                {l.label}:{" "}
                                <span className="tabular-nums">{l.runs}</span>
                                {period === "7"
                                  ? ` (${before.find((b) => b.label === l.label)?.runs ?? 0} before)`
                                  : ""}
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Money by tool">
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th className={`${CELL} font-medium`}>Tool</th>
                <th className={`${NUM} font-medium`}>Credits charged</th>
                <th className={`${NUM} font-medium`}>Value</th>
                <th className={`${NUM} font-medium`}>AI cost</th>
                <th className={`${NUM} font-medium`}>Margin</th>
              </tr>
            </thead>
            <tbody>
              {moneyRows.map((r) => (
                <tr key={r.label} className="border-b last:border-0">
                  <th scope="row" className={`${CELL} text-left font-medium`}>
                    {r.label}
                  </th>
                  <td className={NUM}>{whole(r.creditsUsed)}</td>
                  <td className={NUM}>
                    {naira(r.creditsUsed * cfg.ngnPerCredit)}
                  </td>
                  <td className={NUM}>{naira(aiNaira(r.aiUsd, cfg))}</td>
                  <td className={NUM}>
                    {naira(margin(r.creditsUsed, r.aiUsd, cfg))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="By day">
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th className={`${CELL} font-medium`}>Day</th>
                <th className={`${NUM} font-medium`}>Cash in</th>
                <th className={`${NUM} font-medium`}>Credits used</th>
                <th className={`${NUM} font-medium`}>AI cost</th>
                <th className={`${NUM} font-medium`}>Margin</th>
              </tr>
            </thead>
            <tbody>
              {o.days.map((d) => (
                <tr key={d.day} className="border-b last:border-0">
                  <th
                    scope="row"
                    className={`${CELL} text-left font-medium whitespace-nowrap`}
                  >
                    {dayLabel(d.day)}
                  </th>
                  <td className={NUM}>{formatNaira(d.cashKobo)}</td>
                  <td className={NUM}>
                    {naira(d.creditsUsed * cfg.ngnPerCredit)}
                  </td>
                  <td className={NUM}>{naira(aiNaira(d.aiUsd, cfg))}</td>
                  <td className={NUM}>
                    {naira(margin(d.creditsUsed, d.aiUsd, cfg))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
