/**
 * What the prefill card offers when a run starts (spec 0006, AC-5; spec 0012, AC-6,
 * AC-7): known facts from the chat plus facts from the business profile. Pure.
 */
import {
  parseAnswer,
  visibleQuestions,
  type Answers,
  type AnswerValue,
  type ToolModule,
} from "@/tools/registry";
import type { FileFact } from "./extract-files";
import type { AnswerSource } from "./parts";

/** A profile fact as the turn reads it (`profile.get`, value unparsed). */
export type ProfileFact = { readonly key: string; readonly value: unknown };

export type PrefillOffer = {
  readonly questionId: string;
  readonly value: AnswerValue;
  readonly source: AnswerSource;
  /** The source run's tool name, on a `run` offer (spec 0020, AC-4). */
  readonly fromTool?: string;
  /** The file a `file` offer came from (spec 0019, AC-5). */
  readonly fileId?: string;
  readonly fromFile?: string;
};

/** Answers carried from the run this one followed (spec 0020), already parsed. */
export type RunFacts = {
  readonly toolName: string;
  readonly facts: readonly {
    readonly questionId: string;
    readonly value: AnswerValue;
  }[];
};

/** The card titles: one source names it; both get a neutral title (AC-7). */
export const PREFILL_OFFER_TITLES = {
  chat: "From our chat",
  profile: "From your profile",
  both: "What I already know",
} as const;

/**
 * Chat, file, profile and earlier run facts for the visible, unanswered questions, in
 * question order. Per question the chat wins, then the client's files (spec 0019: their
 * own current records), then the profile, then the earlier run (spec 0020, AC-5: the
 * client's own words are closer to the truth than an inference from a report). A profile fact is offered only when its question's `fromFact` gives a
 * value that the question accepts.
 */
export const prefillOffers = (
  tool: Pick<ToolModule, "questions">,
  answers: Answers,
  chat: readonly { readonly questionId: string; readonly value: AnswerValue }[],
  profile: readonly ProfileFact[],
  run: RunFacts | null = null,
  files: readonly FileFact[] = [],
): readonly PrefillOffer[] => {
  const fileById = new Map(files.map((f) => [f.questionId, f]));
  const byKey = new Map(profile.map((f) => [f.key, f.value]));
  const chatById = new Map(chat.map((f) => [f.questionId, f.value]));
  const runById = new Map(run?.facts.map((f) => [f.questionId, f.value]));
  const fromProfile = (q: (typeof tool.questions)[number]): PrefillOffer[] => {
    if (q.fact === undefined || !byKey.has(q.fact.key)) return [];
    const value = q.fact.fromFact(byKey.get(q.fact.key));
    if (value === null) return [];
    const parsed = parseAnswer(tool, q.id, value);
    return parsed.ok
      ? [{ questionId: q.id, value: parsed.value, source: "profile" }]
      : [];
  };
  return visibleQuestions(tool, answers).flatMap((q): PrefillOffer[] => {
    if (answers[q.id] !== undefined) return [];
    const fromChat = chatById.get(q.id);
    if (fromChat !== undefined)
      return [{ questionId: q.id, value: fromChat, source: "chat" }];
    const fromFile = fileById.get(q.id);
    if (fromFile !== undefined)
      return [
        {
          questionId: q.id,
          value: fromFile.value,
          source: "file",
          fileId: fromFile.fileId,
          fromFile: fromFile.fileName,
        },
      ];
    const profiled = fromProfile(q);
    if (profiled.length > 0) return profiled;
    const fromRun = runById.get(q.id);
    return fromRun === undefined || run === null
      ? []
      : [
          {
            questionId: q.id,
            value: fromRun,
            source: "run",
            fromTool: run.toolName,
          },
        ];
  });
};

/** The title for these offers (AC-7): one source names it, mixed sources get a neutral one. */
export const prefillOfferTitle = (offers: readonly PrefillOffer[]): string => {
  const sources = new Set(offers.map((o) => o.source));
  if (sources.size > 1) return PREFILL_OFFER_TITLES.both;
  const only = offers[0];
  if (only?.source === "profile") return PREFILL_OFFER_TITLES.profile;
  if (only?.source === "file") {
    const names = new Set(offers.map((o) => o.fromFile));
    return names.size === 1 && only.fromFile !== undefined
      ? `From your file: ${only.fromFile}`
      : "From your files";
  }
  if (only?.source === "run")
    return `From your ${only.fromTool ?? "earlier"} report`;
  return PREFILL_OFFER_TITLES.chat;
};
