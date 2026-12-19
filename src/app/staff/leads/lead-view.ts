/**
 * Turns lead rows into what the page and the CSV show (spec 0022, AC-11). Scores are
 * parsed by the run version's `scoresSchema` only here, for display; a row that does
 * not parse keeps its place with a blank verdict (AC-10).
 */
import {
  leadStatusLabel,
  leadVerdict,
  toolLabel,
} from "@/components/staff/lead-format";
import {
  formatDay,
  formatTime,
  scoreOf,
} from "@/components/staff/staff-format";
import type { LeadRow, LeadScope } from "@/db/queries/leads";
import { env } from "@/lib/env";
import { LEGAL } from "@/legal/config";
import { formatFact, getReader, parseFact } from "@/tools/registry";

export const leadScope = (): LeadScope => ({
  staffEmails: env.STAFF_EMAILS,
  excludedDomains: env.METRICS_EXCLUDE_DOMAINS,
  privacyVersion: LEGAL.privacyVersion,
});

export type LeadView = {
  readonly row: LeadRow;
  readonly businessName: string;
  readonly industry: string;
  readonly tool: string;
  readonly score: string;
  readonly verdict: string;
  readonly reportDay: string;
  readonly callStatus: string;
  readonly callTime: string;
  readonly statusLabel: string;
};

const fact = (key: "business_name" | "industry", value: unknown): string =>
  value === null || value === undefined || parseFact(key, value) === null
    ? ""
    : formatFact(key, value);

const when = (t: string | null): string =>
  t === null ? "" : `${formatDay(t)} ${formatTime(t)}`;

export type ScoredReport = {
  readonly toolId: string;
  readonly toolVersion: string;
  readonly scores: unknown;
};

export type ScoreLine = {
  readonly tool: string;
  /** Null when the tool has no overall score. */
  readonly score: number | null;
  /** Blank when the tool has no verdict. */
  readonly verdict: string;
};

/**
 * A report's tool, score and verdict, for the leads list and the Hub notes alike (spec
 * 0022, AC-11; spec 0023, AC-5). Null when the scores do not parse by the run version's
 * `scoresSchema`.
 */
export const scoreLine = (report: ScoredReport): ScoreLine | null => {
  const reader = getReader(report.toolId, report.toolVersion);
  if (!reader.ok) return null;
  const parsed = reader.value.scoresSchema.safeParse(report.scores);
  if (!parsed.success) return null;
  return {
    tool: toolLabel(report.toolId),
    score: scoreOf(parsed.data),
    verdict: leadVerdict(report.toolId, parsed.data),
  };
};

/** The formatted `business_name` fact, "" when missing or not valid. */
export const businessNameOf = (value: unknown): string =>
  fact("business_name", value);

export const leadView = (row: LeadRow): LeadView => {
  const report = row.report;
  const line = report ? scoreLine(report) : null;
  const score = line?.score ?? null;
  return {
    row,
    businessName: fact("business_name", row.businessName),
    industry: fact("industry", row.industry),
    tool: report ? toolLabel(report.toolId) : "",
    score: score === null ? "" : String(score),
    verdict: line?.verdict ?? "",
    reportDay: report ? formatDay(report.completedAt) : "",
    callStatus:
      row.call === null
        ? ""
        : row.call.kind === "booked"
          ? "Booked"
          : "Opened booking",
    callTime:
      row.call === null
        ? ""
        : row.call.kind === "booked"
          ? when(row.call.startTime)
          : when(row.call.openedAt),
    statusLabel: leadStatusLabel[row.status],
  };
};
