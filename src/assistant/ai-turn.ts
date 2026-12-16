/**
 * The AI turn (spec 0006, "AI turn"): one `streamText` call on the `chat` role for a
 * typed message or an approval tap. The tools come from the registry, money actions
 * wait for approval, and after the stream the server appends the card the turn calls
 * for (first card, completion, a reopened card, or the open card again).
 *
 * Prompt layout (AC-13): tools (fixed order) and instructions form the cached prefix,
 * breakpoint 1 on the instructions; the history follows with breakpoint 2 on its last
 * message; the run state note comes last as a turn scoped system message.
 */
import type { FileMeta, ReadyFile } from "@/db/queries/files";
import type { RecentReport } from "@/db/queries/runs";
import {
  createUIMessageStream,
  stepCountIs,
  streamText,
  type ModelMessage,
  type SystemModelMessage,
  type UIMessageChunk,
} from "ai";
import type { UsageInput } from "@/db/queries/usage";
import type { Result } from "@/lib/result";
import {
  formatAnswer,
  visibleQuestions,
  type AnswerValue,
  type ToolModule,
} from "@/tools/registry";
import {
  afterSave,
  answersFromRows,
  latestShownQuestion,
  openQuestion,
  questionPart,
} from "./card-flow";
import {
  completeRun,
  type NotFound,
  type StepDeps,
  type TurnRun,
} from "./card-steps";
import { extractKnownFacts, usableFacts } from "./extract";
import { fileContextMessage, fileNotes } from "./file-context";
import { INSTRUCTIONS } from "./instructions";
import type { ResolvedModel } from "./model-provider";
import {
  pendingApprovals,
  respondedCalls,
  toModelMessages,
  type AnswerSource,
  type SavedMessage,
  type ServerPart,
} from "./parts";
import { buildRunState } from "./run-state";
import {
  assistantTools,
  TOOL_APPROVAL,
  TOOL_ORDER,
  toolInputRefinement,
  type AssistantToolDeps,
  type OwnerBox,
  type ToolEvent,
} from "./tools";
import { chainRequest } from "./chain";
import { extractFromRun } from "./extract-run";
import { extractFromFiles, type FileFact } from "./extract-files";
import {
  prefillOffers,
  prefillOfferTitle,
  type ProfileFact,
  type RunFacts,
} from "./prefill";
import type { FileReadState } from "./read-file";
import { readReportResult } from "./tools/read-report";
import {
  partsStream,
  type ActiveRead,
  type AiTurnContext,
  type AiTurnResult,
  type ChatUsage,
} from "./turn";

/** Steps per turn: room for a tool call, its result and a reply, plus one retry. */
export const MAX_STEPS = 5;
export const MAX_OUTPUT_TOKENS = 1024;

/** How many reports from other chats the run state note lists (spec 0014, AC-4). */
export const OTHER_REPORTS_IN_NOTE = 5;

/** A run of the chat with its report status (`conversations.open`, newest first). */
export type ChatRun = {
  readonly run: TurnRun;
  readonly report: { readonly status: string } | null;
};

export type AiTurnDeps = StepDeps &
  AssistantToolDeps & {
    /** The last 30 messages (oldest first) and the chat's runs, in one read. */
    readonly openChat: (
      ownerId: string,
      conversationId: string,
    ) => Promise<
      Result<
        {
          readonly messages: readonly SavedMessage[];
          readonly runs: readonly ChatRun[];
        },
        NotFound
      >
    >;
    readonly model: () => ResolvedModel;
    /** The `helper` role, for known facts extraction (AC-5). */
    readonly helperModel: () => ResolvedModel;
    readonly recordUsage: (input: UsageInput) => Promise<unknown>;
    /** `runs.recentReports`: ready reports in the owner's other chats (spec 0014). */
    readonly recentReports: (
      ownerId: string,
      conversationId: string,
      limit: number,
    ) => Promise<readonly RecentReport[]>;
    /** The owner's business profile facts, values unparsed (spec 0012, AC-6). */
    readonly profileFacts: (ownerId: string) => Promise<readonly ProfileFact[]>;
    /** A run's saved answers with their sources (the version change offer, AC-5b). */
    readonly oldAnswers: (
      ownerId: string,
      runId: string,
    ) => Promise<Result<readonly OldAnswer[], NotFound>>;
    /** Reads the files a message sends (spec 0019), bound to its real dependencies. */
    readonly readTurnFiles: (input: {
      readonly ownerId: string;
      readonly conversationId: string;
      readonly messageId: string;
      readonly fileIds: readonly string[];
    }) => Promise<readonly FileReadState[]>;
    /**
     * Files sent earlier in this chat that went back to `uploaded` (storage did not
     * answer, or the daily cap): the next text turn reads them again (spec 0019).
     */
    /** Every file row of the chat, no text: what the model is told it cannot use. */
    readonly chatFiles: (
      ownerId: string,
      conversationId: string,
    ) => Promise<readonly FileMeta[]>;
    readonly retryFiles: (
      ownerId: string,
      conversationId: string,
    ) => Promise<readonly string[]>;
    /** The chat's `ready` files with their text, newest first (spec 0019). */
    readonly readyFiles: (
      ownerId: string,
      conversationId: string,
    ) => Promise<readonly ReadyFile[]>;
    readonly newId: () => string;
    readonly now: () => number;
  };

/** A saved answer of an earlier run, offered again after a version change (AC-5b). */
export type OldAnswer = {
  readonly questionId: string;
  readonly value: unknown;
  readonly source: AnswerSource;
};

/** The prefill card titles (AC-5, AC-5b). */
export const PREFILL_TITLES = {
  chat: "From our chat",
  lastRun: "From your last run",
} as const;

export const AI_REPLIES = {
  approvalExpired:
    "That confirmation has expired. Tell me what you'd like to do and I'll show a fresh card.",
} as const;

const AI_ERROR: ServerPart = {
  type: "data-error",
  data: { kind: "ai_error", retry: true },
};

const REFUSAL: ServerPart = {
  type: "data-error",
  data: { kind: "refusal", retry: true },
};

const CACHE = { anthropic: { cacheControl: { type: "ephemeral" } } } as const;

/** Breakpoint 1: the instructions close the cached prefix (tools are sent before them). */
export const INSTRUCTIONS_MESSAGE: SystemModelMessage = {
  role: "system",
  content: INSTRUCTIONS,
  providerOptions: CACHE,
};

/** Breakpoint 2 on the last history message. */
export const withHistoryBreakpoint = (
  messages: readonly ModelMessage[],
): ModelMessage[] => {
  const last = messages.at(-1);
  return last === undefined
    ? []
    : [
        ...messages.slice(0, -1),
        {
          ...last,
          providerOptions: { ...last.providerOptions, ...CACHE },
        } as ModelMessage,
      ];
};

/**
 * Told to the model when it showed the strategy call card (spec 0016) but has written no
 * reply text yet this turn. With thinking on, it can draft the answer to a report question
 * (spec 0014) in its thinking, call the card, and then take the answer as given.
 */
export const ANSWER_OWED =
  "You have not written any reply text to the client yet in this turn. The strategy call card is showing, but it does not answer their question: write your full answer to their question now.";

/** True when a step called `offerConsultation` and no step of the turn has written text. Pure. */
export const answerOwed = (
  steps: readonly {
    readonly text: string;
    readonly toolCalls: readonly { readonly toolName: string }[];
  }[],
): boolean =>
  steps.every((s) => s.text.trim() === "") &&
  steps.some((s) =>
    s.toolCalls.some((c) => c.toolName === "offerConsultation"),
  );

/** The run state note, applied until the next user message (never saved). */
export const runStateMessage = (note: string): SystemModelMessage => ({
  role: "system",
  content: note,
  providerOptions: { anthropic: { clearAt: "next_user_message" } },
});

/** A run state note: the only system message cleared at the next user message. */
const isNote = (m: ModelMessage): boolean =>
  m.role === "system" &&
  (m.providerOptions?.anthropic as { clearAt?: unknown } | undefined)
    ?.clearAt !== undefined;

/**
 * The note goes last in every step. The history holds no system messages, so a note in
 * a step's messages is an earlier copy; the file block (spec 0019) stays where it is.
 */
export const withNote = (
  messages: readonly ModelMessage[],
  note: SystemModelMessage,
): ModelMessage[] => [...messages.filter((m) => !isNote(m)), note];

/** The files a typed message sends, by id (spec 0019). Pure. */
export const sentFileIds = (ctx: AiTurnContext): readonly string[] =>
  ctx.turn.kind === "text"
    ? ctx.message.parts.flatMap((p) =>
        p.type === "data-file" ? [p.data.fileId] : [],
      )
    : [];

// ---------------------------------------------------------------------------
// After the stream
// ---------------------------------------------------------------------------

type Live = {
  readonly run: TurnRun;
  readonly tool: ToolModule;
  readonly answers: ReturnType<typeof answersFromRows>;
};

const liveOf = (deps: AiTurnDeps, read: ActiveRead): Live | null => {
  const active = read.active;
  if (active === null) return null;
  const tool = deps.getTool(active.run.toolId);
  if (!tool.ok || tool.value.version !== active.run.toolVersion) return null;
  return {
    run: active.run,
    tool: tool.value,
    answers: answersFromRows(tool.value, active.answers),
  };
};

const lastOf = <K extends ToolEvent["kind"]>(
  events: readonly ToolEvent[],
  kind: K,
): Extract<ToolEvent, { kind: K }> | undefined =>
  events
    .filter((e): e is Extract<ToolEvent, { kind: K }> => e.kind === kind)
    .at(-1);

/** The prefill card for these items, or null when none has a known question. */
const prefillPart = (
  tool: ToolModule,
  runId: string,
  title: string,
  items: readonly {
    readonly questionId: string;
    readonly value: AnswerValue;
    readonly source?: AnswerSource;
    readonly fromTool?: string;
    readonly fileId?: string;
    readonly fromFile?: string;
  }[],
): ServerPart | null => {
  const shown = items.flatMap((item) => {
    const question = tool.questions.find((q) => q.id === item.questionId);
    return question
      ? [
          {
            questionId: item.questionId,
            prompt: question.prompt,
            value: item.value,
            label: formatAnswer(question, item.value),
            ...(item.source === undefined ? {} : { source: item.source }),
            ...(item.fromTool === undefined ? {} : { fromTool: item.fromTool }),
            ...(item.fileId === undefined ? {} : { fileId: item.fileId }),
            ...(item.fromFile === undefined ? {} : { fromFile: item.fromFile }),
          },
        ]
      : [];
  });
  return shown.length === 0
    ? null
    : { type: "data-prefill", data: { runId, title, items: shown } };
};

/**
 * Answers carried from the run this one follows (spec 0020, AC-4, AC-9): the source
 * run's answers and report read by the helper model. Null on any failure, so the run
 * starts with chat and profile facts only.
 */
const carriedFacts = async (
  deps: AiTurnDeps,
  turn: { readonly conversationId: string; readonly owner: OwnerBox },
  live: Live,
  sourceRunId: string,
): Promise<RunFacts | null> => {
  try {
    const read = await deps.readRun(turn.owner.current, sourceRunId);
    if (!read.ok) return null;
    const sourceTool = deps.getTool(read.value.run.toolId);
    const reader = deps.getReader(
      read.value.run.toolId,
      read.value.run.toolVersion,
    );
    if (!sourceTool.ok || !reader.ok) return null;
    const toolName = sourceTool.value.name;
    const report = readReportResult(read.value, reader, toolName);
    const facts = await extractFromRun(
      {
        model: deps.helperModel,
        recordUsage: deps.recordUsage,
        log: deps.log,
        now: deps.now,
      },
      {
        tool: live.tool,
        source: {
          toolName,
          questions: reader.value.questions,
          answers: read.value.answers,
          reportText: report.ok ? report.text : "",
        },
        answers: live.answers,
        ownerId: turn.owner.current,
        conversationId: turn.conversationId,
        runId: live.run.id,
      },
    );
    return facts.length === 0 ? null : { toolName, facts };
  } catch {
    deps.log("chain_carry", { outcome: "failed", proposed: 0, valid: 0 });
    return null;
  }
};

/** Answers from the chat's files (spec 0019, AC-5); `[]` with none or on failure. */
const fileFacts = (
  deps: AiTurnDeps,
  turn: { readonly conversationId: string; readonly owner: OwnerBox },
  live: Live,
  files: readonly ReadyFile[],
): Promise<readonly FileFact[]> =>
  files.length === 0
    ? Promise.resolve([])
    : extractFromFiles(
        {
          model: deps.helperModel,
          recordUsage: deps.recordUsage,
          log: deps.log,
          now: deps.now,
        },
        {
          tool: live.tool,
          files,
          answers: live.answers,
          ownerId: turn.owner.current,
          conversationId: turn.conversationId,
          runId: live.run.id,
        },
      ).catch(() => []);

/**
 * The card after a run started this turn: known facts from the chat on the prefill card
 * (a new run, AC-5), the old run's answers on it (a restart after a version change,
 * AC-5b), or, for a restart with copied answers, the card the client asked to change.
 * With nothing to offer, the first open card.
 */
const startedParts = async (
  deps: AiTurnDeps,
  turn: {
    readonly conversationId: string;
    readonly owner: OwnerBox;
    readonly history: readonly SavedMessage[];
    /** The chat's ready files (spec 0019). */
    readonly files?: readonly ReadyFile[];
  },
  live: Live,
  started: Extract<ToolEvent, { kind: "started" }>,
  shown: Extract<ToolEvent, { kind: "show" }> | undefined,
): Promise<readonly ServerPart[]> => {
  const { run, tool, answers } = live;
  const firstCard = (): readonly ServerPart[] => {
    const first = openQuestion(tool, answers, null);
    return first === null ? [] : [questionPart(tool, run.id, answers, first)];
  };
  switch (started.from.kind) {
    case "new": {
      // Known facts from the chat and the business profile, read side by side
      // (spec 0012, AC-6). A failed profile read only leaves its facts out.
      const sourceRunId = started.from.sourceRunId;
      const [facts, profile, carried, fromFiles] = await Promise.all([
        extractKnownFacts(
          {
            model: deps.helperModel,
            recordUsage: deps.recordUsage,
            log: deps.log,
            now: deps.now,
          },
          {
            tool,
            history: turn.history,
            answers,
            ownerId: turn.owner.current,
            conversationId: turn.conversationId,
            runId: run.id,
          },
        ),
        deps.profileFacts(turn.owner.current).catch(() => []),
        sourceRunId === undefined
          ? Promise.resolve(null)
          : carriedFacts(deps, turn, live, sourceRunId),
        fileFacts(deps, turn, live, turn.files ?? []),
      ]);
      const offers = prefillOffers(
        tool,
        answers,
        facts,
        profile,
        carried,
        fromFiles,
      );
      const card = prefillPart(tool, run.id, prefillOfferTitle(offers), offers);
      return card === null ? firstCard() : [card];
    }
    case "offer": {
      const old = await deps
        .oldAnswers(turn.owner.current, started.from.previousRunId)
        .catch(() => null);
      const rows = old?.ok ? old.value : [];
      const sourceOf = new Map(rows.map((r) => [r.questionId, r.source]));
      const facts = usableFacts(tool, answers, rows).map((f) => ({
        ...f,
        source: sourceOf.get(f.questionId) ?? "chat",
      }));
      const card = prefillPart(tool, run.id, PREFILL_TITLES.lastRun, facts);
      return card === null ? firstCard() : [card];
    }
    case "copy": {
      // The client restarted to change an answer: open that card if the model named it.
      const asked =
        shown?.runId === run.id
          ? visibleQuestions(tool, answers).find(
              (q) => q.id === shown.questionId,
            )
          : undefined;
      // Every answer was copied, so there may be no open card: start from the first.
      const question =
        asked ??
        openQuestion(tool, answers, null) ??
        visibleQuestions(tool, answers)[0];
      return question === undefined
        ? []
        : [questionPart(tool, run.id, answers, question)];
    }
    default: {
      const unreachable: never = started.from;
      return unreachable;
    }
  }
};

/**
 * The card the turn ends with (spec 0006, "AI turn", AC-8), in this order: a run started
 * this turn shows its prefill or first card; a typed answer that finished the run
 * completes it; otherwise, unless an approval is pending, the reopened card, the next
 * card after a typed answer, or the open card again (also after a resume).
 */
export const partsAfterStream = async (
  deps: AiTurnDeps,
  turn: {
    readonly conversationId: string;
    readonly owner: OwnerBox;
    readonly history: readonly SavedMessage[];
    readonly events: readonly ToolEvent[];
    readonly approvalPending: boolean;
    /** The chat's ready files (spec 0019). */
    readonly files?: readonly ReadyFile[];
    /** Files read this turn: during a run they may answer its questions (AC-5). */
    readonly freshFileIds?: readonly string[];
  },
): Promise<readonly ServerPart[]> => {
  const started = lastOf(turn.events, "started");
  const saved = lastOf(turn.events, "saved");
  const shown = lastOf(turn.events, "show");
  if (!started && !saved?.complete && turn.approvalPending) return [];

  const live = liveOf(
    deps,
    await deps.getActive(turn.owner.current, turn.conversationId),
  );
  if (live === null) return [];
  const { run, tool, answers } = live;

  if (started?.runId === run.id)
    return startedParts(deps, turn, live, started, shown);
  if (saved?.complete && saved.runId === run.id)
    return completeRun(deps, turn.conversationId, turn.owner, { run, tool });
  if (turn.approvalPending) return [];

  // A file sent during the run: its answers to the questions still open, on the
  // prefill card (spec 0019, AC-5). With none, the usual card below.
  const fresh = new Set(turn.freshFileIds ?? []);
  if (fresh.size > 0 && !saved) {
    const facts = await fileFacts(
      deps,
      turn,
      live,
      (turn.files ?? []).filter((f) => fresh.has(f.id)),
    );
    const offers = prefillOffers(tool, answers, [], [], null, facts);
    const card = prefillPart(tool, run.id, prefillOfferTitle(offers), offers);
    if (card !== null) return [card];
  }

  if (shown?.runId === run.id) {
    const question = tool.questions.find((q) => q.id === shown.questionId);
    const visible = openQuestion(tool, answers, shown.questionId);
    if (question && visible?.id === question.id)
      return [questionPart(tool, run.id, answers, question)];
  }
  if (saved?.runId === run.id) {
    const next = afterSave(tool, answers);
    return next.kind === "card"
      ? [questionPart(tool, run.id, answers, next.question)]
      : completeRun(deps, turn.conversationId, turn.owner, { run, tool });
  }
  const open = openQuestion(
    tool,
    answers,
    latestShownQuestion(turn.history, run.id),
  );
  return open === null ? [] : [questionPart(tool, run.id, answers, open)];
};

/**
 * The card for a guest's run a limit refused this turn (spec 0008, AC-2, AC-4): the
 * daily runs or the spend cap. It is saved with the reply, like any card. Pure.
 */
export const refusedParts = (
  events: readonly ToolEvent[],
): readonly ServerPart[] => {
  const refused = lastOf(events, "refused");
  return refused === undefined
    ? []
    : [{ type: "data-error", data: { kind: refused.reason, retry: false } }];
};

// ---------------------------------------------------------------------------
// The turn
// ---------------------------------------------------------------------------

/**
 * The text a failed tool call is saved with: the same text the model received (the AI
 * SDK's `error.toString()`), so the next turn replays an identical, non empty tool
 * result. Anthropic rejects an empty error result, and with thinking it also rejects a
 * changed one, either way on every later turn. Stream errors never get here: the loop
 * below drops them and shows the try again card.
 */
export const toolErrorText = (error: unknown): string => {
  if (error == null) return "unknown error";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.toString();
  return JSON.stringify(error);
};

const writeParts = (
  writer: { write: (chunk: UIMessageChunk) => void },
  parts: readonly ServerPart[],
  newId: () => string,
) => {
  for (const part of parts) {
    if (part.type === "text") {
      const id = newId();
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: part.text });
      writer.write({ type: "text-end", id });
    } else {
      writer.write({ type: part.type, data: part.data });
    }
  }
};

/** One step's usage, as `onStepEnd` reports it. */
type StepUsage = {
  readonly usage: {
    readonly inputTokens?: number | undefined;
    readonly outputTokens?: number | undefined;
    readonly inputTokenDetails?:
      | {
          readonly cacheReadTokens?: number | undefined;
          readonly cacheWriteTokens?: number | undefined;
        }
      | undefined;
  };
  readonly response: { readonly modelId: string };
};

/**
 * The turn's totals from its steps (spec 0007, step 6). A missing count is 0; `model`
 * is the last step's response model. Null when no step ran. Pure.
 */
export const sumUsage = (steps: readonly StepUsage[]): ChatUsage | null => {
  const last = steps.at(-1);
  if (last === undefined) return null;
  const n = (v: number | undefined) =>
    v !== undefined && Number.isFinite(v) && v > 0 ? v : 0;
  return steps.reduce<ChatUsage>(
    (total, step) => ({
      model: total.model,
      inputTokens: total.inputTokens + n(step.usage.inputTokens),
      outputTokens: total.outputTokens + n(step.usage.outputTokens),
      cacheReadTokens:
        total.cacheReadTokens +
        n(step.usage.inputTokenDetails?.cacheReadTokens),
      cacheWriteTokens:
        total.cacheWriteTokens +
        n(step.usage.inputTokenDetails?.cacheWriteTokens),
    }),
    {
      model: last.response.modelId,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    },
  );
};

const NO_USAGE: Promise<ChatUsage | null> = Promise.resolve(null);
const FAILED: Promise<boolean> = Promise.resolve(true);
const NOT_FAILED: Promise<boolean> = Promise.resolve(false);

/**
 * Builds `TurnDeps.aiTurn`. The stream holds no start or finish chunk (#7 wraps it).
 * `usage` settles when the stream's work ends, however it ends.
 */
export const createAiTurn =
  (deps: AiTurnDeps) =>
  async (ctx: AiTurnContext): Promise<AiTurnResult> => {
    const started = deps.now();
    // The chat, the reports in other chats and the profile, side by side (spec 0014,
    // AC-4). A failed side read only leaves its lines out of the note.
    const [chat, elsewhere, profile, readyBefore, retryIds, fileRows] =
      await Promise.all([
        deps.openChat(ctx.ownerId, ctx.conversationId),
        deps
          .recentReports(ctx.ownerId, ctx.conversationId, OTHER_REPORTS_IN_NOTE)
          .catch(() => []),
        deps.profileFacts(ctx.ownerId).catch(() => []),
        // The chat's files (spec 0019); a failed read only leaves them out.
        deps
          .readyFiles(ctx.ownerId, ctx.conversationId)
          .catch((): readonly ReadyFile[] => []),
        ctx.turn.kind === "text"
          ? deps
              .retryFiles(ctx.ownerId, ctx.conversationId)
              .catch((): readonly string[] => [])
          : Promise.resolve<readonly string[]>([]),
        deps
          .chatFiles(ctx.ownerId, ctx.conversationId)
          .catch((): readonly FileMeta[] => []),
      ]);
    if (!chat.ok)
      return {
        stream: partsStream([AI_ERROR], deps.newId),
        usage: NO_USAGE,
        failed: FAILED,
      };
    const history = chat.value.messages;

    if (
      ctx.turn.kind === "approval" &&
      pendingApprovals(history, ctx.turn.responses).length === 0
    )
      return {
        stream: partsStream(
          [{ type: "text", text: AI_REPLIES.approvalExpired }],
          deps.newId,
        ),
        usage: NO_USAGE,
        failed: NOT_FAILED,
      };

    const noteFor = (read: ActiveRead) => {
      const active = read.active;
      const tool = active === null ? null : deps.getTool(active.run.toolId);
      return runStateMessage(
        buildRunState({
          getTool: deps.getTool,
          active:
            active === null
              ? null
              : {
                  runId: active.run.id,
                  toolId: active.run.toolId,
                  toolVersion: active.run.toolVersion,
                  answers: tool?.ok
                    ? answersFromRows(tool.value, active.answers)
                    : {},
                  latestShownId: latestShownQuestion(history, active.run.id),
                },
          paused: read.paused.map((r) => ({ runId: r.id, toolId: r.toolId })),
          runs: chat.value.runs.map((r) => ({
            runId: r.run.id,
            toolId: r.run.toolId,
            status: r.run.status,
            reportStatus: r.report?.status ?? null,
          })),
          ...(ctx.freeMessagesLeft === undefined
            ? {}
            : { freeMessagesLeft: ctx.freeMessagesLeft }),
          elsewhere,
          profile,
        }),
      );
    };

    const messages = withHistoryBreakpoint(await toModelMessages(history));
    const owner: OwnerBox = { current: ctx.ownerId };
    // What the tools did this turn; local to this call, read after the stream.
    const events: ToolEvent[] = [];
    const env = {
      deps,
      conversationId: ctx.conversationId,
      owner,
      isGuest: ctx.isGuest,
      ip: ctx.ip,
      chain: chainRequest(history),
      record: (event: ToolEvent) => {
        events.push(event);
      },
      recorded: (): readonly ToolEvent[] => events,
    };
    const model = deps.model();
    // The note as of the last tool event. An approved call runs before the first step
    // and a tool may change the run mid turn, so the note is read again after either.
    const note = { message: noteFor(ctx.active), events: 0 };
    const currentNote = async () => {
      if (events.length !== note.events) {
        note.events = events.length;
        note.message = noteFor(
          await deps.getActive(owner.current, ctx.conversationId),
        );
      }
      return note.message;
    };
    const responded =
      ctx.turn.kind === "approval"
        ? respondedCalls(history, ctx.turn.responses)
        : new Map<string, { toolName: string; input: unknown }>();
    const introduced = new Set<string>();
    // Each finished step's usage, read once the stream's work ends.
    const steps: StepUsage[] = [];
    const settled: {
      resolve: (usage: ChatUsage | null) => void;
      fail: (failed: boolean) => void;
      failed: boolean;
    } = { resolve: () => {}, fail: () => {}, failed: true };
    const usage = new Promise<ChatUsage | null>((resolve) => {
      settled.resolve = resolve;
    });
    const failed = new Promise<boolean>((resolve) => {
      settled.fail = resolve;
    });

    // This message's files first, then earlier ones waiting for a retry.
    const fileIds = [...new Set([...sentFileIds(ctx), ...retryIds])];
    const startTurn = (
      files: readonly ReadyFile[],
      turnStates: readonly FileReadState[],
    ) => {
      const block = fileContextMessage(
        files,
        fileNotes([...history, ctx.message], fileRows, turnStates),
      );
      return streamText({
        model: model.model,
        instructions: INSTRUCTIONS_MESSAGE,
        messages: block === null ? messages : [block, ...messages],
        allowSystemInMessages: true,
        tools: assistantTools(env),
        toolOrder: [...TOOL_ORDER],
        toolApproval: TOOL_APPROVAL,
        experimental_refineToolInput: toolInputRefinement(env),
        prepareStep: async ({ messages: stepMessages, steps: done }) => {
          const current = await currentNote();
          return {
            messages: withNote(
              stepMessages,
              answerOwed(done)
                ? runStateMessage(
                    `${String(current.content)}\n\n${ANSWER_OWED}`,
                  )
                : current,
            ),
          };
        },
        stopWhen: stepCountIs(MAX_STEPS),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        onStepEnd: (step) => {
          steps.push(step);
        },
        providerOptions: {
          anthropic: {
            ...model.providerOptions.anthropic,
            ...(model.refusalFallback ? { fallbacks: "default" } : {}),
          },
        },
      });
    };

    /**
     * Reads the files this message sends before the model call (spec 0019, AC-4): each
     * chip shows "reading" at once (not saved), then its outcome (saved with the reply).
     */
    const readFiles = async (writer: {
      write: (chunk: UIMessageChunk) => void;
    }): Promise<{
      readonly files: readonly ReadyFile[];
      readonly freshIds: readonly string[];
      readonly states: readonly FileReadState[];
    }> => {
      if (fileIds.length === 0)
        return { files: readyBefore, freshIds: [], states: [] };
      for (const fileId of fileIds)
        writer.write({
          type: "data-file-status",
          id: fileId,
          data: { fileId, state: "reading" },
          transient: true,
        });
      const states = await deps
        .readTurnFiles({
          ownerId: ctx.ownerId,
          conversationId: ctx.conversationId,
          messageId: ctx.message.id,
          fileIds,
        })
        .catch((): readonly FileReadState[] => []);
      for (const state of states)
        writer.write({
          type: "data-file-status",
          id: state.fileId,
          data: state,
        });
      const freshIds = states
        .filter((s) => s.state === "ready")
        .map((s) => s.fileId);
      const files =
        freshIds.length > 0
          ? await deps
              .readyFiles(ctx.ownerId, ctx.conversationId)
              .catch(() => readyBefore)
          : readyBefore;
      return { files, freshIds, states };
    };

    const writeTurn = async (writer: {
      write: (chunk: UIMessageChunk) => void;
    }) => {
      const read = await readFiles(writer);
      const result = startTurn(read.files, read.states);
      const seen = { approvalPending: false, failed: false };
      for await (const chunk of result.toUIMessageStream({
        sendStart: false,
        sendFinish: false,
        onError: toolErrorText,
      })) {
        if (chunk.type === "error") {
          seen.failed = true;
          continue;
        }
        if (chunk.type === "tool-approval-request") seen.approvalPending = true;
        if ("toolCallId" in chunk) {
          const call = responded.get(chunk.toolCallId);
          if (call && !introduced.has(chunk.toolCallId))
            writer.write({
              type: "tool-input-available",
              toolCallId: chunk.toolCallId,
              toolName: call.toolName,
              input: call.input,
            });
          introduced.add(chunk.toolCallId);
        }
        if (
          chunk.type === "tool-input-available" &&
          chunk.toolName === "startRun"
        ) {
          const toolId = (chunk.input as { toolId?: unknown }).toolId;
          deps.log("assistant_route", {
            toolId: typeof toolId === "string" ? toolId : null,
          });
        }
        writer.write(chunk);
      }

      const finish = seen.failed
        ? null
        : await Promise.resolve(result.finishReason).catch(() => null);
      const steps = await Promise.resolve(result.steps)
        .then((s) => s.length)
        .catch(() => 0);
      // The AI call finished (a refusal included); `finish` null means it failed.
      settled.failed = finish === null;
      if (finish === "content-filter")
        deps.log("assistant_refusal", { conversationId: ctx.conversationId });
      const parts =
        finish === null
          ? [AI_ERROR]
          : finish === "content-filter"
            ? [REFUSAL]
            : await partsAfterStream(deps, {
                conversationId: ctx.conversationId,
                owner,
                history,
                events,
                approvalPending: seen.approvalPending,
                files: read.files,
                freshFileIds: read.freshIds,
              }).catch(() => [AI_ERROR]);
      writeParts(writer, [...parts, ...refusedParts(events)], deps.newId);
      deps.log("assistant_turn", {
        path: "ai_done",
        conversationId: ctx.conversationId,
        steps,
        approvalPending: seen.approvalPending,
        ms: deps.now() - started,
      });
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        try {
          await writeTurn(writer);
        } finally {
          settled.resolve(sumUsage(steps));
          settled.fail(settled.failed);
        }
      },
    });

    return { stream, usage, failed };
  };
