/**
 * The leads list filters (spec 0022, AC-12), pure so the page, the export route and the
 * client can share them without loading the database client.
 */
import { z } from "zod";

export const leadTabs = ["asked", "prospects"] as const;
export type LeadTab = (typeof leadTabs)[number];
export const leadTools = ["any", "stellar", "beacon"] as const;
export type LeadTool = (typeof leadTools)[number];
export const leadStatuses = [
  "new",
  "contacted",
  "call_booked",
  "won",
  "not_interested",
] as const;
export type LeadStatus = (typeof leadStatuses)[number];
export const leadPeriods = ["7", "30", "90", "all"] as const;
export type LeadPeriod = (typeof leadPeriods)[number];

export type LeadFilters = {
  readonly tab: LeadTab;
  readonly tool: LeadTool;
  readonly status: LeadStatus | "any";
  readonly period: LeadPeriod;
};

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);

const filtersSchema = z.object({
  tab: z.preprocess(one, z.enum(leadTabs)).catch("asked"),
  tool: z.preprocess(one, z.enum(leadTools)).catch("any"),
  status: z.preprocess(one, z.enum(["any", ...leadStatuses])).catch("any"),
  period: z.preprocess(one, z.enum(leadPeriods)).catch("all"),
});

/** Filters from the URL; anything unknown falls back to its default. Pure. */
export const parseLeadFilters = (
  params: Readonly<Record<string, string | string[] | undefined>>,
): LeadFilters => filtersSchema.parse(params);

/** The URL query for filters, leaving defaults out so links stay short. Pure. */
export const leadFiltersQuery = (
  f: LeadFilters,
  extra: Readonly<Record<string, string>> = {},
): string => {
  const q = new URLSearchParams();
  if (f.tab !== "asked") q.set("tab", f.tab);
  if (f.tool !== "any") q.set("tool", f.tool);
  if (f.status !== "any") q.set("status", f.status);
  if (f.period !== "all") q.set("period", f.period);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  return s === "" ? "" : `?${s}`;
};
