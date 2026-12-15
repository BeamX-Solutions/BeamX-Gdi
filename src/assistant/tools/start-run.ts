/**
 * `startRun` (spec 0006, AC-2, AC-3). Its `toolId` enum and description are built from
 * the registry, so a new tool needs no edit here. It always needs the client's
 * approval. `shownPrice` is written by the server (`refineStartRun`) before the
 * approval card is streamed; the model never sets it.
 */
import { tool } from "ai";
import { z } from "zod";
import { billingConfig } from "@/billing/config";
import { priceStillValid } from "@/billing/pricing";
import type { ToolModule } from "@/tools/registry";
import { asOwner } from "../card-steps";
import { resolveSource } from "../chain";
import type { ToolEnv } from "./env";
import {
  cardBalance,
  guardedStart,
  holdFailure,
  serverField,
  withSummary,
  type HoldFailure,
  type RunGuardFailure,
  type WithSummary,
} from "./money";

/** The description lists each tool's name and when to use it, in registry order. */
export const startRunDescription = (tools: readonly ToolModule[]): string =>
  [
    "Propose starting a BeamX tool run. The client always sees an approval card with the price before anything starts, so calling this is the proposal. Available tools:",
    ...tools.map((t) => `- ${t.id} (${t.name}): ${t.whenToUse}`),
  ].join("\n");

export const startRunInput = (tools: readonly ToolModule[]) =>
  z.strictObject({
    toolId: z.enum(tools.map((t) => t.id)).describe("The tool to start."),
    shownPrice: serverField("The price on the approval card."),
    availableBalance: serverField("The balance on the approval card."),
    sourceRunId: z
      .uuid()
      .optional()
      .describe(
        "The earlier run this one follows. Leave this out; the server fills it in.",
      ),
  });

export type StartRunInput = z.infer<ReturnType<typeof startRunInput>>;

/**
 * Writes today's price and the available balance into the call before the approval
 * card is streamed, and again when the approval comes back. If either changed in
 * between, the two differ and the AI SDK refuses the approval, so the model calls
 * `startRun` again for a fresh card. The model's own values are always replaced, and a
 * failed balance read leaves both out (no card, nothing spent).
 */
export const refineStartRun =
  (env: ToolEnv) =>
  async (input: StartRunInput): Promise<StartRunInput> => {
    const bare = { toolId: input.toolId };
    const found = env.deps.getTool(input.toolId);
    if (!found.ok) return bare;
    try {
      // The run this one follows (spec 0020): written by the server only, so a changed
      // source makes the approval stale like a changed price.
      const [availableBalance, sourceRunId] = await Promise.all([
        cardBalance(env),
        resolveSource(
          {
            tools: env.deps.tools,
            completedRun: env.deps.chainCompletedRun,
            latestCompleted: env.deps.chainLatestCompleted,
            now: env.deps.now,
          },
          env.owner.current,
          input.toolId,
          env.chain,
        ),
      ]);
      return {
        ...bare,
        shownPrice: found.value.creditPrice,
        availableBalance,
        ...(sourceRunId === null ? {} : { sourceRunId }),
      };
    } catch {
      return bare;
    }
  };

export type StartRunOutput = WithSummary<
  | { readonly ok: true; readonly runId: string; readonly toolName: string }
  | { readonly ok: false; readonly error: "unknown_tool" | "price_changed" }
  | HoldFailure
  | RunGuardFailure
>;

export const startRunTool = (env: ToolEnv) =>
  tool({
    description: startRunDescription(env.deps.tools),
    inputSchema: startRunInput(env.deps.tools),
    execute: async ({
      toolId,
      shownPrice,
      sourceRunId,
    }): Promise<StartRunOutput> => {
      const { deps, conversationId } = env;
      const done = (output: StartRunOutput) => {
        deps.log("assistant_tool", {
          name: "startRun",
          outcome: output.ok ? "ok" : output.error,
          toolId,
        });
        return output;
      };
      const found = deps.getTool(toolId);
      if (!found.ok) return done({ ok: false, error: "unknown_tool" });
      const picked = found.value;
      const price = picked.creditPrice;
      if (shownPrice === undefined || !priceStillValid(shownPrice, price))
        return done({ ok: false, error: "price_changed" });

      // A guest's run passes the spend cap and the daily run limits first (spec 0008).
      return done(
        await guardedStart(env, async (): Promise<StartRunOutput> => {
          await deps.ensureAccount(env.owner.current, env.isGuest, env.ip);
          const { owner, result } = await asOwner(
            deps,
            conversationId,
            env.owner,
            (id) =>
              deps.startRunWithHold(
                id,
                conversationId,
                toolId,
                picked.version,
                price,
                // Checked again inside the insert against the current owner (AC-10).
                sourceRunId ?? null,
              ),
          );
          env.owner.current = owner.current;
          if (result.ok) {
            env.record({
              kind: "started",
              runId: result.value.runId,
              toolId,
              from:
                sourceRunId === undefined
                  ? { kind: "new" }
                  : { kind: "new", sourceRunId },
            });
            return withSummary(env, {
              ok: true,
              runId: result.value.runId,
              toolName: picked.name,
            });
          }
          return withSummary(env, holdFailure(result.error, price));
        }),
      );
    },
  });

/** The starter grant `ensureAccount` gives a new account (spec 0004). */
export const STARTER_GRANT = billingConfig.grants.starter;
