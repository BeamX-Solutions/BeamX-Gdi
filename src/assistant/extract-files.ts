/**
 * Prefill from files (spec 0019, AC-5): one call on the `helper` role reads the chat's
 * file texts and proposes answers to a run's questions, each naming the file it came
 * from. Every proposal goes through `usableFacts` (parsed, visible, not already
 * answered) and the client confirms it on the prefill card; nothing is saved before.
 *
 * Like `extractKnownFacts` it never throws and never blocks the run: any failure gives
 * `[]`, and the card offers chat and profile facts only.
 */
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import type { ReadyFile } from "@/db/queries/files";
import {
  DATA_BLOCK_RULE,
  fenceData,
  type AnswerValue,
  type Answers,
  type ToolModule,
} from "@/tools/registry";
import {
  describeQuestion,
  usableFacts,
  usageInput,
  type ExtractDeps,
} from "./extract";
import { fileBlocks } from "./file-context";

export const FILES_TIMEOUT_MS = 20_000;
export const FILES_MAX_OUTPUT_TOKENS = 4_096;

export const FILES_INSTRUCTIONS = `You read files a small business owner (the client) attached in a chat with BeamX, and you propose answers to the questions of a tool they are running.

Rules:
- Only propose an answer a file clearly states: a figure, a name or a fact written in it. Never guess, estimate or fill gaps. When unsure, leave the question out.
- Give the id of the file each answer comes from.
- For a single choice question, use one option value. For multiple choice, a list of option values. For a scale, a whole number in range. For text, a short plain answer; for a number or money question, a plain number with no units or commas.
- Leave out any question no file answers. An empty list is a good answer.
- ${DATA_BLOCK_RULE}`;

/** A proposal from a file, already parsed, with the file it came from. */
export type FileFact = {
  readonly questionId: string;
  readonly value: AnswerValue;
  readonly fileId: string;
  readonly fileName: string;
};

/** The files as the call reads them: the same cap and order as the chat context. Pure. */
export const filesPrompt = (
  tool: ToolModule,
  files: readonly ReadyFile[],
): string =>
  [
    `The questions of the ${tool.name} tool, as JSON:`,
    JSON.stringify(tool.questions.map(describeQuestion)),
    "",
    "The client's files:",
    fenceData(
      fileBlocks(files)
        .included.map((f) => `File id ${f.id}:\n${f.text}`)
        .join("\n\n"),
    ),
  ].join("\n");

export const filesSchema = (tool: ToolModule, files: readonly ReadyFile[]) =>
  z.object({
    answers: z.array(
      z.object({
        questionId: z.enum(tool.questions.map((q) => q.id)),
        value: z.union([z.string(), z.number(), z.array(z.string())]),
        fileId: z.enum(files.map((f) => f.id)),
      }),
    ),
  });

/** The usable proposals, each with its file. The last proposal for a question wins. Pure. */
export const usableFileFacts = (
  tool: ToolModule,
  answers: Answers,
  files: readonly ReadyFile[],
  proposed: readonly {
    readonly questionId: string;
    readonly value: unknown;
    readonly fileId: string;
  }[],
): readonly FileFact[] => {
  const fileOf = new Map(proposed.map((p) => [p.questionId, p.fileId]));
  const names = new Map(files.map((f) => [f.id, f.name]));
  return usableFacts(tool, answers, proposed).flatMap((fact) => {
    const fileId = fileOf.get(fact.questionId);
    const fileName = fileId === undefined ? undefined : names.get(fileId);
    return fileId === undefined || fileName === undefined
      ? []
      : [{ ...fact, fileId, fileName }];
  });
};

/** One usage row per set of files read: a later file in the same run is a new call. */
const callOf = (files: readonly ReadyFile[]) =>
  `files:${files[0]?.id ?? "none"}`;

export type FilesInput = {
  readonly tool: ToolModule;
  readonly files: readonly ReadyFile[];
  readonly answers: Answers;
  readonly ownerId: string;
  readonly conversationId: string;
  readonly runId: string;
};

/** Proposes answers from the chat's files; `[]` with no files or on any failure. */
export const extractFromFiles = async (
  deps: ExtractDeps,
  input: FilesInput,
): Promise<readonly FileFact[]> => {
  const files = fileBlocks(input.files).included;
  if (files.length === 0) return [];
  const started = deps.now();
  const resolved = deps.model();
  const log = (outcome: string, proposed: number, valid: number) =>
    deps.log("file_prefill", {
      outcome,
      files: files.length,
      proposed,
      valid,
      ms: deps.now() - started,
    });
  try {
    const result = await generateText({
      model: resolved.model,
      instructions: FILES_INSTRUCTIONS,
      prompt: filesPrompt(input.tool, files),
      output: Output.object({ schema: filesSchema(input.tool, files) }),
      maxOutputTokens: FILES_MAX_OUTPUT_TOKENS,
      abortSignal: AbortSignal.timeout(FILES_TIMEOUT_MS),
      providerOptions: resolved.providerOptions,
    });
    await deps
      .recordUsage(
        usageInput(deps, input, resolved.id, result.usage, callOf(files)),
      )
      .catch(() => undefined);
    const facts = usableFileFacts(
      input.tool,
      input.answers,
      files,
      result.output.answers,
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
        .recordUsage(
          usageInput(deps, input, resolved.id, e.usage, callOf(files)),
        )
        .catch(() => undefined);
    log("failed", 0, 0);
    return [];
  }
};
