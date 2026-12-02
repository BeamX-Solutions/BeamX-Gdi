/**
 * The AI price table (spec 0001, 0002): turns AI SDK `usage` token counts into dollars
 * for `ai_usage.cost_usd`. Pure. Every model id in `src/assistant/models.ts` must have a
 * price here (a unit test fails otherwise).
 */
import { err, ok, type Result } from "./result";

/** US dollars per million tokens. */
export type ModelPrice = {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  /** 5 minute cache write. */
  readonly cacheWrite: number;
};

/**
 * Anthropic first party API prices, checked 2026-12-01 (cache write = 1.25 x input).
 * Haiku 5.5 at its up to 100K token prompt price; its prompts here stay far below that.
 */
export const modelPrices: Readonly<Record<string, ModelPrice>> = {
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
  },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5-5": {
    input: 2,
    output: 10,
    cacheRead: 0.1,
    cacheWrite: 2.5,
  },
};

/** Token counts as `ai_usage` stores them. `inputTokens` is the total, cache included. */
export type TokenUsage = {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
};

export type CostError = {
  readonly code: "unknown_model";
  readonly model: string;
};

const count = (n: number | undefined): number =>
  n !== undefined && Number.isFinite(n) && n > 0 ? n : 0;

/**
 * The cost of one call as a decimal string with 6 places (`numeric(12,6)`). Cache reads
 * and writes are priced on their own; the rest of the input at the input price.
 */
export const costUsd = (
  model: string,
  usage: TokenUsage,
): Result<string, CostError> => {
  const price = Object.hasOwn(modelPrices, model)
    ? modelPrices[model]
    : undefined;
  if (!price) return err({ code: "unknown_model", model });
  const cacheRead = count(usage.cacheReadTokens);
  const cacheWrite = count(usage.cacheWriteTokens);
  const plainInput = Math.max(
    0,
    count(usage.inputTokens) - cacheRead - cacheWrite,
  );
  const dollars =
    (plainInput * price.input +
      count(usage.outputTokens) * price.output +
      cacheRead * price.cacheRead +
      cacheWrite * price.cacheWrite) /
    1_000_000;
  return ok(dollars.toFixed(6));
};
