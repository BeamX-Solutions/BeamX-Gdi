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

export const leadView = (row: LeadRow): LeadView => {
  const report = row.report;
  const reader = report ? getReader(report.toolId, report.toolVersion) : null;
  const parsed =
    report && reader?.ok
      ? reader.value.scoresSchema.safeParse(report.scores)
      : null;
  const scores = parsed?.success ? parsed.data : null;
  const score = scores === null ? null : scoreOf(scores);
  return {
    row,
    businessName: fact("business_name", row.businessName),
    industry: fact("industry", row.industry),
    tool: report ? toolLabel(report.toolId) : "",
    score: score === null ? "" : String(score),
    verdict:
      report && scores !== null ? leadVerdict(report.toolId, scores) : "",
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
