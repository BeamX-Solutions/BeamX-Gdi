/**
 * Tool chaining (spec 0020): which earlier run a new run follows, and the next step card
 * under a ready report. The pure parts live here; the reads come in through deps.
 */
import type { ToolModule } from "@/tools/registry";
import { chainData, type ChainData, type SavedMessage } from "./parts";

/** How far back a run started in words looks for its source (spec 0020, AC-6). */
export const CHAIN_SOURCE_WINDOW_DAYS = 30;

type Part = { readonly type?: unknown; readonly data?: unknown };

const partsOf = (m: SavedMessage): readonly Part[] =>
  Array.isArray(m.parts)
    ? m.parts.filter((p): p is Part => typeof p === "object" && p !== null)
    : [];

/**
 * The `data-chain` request of the client's latest message, or null. Approval taps are
 * skipped, so the approval request of the card a tap produced still finds the tap
 * (`refineStartRun` runs again then). Pure.
 */
export const chainRequest = (
  history: readonly SavedMessage[],
): ChainData | null => {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const message = history[i];
    if (message === undefined || message.role !== "user") continue;
    const parts = partsOf(message);
    if (parts.every((p) => p.type === "tool-approval-response")) continue;
    const chain = parts.find((p) => p.type === "data-chain");
    const parsed = chainData.safeParse(chain?.data);
    return parsed.success ? parsed.data : null;
  }
  return null;
};

/** The tools whose next step is `toolId` (Stellar and Beacon for Luna). Pure. */
export const chainSourcesOf = (
  tools: readonly ToolModule[],
  toolId: string,
): readonly string[] =>
  tools.filter((t) => t.nextStep?.toolId === toolId).map((t) => t.id);

/** The start of the source window, as an ISO timestamp. Pure. */
export const chainWindowStart = (nowMs: number): string =>
  new Date(nowMs - CHAIN_SOURCE_WINDOW_DAYS * 86_400_000).toISOString();

export type SourceRun = { readonly id: string; readonly toolId: string };

export type ChainDeps = {
  readonly tools: readonly ToolModule[];
  readonly completedRun: (
    ownerId: string,
    runId: string,
  ) => Promise<SourceRun | null>;
  readonly latestCompleted: (
    ownerId: string,
    toolIds: readonly string[],
    since: string,
  ) => Promise<SourceRun | null>;
  readonly now: () => number;
};

/**
 * The run a new `toolId` run follows: the tapped run when it is the owner's completed
 * run of a tool whose next step is `toolId` (AC-3, AC-10), else the owner's latest such
 * run in the window (AC-6), else null. A failed read gives null: the run starts plainly.
 */
export const resolveSource = async (
  deps: ChainDeps,
  ownerId: string,
  toolId: string,
  request: ChainData | null,
): Promise<string | null> => {
  const sources = chainSourcesOf(deps.tools, toolId);
  if (sources.length === 0) return null;
  try {
    if (request !== null && request.toolId === toolId) {
      const tapped = await deps.completedRun(ownerId, request.sourceRunId);
      if (tapped !== null && sources.includes(tapped.toolId)) return tapped.id;
    }
    const latest = await deps.latestCompleted(
      ownerId,
      sources,
      chainWindowStart(deps.now()),
    );
    return latest?.id ?? null;
  } catch {
    return null;
  }
};

/** The card under a ready report (spec 0020, AC-1, AC-7). */
export type NextStep = {
  readonly sourceRunId: string;
  readonly toolId: string;
  readonly toolName: string;
  readonly price: number;
  readonly sentence: string;
  /** A run of the next tool started after this report, if any. */
  readonly existing: {
    readonly runId: string;
    readonly status: "completed" | "open";
    /** The chat it lives in, for the link; null when that chat was deleted. */
    readonly conversationId: string | null;
  } | null;
};

/** The sentence: the report's fact (if any) then the fixed pitch. Pure. */
export const nextStepSentence = (
  step: NonNullable<ToolModule["nextStep"]>,
  scores: unknown,
): string => {
  const fact = step.fact(scores);
  return fact === null ? step.pitch : `${fact} ${step.pitch}`;
};

export type NextStepDeps = {
  readonly getTool: (id: string) => ToolModule | null;
  readonly laterRun: (
    ownerId: string,
    toolId: string,
    after: string,
  ) => Promise<{
    readonly id: string;
    readonly status: "completed" | "in_progress" | "paused";
    readonly conversationId: string | null;
  } | null>;
};

/**
 * The next step for a ready report of this completed run, or null when its tool has
 * none. Never throws: a failed read of a later run just leaves `existing` null.
 */
export const nextStepFor = async (
  deps: NextStepDeps,
  ownerId: string,
  run: {
    readonly id: string;
    readonly toolId: string;
    readonly scores: unknown;
    readonly completedAt: string | null;
  },
): Promise<NextStep | null> => {
  const step = deps.getTool(run.toolId)?.nextStep;
  const next = step ? deps.getTool(step.toolId) : null;
  if (!step || !next || run.completedAt === null) return null;
  const later = await deps
    .laterRun(ownerId, next.id, run.completedAt)
    .catch(() => null);
  return {
    sourceRunId: run.id,
    toolId: next.id,
    toolName: next.name,
    price: next.creditPrice,
    sentence: nextStepSentence(step, run.scores),
    existing: later
      ? {
          runId: later.id,
          status: later.status === "completed" ? "completed" : "open",
          conversationId: later.conversationId,
        }
      : null,
  };
};
