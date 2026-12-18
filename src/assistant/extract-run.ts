/**
 * Carry over (spec 0020, AC-4, AC-9): when a run follows an earlier Stellar or Beacon
 * run, one call on the `helper` role reads that run's answers and report and proposes
 * answers for the new tool's questions. Every proposal goes through `usableFacts`
 * (parsed, visible, not already answered) and the client confirms it on the prefill card.
 *
 * Like `extractKnownFacts` it never throws and never blocks the run: any failure gives
 * `[]`, and the run starts with chat and profile facts only.
 */
import { generateText, NoObjectGeneratedError, Output } from "ai";
import {
  DATA_BLOCK_RULE,
  fenceData,
  formatAnswer,
  type AnswerValue,
  type Answers,
  type ToolModule,
  type ToolQuestion,
} from "@/tools/registry";
import {
  describeQuestion,
  extractionSchema,
  usableFacts,
  usageInput,
  type ExtractDeps,
  type KnownFact,
} from "./extract";

export const CARRY_TIMEOUT_MS = 15_000;
export const CARRY_MAX_OUTPUT_TOKENS = 4_096;
/** The source run's answers and report together, at most (spec 0020). */
export const CARRY_MAX_CHARS = 12_000;

export const CARRY_INSTRUCTIONS = `You read the answers and the finished report of an earlier BeamX tool run by a small business owner (the client), and you propose answers to the questions of the next tool they are starting.

Rules:
- Only propose an answer the earlier run clearly supports: something the client answered, or a finding the report states about their business. Never invent figures, names or facts.
- When the earlier run does not settle a question, leave it out. An empty list is a good answer.
- Do not fill in what is typical for this kind of business. A choice needs the client's own answer, or a report finding that says it about them.
- BeamX and its tools (Stellar, Beacon, Luna) are never the client's business name or brand. If the client never gave a business name, leave that question out.
- A business that has not launched yet has no customers, sales, staff or results so far. Leave out questions about its current customers, repeat buyers, referrals, leads or sales.
- For a single choice question, use one option value. For multiple choice, a list of option values. For a scale, a whole number in range. For text, a short plain answer; for a number or money question, a plain number with no units or commas.
- ${DATA_BLOCK_RULE}`;

/** The earlier run as the call reads it. */
export type CarrySource = {
  readonly toolName: string;
  readonly questions: readonly ToolQuestion[];
  readonly answers: readonly {
    readonly questionId: string;
    readonly value: unknown;
  }[];
  /** The report as plain text (`reportText`), or "" when it could not be drawn. */
  readonly reportText: string;
};

const isAnswerValue = (v: unknown): v is AnswerValue =>
  typeof v === "string" ||
  typeof v === "number" ||
  (Array.isArray(v) && v.every((x) => typeof x === "string"));

/** The source run's answers in plain words, one per line, in question order. Pure. */
export const sourceAnswerLines = (source: CarrySource): readonly string[] =>
  source.questions.flatMap((q) => {
    const found = source.answers.find((a) => a.questionId === q.id);
    if (!found || !isAnswerValue(found.value)) return [];
    return [`${q.prompt} ${formatAnswer(q, found.value)}`];
  });

/** The text the call reads: answers then report, cut at `CARRY_MAX_CHARS`. Pure. */
export const carryText = (source: CarrySource): string => {
  const text = [
    `Answers the client gave in ${source.toolName}:`,
    ...sourceAnswerLines(source),
    "",
    `The ${source.toolName} report:`,
    source.reportText,
  ].join("\n");
  return text.length > CARRY_MAX_CHARS ? text.slice(0, CARRY_MAX_CHARS) : text;
};

export const carryPrompt = (tool: ToolModule, source: CarrySource): string =>
  [
    `The questions of the ${tool.name} tool, as JSON:`,
    JSON.stringify(tool.questions.map(describeQuestion)),
    "",
    `The earlier ${source.toolName} run:`,
    fenceData(carryText(source)),
  ].join("\n");

export type CarryInput = {
  readonly tool: ToolModule;
  readonly source: CarrySource;
  readonly answers: Answers;
  readonly ownerId: string;
  readonly conversationId: string;
  readonly runId: string;
};

/**
 * Drops a proposal whose whole text is one of our own names (a business called
 * "Stellar" is the helper reading the report title, not a fact). Pure.
 */
export const withoutToolNames = (
  facts: readonly KnownFact[],
  names: readonly string[],
): readonly KnownFact[] => {
  const ours = new Set(names.map((n) => n.trim().toLowerCase()));
  return facts.filter(
    (f) =>
      typeof f.value !== "string" || !ours.has(f.value.trim().toLowerCase()),
  );
};

/** Proposes answers from the earlier run, parsed and visible; `[]` on any failure. */
export const extractFromRun = async (
  deps: ExtractDeps,
  input: CarryInput,
): Promise<readonly KnownFact[]> => {
  const started = deps.now();
  const resolved = deps.model();
  const log = (outcome: string, proposed: number, valid: number) =>
    deps.log("chain_carry", {
      outcome,
      proposed,
      valid,
      ms: deps.now() - started,
    });
  try {
    const result = await generateText({
      model: resolved.model,
      instructions: CARRY_INSTRUCTIONS,
      prompt: carryPrompt(input.tool, input.source),
      output: Output.object({ schema: extractionSchema(input.tool) }),
      maxOutputTokens: CARRY_MAX_OUTPUT_TOKENS,
      abortSignal: AbortSignal.timeout(CARRY_TIMEOUT_MS),
      providerOptions: resolved.providerOptions,
    });
    await deps
      .recordUsage(usageInput(deps, input, resolved.id, result.usage, "carry"))
      .catch(() => undefined);
    const facts = withoutToolNames(
      usableFacts(input.tool, input.answers, result.output.answers),
      [input.tool.name, input.source.toolName, "BeamX"],
    );
    log(
      facts.length > 0 ? "ok" : "empty",
      result.output.answers.length,
      facts.length,
    );
    return facts;
  } catch (e) {
    if (NoObjectGeneratedError.isInstance(e) && e.usage)
      await deps
        .recordUsage(usageInput(deps, input, resolved.id, e.usage, "carry"))
        .catch(() => undefined);
    log("failed", 0, 0);
    return [];
  }
};
