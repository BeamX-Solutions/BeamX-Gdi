"use server";

/**
 * The staff credit correction (spec 0021, AC-5, AC-6, AC-11). An action is a public POST,
 * so it checks the staff guard again; the ledger entry and its audit row commit together
 * in `credits.staffAdjust`, keyed by the uuid the form made when it opened.
 */
import { headers } from "next/headers";
import { staffMember } from "@/auth/staff";
import { billingConfig } from "@/billing/config";
import { leadInputSchema } from "@/components/staff/lead-format";
import { adjustInputSchema } from "@/components/staff/staff-format";
import * as credits from "@/db/queries/credits";
import * as hub from "@/db/queries/hub";
import * as leads from "@/db/queries/leads";
import { hubErrorMessage, sendToHub } from "@/lib/hub";
import { logEvent } from "@/lib/log";
import { z } from "zod";
import {
  hubConfig,
  hubPill,
  hubRefusal,
  hubRefusalMessage,
  payloadFor,
  type HubPill,
  type HubRefusal,
} from "./hub-view";

export type AdjustResult =
  | {
      readonly ok: true;
      readonly balance: number;
      readonly held: number;
      readonly replayed: boolean;
    }
  | { readonly ok: false; readonly message: string };

export async function adjustCreditsAction(
  input: unknown,
): Promise<AdjustResult> {
  const staff = await staffMember(await headers());
  // The same answer as a missing page: the action's existence is not revealed.
  if (staff === null) return { ok: false, message: "Not found" };
  const parsed = adjustInputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form",
    };
  const { clientId, amount, reason, key } = parsed.data;
  // As the script does: a client with no account gets one, with the starter grant.
  await credits.ensureAccount(clientId, billingConfig.grants.starter);
  const result = await credits.staffAdjust({
    clientId,
    amount,
    reason,
    staffUserId: staff.id,
    key,
  });
  if (!result.ok) {
    switch (result.error.code) {
      case "user_not_found":
        return { ok: false, message: "This client no longer exists." };
      case "would_go_below_held":
        return {
          ok: false,
          message: `Not saved: ${result.error.held} credits are on hold, and the balance is ${result.error.balance}. Remove at most ${result.error.balance - result.error.held}.`,
        };
      default: {
        const unreachable: never = result.error;
        return unreachable;
      }
    }
  }
  logEvent("staff_credit_adjust", {
    staffUserId: staff.id,
    clientId,
    amount,
    replayed: result.value.replayed,
  });
  return {
    ok: true,
    balance: result.value.summary.balance,
    held: result.value.summary.held,
    replayed: result.value.replayed,
  };
}

export type LeadSaveResult =
  | { readonly ok: true; readonly changed: boolean }
  | { readonly ok: false; readonly message: string };

/**
 * A lead's status and note (spec 0022, AC-14). Checks the staff guard again; the row and
 * its audit entry are one statement in `leads.setLeadStatus`, which writes nothing when
 * nothing changed.
 */
export async function setLeadStatusAction(
  input: unknown,
): Promise<LeadSaveResult> {
  const staff = await staffMember(await headers());
  if (staff === null) return { ok: false, message: "Not found" };
  const parsed = leadInputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the form",
    };
  const result = await leads.setLeadStatus(staff.id, parsed.data);
  if (!result.ok) {
    switch (result.error.code) {
      case "note_needs_status":
        return { ok: false, message: "Pick a status to save a note" };
      default: {
        const unreachable: never = result.error.code;
        return unreachable;
      }
    }
  }
  return { ok: true, changed: result.value.changed };
}

const hubInputSchema = z.object({
  clientId: z.uuid(),
  confirmed: z.unknown().optional(),
});

export type HubPreview = {
  readonly name: string;
  readonly contactName: string | null;
  readonly contactEmail: string;
  readonly notes: string;
};

export type HubPreviewResult =
  | { readonly ok: true; readonly preview: HubPreview }
  | { readonly ok: false; readonly message: string };

/**
 * What Send to Hub would send for this client, for the dialog (spec 0023, AC-3). Built by
 * the same `payloadFor` the send uses. Reads only; refused like the send.
 */
export async function previewHubSendAction(
  input: unknown,
): Promise<HubPreviewResult> {
  const staff = await staffMember(await headers());
  if (staff === null) return { ok: false, message: "Not found" };
  const parsed = hubInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Not found" };
  const ctx = await hub.hubContext(parsed.data.clientId);
  const refusal = hubRefusal(ctx, hubConfig() !== null);
  if (refusal !== null || ctx === null)
    return { ok: false, message: hubRefusalMessage[refusal ?? "not_found"] };
  const p = payloadFor(ctx, staff.email);
  return {
    ok: true,
    preview: {
      name: p.name,
      contactName: p.contactName,
      contactEmail: p.contactEmail,
      notes: p.notes,
    },
  };
}

export type HubSendCode =
  | HubRefusal
  | "not_confirmed"
  | "hub_unreachable"
  | "hub_keys"
  | "hub_not_ready"
  | "hub_rejected";

export type HubSendResult =
  | { readonly ok: true; readonly pill: HubPill }
  | {
      readonly ok: false;
      readonly code: HubSendCode;
      readonly message: string;
    };

/**
 * Sends a Won client to Hub (spec 0023, AC-1 to AC-11). Checks the staff guard, the
 * confirmation and every refusal before calling Hub; writes the link and its audit row
 * only after Hub accepted. A failure writes nothing and is never retried here.
 */
export async function sendToHubAction(input: unknown): Promise<HubSendResult> {
  const staff = await staffMember(await headers());
  if (staff === null)
    return { ok: false, code: "not_found", message: "Not found" };
  const parsed = hubInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, code: "not_found", message: "Not found" };
  if (parsed.data.confirmed !== true)
    return {
      ok: false,
      code: "not_confirmed",
      message: "Tick the box to confirm the client agreed",
    };
  const config = hubConfig();
  const ctx = await hub.hubContext(parsed.data.clientId);
  const refusal = hubRefusal(ctx, config !== null);
  if (refusal !== null || ctx === null || config === null) {
    const code = refusal ?? "hub_not_configured";
    return { ok: false, code, message: hubRefusalMessage[code] };
  }
  const sent = await sendToHub(payloadFor(ctx, staff.email), config);
  if (!sent.ok) {
    logEvent("hub_send_failed", {
      status: sent.error.status,
      code: sent.error.code,
    });
    return {
      ok: false,
      code: sent.error.code,
      message: hubErrorMessage[sent.error.code],
    };
  }
  const { clientId: hubClientId, outcome } = sent.value;
  const { inserted } = await hub.recordLink(
    staff.id,
    ctx.userId,
    hubClientId,
    outcome,
  );
  logEvent("staff_send_to_hub", {
    staffUserId: staff.id,
    clientId: ctx.userId,
    hubClientId,
    outcome,
    inserted,
  });
  return { ok: true, pill: hubPill({ hubClientId, outcome }) };
}
