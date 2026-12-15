"use server";

/**
 * The staff credit correction (spec 0021, AC-5, AC-6, AC-11). An action is a public POST,
 * so it checks the staff guard again; the ledger entry and its audit row commit together
 * in `credits.staffAdjust`, keyed by the uuid the form made when it opened.
 */
import { headers } from "next/headers";
import { staffMember } from "@/auth/staff";
import { billingConfig } from "@/billing/config";
import { adjustInputSchema } from "@/components/staff/staff-format";
import * as credits from "@/db/queries/credits";
import { logEvent } from "@/lib/log";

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
