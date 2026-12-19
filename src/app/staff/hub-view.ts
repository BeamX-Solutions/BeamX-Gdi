/**
 * Server only. Send to Hub (spec 0023): what the button shows and what is sent, built
 * from one `hubContext` read. The dialog preview and the real send both come from
 * `payloadFor`, so they can never differ (AC-3).
 */
import type { HubContext, HubOutcome } from "@/db/queries/hub";
import {
  HUB_CONTACT_OFF_LINE,
  hubPillLabel,
} from "@/components/staff/hub-format";
import { env } from "@/lib/env";
import {
  hubClientUrl,
  hubPayload,
  type HubConfig,
  type HubPayload,
  type HubReportLine,
} from "@/lib/hub";
import { businessNameOf, scoreLine } from "./leads/lead-view";

/** Both vars set, or null (AC-1: the button then shows disabled). */
export const hubConfig = (): HubConfig | null =>
  env.HUB_URL && env.HUB_LENS_SECRET
    ? { url: env.HUB_URL, secret: env.HUB_LENS_SECRET }
    : null;

/** Reports that parse and have an overall score (AC-5); the rest are skipped. */
const reportLines = (ctx: HubContext): HubReportLine[] =>
  ctx.reports.flatMap((r) => {
    const line = scoreLine(r);
    return line === null || line.score === null
      ? []
      : [
          {
            tool: line.tool,
            score: line.score,
            verdict: line.verdict,
            completedAt: r.completedAt,
          },
        ];
  });

export const payloadFor = (
  ctx: HubContext,
  staffEmail: string,
  now: Date = new Date(),
): HubPayload =>
  hubPayload({
    clientId: ctx.userId,
    email: ctx.email,
    name: ctx.name,
    businessName: businessNameOf(ctx.businessName),
    reports: reportLines(ctx),
    staffEmail,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    now,
  });

export type HubRefusal =
  | "not_found"
  | "contact_opted_out"
  | "already_sent"
  | "not_won"
  | "hub_not_configured";

/** Why this client can't be sent now, or null (AC-1, AC-2). Checked in this order. */
export const hubRefusal = (
  ctx: HubContext | null,
  configured: boolean,
): HubRefusal | null => {
  if (ctx === null) return "not_found";
  if (ctx.contactOff) return "contact_opted_out";
  if (ctx.link !== null) return "already_sent";
  if (ctx.status !== "won") return "not_won";
  if (!configured) return "hub_not_configured";
  return null;
};

export const hubRefusalMessage: Readonly<Record<HubRefusal, string>> = {
  not_found: "This client no longer exists.",
  contact_opted_out: `${HUB_CONTACT_OFF_LINE}.`,
  already_sent: "This client is already in Hub.",
  not_won: "Only a Won lead can be sent to Hub.",
  hub_not_configured: "Hub is not connected.",
};

/** The Hub link for a client id, or null without `HUB_URL`. */
export const hubHref = (hubClientId: number): string | null =>
  env.HUB_URL ? hubClientUrl(env.HUB_URL, hubClientId) : null;

/** The pill a sent client shows (AC-9). */
export type HubPill = { readonly label: string; readonly href: string | null };

export const hubPill = (link: {
  readonly hubClientId: number;
  readonly outcome: HubOutcome;
}): HubPill => ({
  label: hubPillLabel[link.outcome],
  href: hubHref(link.hubClientId),
});
