/**
 * Pure helpers for Send to Hub (spec 0023, AC-1, AC-2, AC-9). Safe in client and server
 * code: what a lead's Hub control shows, and the pill labels.
 */
import type { LeadStatus } from "@/db/queries/lead-filters";

export type HubOutcome = "created" | "linked";

export const hubPillLabel: Readonly<Record<HubOutcome, string>> = {
  created: "In Hub",
  linked: "Linked in Hub",
};

/** What a lead shows beside its status. */
export type HubControl =
  | { readonly kind: "hidden" }
  | { readonly kind: "disconnected" }
  | { readonly kind: "ready" }
  | {
      readonly kind: "sent";
      readonly label: string;
      readonly href: string | null;
    };

export type HubControlInput = {
  readonly status: LeadStatus;
  readonly contactOff: boolean;
  readonly link: {
    readonly hubClientId: number;
    readonly outcome: HubOutcome;
  } | null;
  /** Both Hub env vars set. */
  readonly connected: boolean;
  /** Builds the Hub link for a client id, or null without `HUB_URL`. */
  readonly hrefFor: (hubClientId: number) => string | null;
};

/**
 * A sent client always shows its pill, whatever its status now (AC-9). Otherwise only a
 * Won lead with contact on gets the button (AC-1, AC-2), disabled while Hub is not
 * connected.
 */
export const hubControl = (input: HubControlInput): HubControl => {
  if (input.link !== null)
    return {
      kind: "sent",
      label: hubPillLabel[input.link.outcome],
      href: input.hrefFor(input.link.hubClientId),
    };
  if (input.contactOff || input.status !== "won") return { kind: "hidden" };
  return input.connected ? { kind: "ready" } : { kind: "disconnected" };
};

export const HUB_CONFIRM_LABEL = "The client agreed to become a BeamX client";
export const HUB_DISCONNECTED_HINT = "Hub is not connected";
export const HUB_CONTACT_OFF_LINE =
  "This client turned contact off, so Lens won't send them to Hub";
