/**
 * Pure helpers for the staff leads list (spec 0022, AC-11, AC-14, AC-15). Safe in client
 * and server code.
 */
import { z } from "zod";
import type { LeadStatus } from "@/db/queries/lead-filters";

export const NOTE_MAX = 500;

export const leadStatusLabel: Readonly<Record<LeadStatus, string>> = {
  new: "New",
  contacted: "Contacted",
  call_booked: "Call booked",
  won: "Won",
  not_interested: "Not interested",
};

export const toolLabel = (toolId: string): string =>
  toolId === "stellar" ? "Stellar" : toolId === "beacon" ? "Beacon" : toolId;

const levelLabel = { green: "Green", yellow: "Yellow", red: "Red" } as const;

const stellarSchema = z.object({ level: z.enum(["green", "yellow", "red"]) });
const beaconSchema = z.object({
  categories: z.record(
    z.string(),
    z.object({ name: z.string(), percentage: z.number() }),
  ),
});

/**
 * The verdict a lead row shows (AC-11): Stellar's level, or Beacon's weakest category
 * with its percentage. `scores` must already be parsed by the run's `scoresSchema`,
 * which rebuilds `categories` in the fixed category order, so the first lowest wins a
 * tie. Blank when the scores do not fit.
 */
export const leadVerdict = (toolId: string, scores: unknown): string => {
  if (toolId === "stellar") {
    const s = stellarSchema.safeParse(scores);
    return s.success ? levelLabel[s.data.level] : "";
  }
  if (toolId === "beacon") {
    const b = beaconSchema.safeParse(scores);
    if (!b.success) return "";
    const weakest = Object.values(b.data.categories).reduce<{
      readonly name: string;
      readonly percentage: number;
    } | null>(
      (low, c) => (low === null || c.percentage < low.percentage ? c : low),
      null,
    );
    return weakest ? `${weakest.name} ${Math.round(weakest.percentage)}%` : "";
  }
  return "";
};

/** The status editor's input (AC-14): the note trimmed, empty as null. */
export const leadInputSchema = z
  .object({
    clientId: z.uuid(),
    status: z.enum([
      "new",
      "contacted",
      "call_booked",
      "won",
      "not_interested",
    ]),
    note: z
      .string()
      .trim()
      .max(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters`)
      .transform((n) => (n === "" ? null : n)),
  })
  .refine((v) => v.status !== "new" || v.note === null, {
    message: "Pick a status to save a note",
    path: ["status"],
  });

export type LeadInput = z.infer<typeof leadInputSchema>;

/** One CSV cell (AC-15): formula starts get a leading `'`, always quoted. */
export const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Rows to CSV text with CRLF line ends, as spreadsheets expect. */
export const toCsv = (rows: readonly (readonly string[])[]): string =>
  rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export const LEAD_CSV_HEADER = [
  "email",
  "name",
  "business name",
  "industry",
  "tool",
  "score",
  "verdict",
  "report date",
  "call status",
  "call time",
  "lead status",
  "note",
] as const;

/** `BeamX-leads-2026-12-18.csv` for a Lagos date. */
export const leadCsvName = (lagosDay: string): string =>
  `BeamX-leads-${lagosDay}.csv`;

/** The pill color for a lead status: open work in blue, outcomes in green or grey. */
export const leadStatusTone = (
  status: LeadStatus,
): "neutral" | "blue" | "good" | "caution" => {
  switch (status) {
    case "new":
      return "blue";
    case "contacted":
      return "caution";
    case "call_booked":
    case "won":
      return "good";
    case "not_interested":
      return "neutral";
    default: {
      const never: never = status;
      return never;
    }
  }
};

/**
 * The pill color for a verdict from `leadVerdict`: Stellar's level by name, a Beacon
 * area by its percentage (under 50% is weak). Grey when there is nothing to read.
 */
export const leadVerdictTone = (
  verdict: string,
): "neutral" | "good" | "caution" | "risk" => {
  if (verdict === "Red") return "risk";
  if (verdict === "Yellow") return "caution";
  if (verdict === "Green") return "good";
  const pct = /(\d+)%$/.exec(verdict);
  if (pct?.[1] === undefined) return "neutral";
  const n = Number(pct[1]);
  return n < 30 ? "risk" : n < 50 ? "caution" : "good";
};
