/**
 * The only place model ids live (spec 0001; roles from spec 0006, AC-13). Tools name a
 * role, never a model; callers resolve it through `model-provider.ts`. `report` is the
 * role report phases may name; `chat` (the AI turn) and `helper` (known facts
 * extraction) are the assistant's own; `judge` grades replies in `pnpm eval:assistant`
 * only. Pure: no env, no provider.
 */
import type { ModelRole } from "@/tools/registry";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export type ModelConfig = {
  readonly id: string;
  readonly effort: Effort;
  /** Send `fallbacks: "default"` (server side refusal fallback). Haiku has none. */
  readonly refusalFallback: boolean;
};

/** Every role a call may use: the report phase roles plus the assistant's own. */
export type AssistantRole = ModelRole | "chat" | "helper" | "judge";

export const modelConfigs = {
  // Reports are the paid product and have no eval yet: they stay on Opus.
  report: { id: "claude-opus-5-5", effort: "medium", refusalFallback: true },
  // Long phases that must fit one 300 second call (spec 0013): faster than Opus.
  report_long: {
    id: "claude-sonnet-5-5",
    effort: "low",
    refusalFallback: true,
  },
  // Chat and extraction moved off Opus to cut spend (2026-12-01), each kept only
  // after `pnpm eval:assistant` passed every bar on it.
  chat: { id: "claude-sonnet-5-5", effort: "low", refusalFallback: true },
  helper: { id: "claude-haiku-5-5", effort: "low", refusalFallback: false },
  // The eval's grader stays on Opus, so a cheaper helper never weakens the grading.
  judge: { id: "claude-opus-5-5", effort: "low", refusalFallback: true },
} as const satisfies Readonly<Record<AssistantRole, ModelConfig>>;

/** Every model id in use, so `ai-cost.ts` can be checked for a price for each. */
export const modelIds: readonly string[] = [
  ...new Set(Object.values(modelConfigs).map((c) => c.id)),
];
