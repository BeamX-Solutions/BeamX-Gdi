/**
 * Pure math for the staff overview (spec 0022, AC-3 to AC-7). No I/O, so it is unit
 * tested on fixtures.
 */

export const overviewPeriods = ["7", "30"] as const;
export type OverviewPeriod = (typeof overviewPeriods)[number];

/** `?period=7|30`; anything else is 30 (AC-3). */
export const parsePeriod = (raw: unknown): OverviewPeriod => {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "7" ? "7" : "30";
};

/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS_OFFSET = "+01:00";

const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const midnight = (day: string): string => `${day}T00:00:00${LAGOS_OFFSET}`;

export type PeriodBounds = {
  /** Lagos midnight of the first day of the period. */
  readonly from: string;
  /** Lagos midnight of tomorrow (exclusive). */
  readonly to: string;
  /** The previous period of the same length: `[prevFrom, from)`. */
  readonly prevFrom: string;
  /** The period's Lagos days, newest first. */
  readonly days: readonly string[];
};

/**
 * `days` Lagos calendar days ending today, today counted so far (AC-3). `today` is the
 * Lagos date `YYYY-MM-DD` (`lagosDate(now)`).
 */
export const periodBounds = (today: string, days: number): PeriodBounds => {
  const first = addDays(today, -(days - 1));
  return {
    from: midnight(first),
    to: midnight(addDays(today, 1)),
    prevFrom: midnight(addDays(first, -days)),
    days: Array.from({ length: days }, (_, i) => addDays(today, -i)),
  };
};

/** `part / whole` as a whole percentage capped at 100, or null when `whole` is 0 (AC-9). */
export const rate = (part: number, whole: number): number | null =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : null;

/** A rate in words: `42%`, or `None` (AC-9). */
export const formatRate = (r: number | null): string =>
  r === null ? "None" : `${r}%`;

export type MoneyConfig = {
  readonly ngnPerCredit: number;
  readonly usdToNgn: number;
};

/** AI dollars in naira, kept to whole naira. */
export const aiNaira = (usd: number, cfg: MoneyConfig): number =>
  Math.round(usd * cfg.usdToNgn);

/** Credits used in naira minus AI cost in naira (AC-6). */
export const margin = (
  creditsUsed: number,
  aiUsd: number,
  cfg: MoneyConfig,
): number => creditsUsed * cfg.ngnPerCredit - aiNaira(aiUsd, cfg);

/** One unfinished run group from SQL: the tool, its version and the stopping question. */
export type StopCount = {
  readonly toolId: string;
  readonly toolVersion: string;
  /** Null when the client never answered a question. */
  readonly questionId: string | null;
  readonly runs: number;
};

export type StopLine = { readonly label: string; readonly runs: number };

export const BEFORE_FIRST = "Stopped before the first question";

/**
 * The five questions where unfinished runs of `toolId` stop most often (AC-5). Groups of
 * different versions with the same label are added together; a question no longer in
 * the registry shows its raw id. Ties keep the label order, so the output is stable.
 */
export const topStops = (
  counts: readonly StopCount[],
  toolId: string,
  promptOf: (
    toolId: string,
    version: string,
    questionId: string,
  ) => string | null,
  limit = 5,
): readonly StopLine[] => {
  const totals = new Map<string, number>();
  for (const c of counts) {
    if (c.toolId !== toolId) continue;
    const label =
      c.questionId === null
        ? BEFORE_FIRST
        : `Stopped after: ${promptOf(c.toolId, c.toolVersion, c.questionId) ?? c.questionId}`;
    totals.set(label, (totals.get(label) ?? 0) + c.runs);
  }
  return [...totals]
    .map(([label, runs]) => ({ label, runs }))
    .sort((a, b) => b.runs - a.runs || a.label.localeCompare(b.label))
    .slice(0, limit);
};
