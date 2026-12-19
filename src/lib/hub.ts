/**
 * Send to Hub (spec 0023): the payload, the signature and the one signed call to Hub,
 * BeamX's client portal. Everything but `sendToHub` is pure. `sendToHub` never throws:
 * every failure comes back as a typed error (AC-10) and nothing is retried.
 */
import { createHmac } from "node:crypto";
import { z } from "zod";
import { lagosDate } from "./limits";
import { err, ok, type Result } from "./result";

export const HUB_NAME_MAX = 200;
export const HUB_NOTES_MAX = 4000;
export const HUB_TIMEOUT_MS = 10_000;

/** One completed report, already scored for display (`scoreLine` in the leads view). */
export type HubReportLine = {
  readonly tool: string;
  readonly score: number;
  /** Blank when the tool has no verdict. */
  readonly verdict: string;
  readonly completedAt: string;
};

export type HubPayloadInput = {
  readonly clientId: string;
  readonly email: string;
  readonly name: string | null;
  /** The formatted `business_name` fact, "" when missing. */
  readonly businessName: string;
  readonly reports: readonly HubReportLine[];
  readonly staffEmail: string;
  readonly appUrl: string;
  readonly now: Date;
};

/** The body Hub's `/api/lens/clients` reads. */
export type HubPayload = {
  readonly lensUserId: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly contactEmail: string;
  readonly notes: string;
  readonly sentBy: string;
};

/** A URL without its trailing slashes. */
export const withoutTrailingSlash = (url: string): string =>
  url.replace(/\/+$/, "");

/** The client's page in Hub (AC-9). */
export const hubClientUrl = (hubUrl: string, hubClientId: number): string =>
  `${withoutTrailingSlash(hubUrl)}/team/clients/${hubClientId}`;

/** `2026-12-18 09:00:00+00` (or ISO) as a Date. */
const toDate = (timestamp: string): Date =>
  new Date(timestamp.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));

const reportLine = (r: HubReportLine): string =>
  `${r.tool} ${r.score}/100${r.verdict === "" ? "" : `, ${r.verdict}`} (${lagosDate(toDate(r.completedAt))})`;

/** What Lens sends for one client (AC-4, AC-5). Pure. */
export const hubPayload = (input: HubPayloadInput): HubPayload => {
  const email = input.email.trim().toLowerCase();
  const contactName = input.name?.trim() || null;
  const name = (
    input.businessName.trim() ||
    contactName ||
    input.email.trim()
  ).slice(0, HUB_NAME_MAX);
  const lines =
    input.reports.length === 0
      ? ["No report yet"]
      : input.reports.map(reportLine);
  const notes = [
    `From BeamX Lens, sent by ${input.staffEmail} on ${lagosDate(input.now)}.`,
    ...lines,
    `Lens client page: ${withoutTrailingSlash(input.appUrl)}/staff/clients/${input.clientId}`,
  ]
    .join("\n")
    .slice(0, HUB_NOTES_MAX);
  return {
    lensUserId: input.clientId,
    name,
    contactName,
    contactEmail: email,
    notes,
    sentBy: input.staffEmail,
  };
};

/** The two headers for one body (AC-6): the body must be sent exactly as signed. */
export const signHubRequest = (
  body: string,
  secret: string,
  nowSeconds: number,
): { readonly timestamp: string; readonly signature: string } => {
  const timestamp = String(nowSeconds);
  const hash = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return { timestamp, signature: `v1=${hash}` };
};

export type HubSendErrorCode =
  "hub_unreachable" | "hub_keys" | "hub_not_ready" | "hub_rejected";

export type HubSendError = {
  readonly code: HubSendErrorCode;
  /** Hub's status, or null when it never answered. */
  readonly status: number | null;
};

/** Hub's status as Lens's error (AC-10). */
export const hubErrorForStatus = (status: number): HubSendErrorCode => {
  if (status === 401) return "hub_keys";
  if (status === 503) return "hub_not_ready";
  if (status === 413 || status === 422) return "hub_rejected";
  return "hub_unreachable";
};

const replySchema = z.object({
  clientId: z.int().positive(),
  outcome: z.enum(["created", "linked"]),
});
export type HubReply = z.infer<typeof replySchema>;

export type HubConfig = {
  readonly url: string;
  readonly secret: string;
};

/**
 * POSTs the payload to Hub, signed, with a 10 second timeout (AC-6, AC-10). Only a 200 or
 * 201 whose body fits the reply schema succeeds.
 */
export const sendToHub = async (
  payload: HubPayload,
  config: HubConfig,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<Result<HubReply, HubSendError>> => {
  const body = JSON.stringify(payload);
  const { timestamp, signature } = signHubRequest(
    body,
    config.secret,
    Math.floor(now.getTime() / 1000),
  );
  let res: Response;
  try {
    res = await fetchImpl(
      `${withoutTrailingSlash(config.url)}/api/lens/clients`,
      {
        method: "POST",
        body,
        headers: {
          "content-type": "application/json",
          "x-lens-timestamp": timestamp,
          "x-lens-signature": signature,
        },
        signal: AbortSignal.timeout(HUB_TIMEOUT_MS),
        cache: "no-store",
      },
    );
  } catch {
    return err({ code: "hub_unreachable", status: null });
  }
  if (res.status !== 200 && res.status !== 201)
    return err({ code: hubErrorForStatus(res.status), status: res.status });
  const json: unknown = await res.json().catch(() => null);
  const reply = replySchema.safeParse(json);
  if (!reply.success)
    return err({ code: "hub_unreachable", status: res.status });
  return ok(reply.data);
};

/** The line the dialog shows for each failure (AC-10). */
export const hubErrorMessage: Readonly<Record<HubSendErrorCode, string>> = {
  hub_unreachable: "Hub didn't answer. Nothing was saved. Try again.",
  hub_keys: "Lens and Hub keys or clocks don't match. Ask whoever set up Hub.",
  hub_not_ready: "Hub isn't set up to receive clients yet.",
  hub_rejected:
    "Hub refused this client's details. Check the email and try again later.",
};
