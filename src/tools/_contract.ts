/**
 * The tool module contract (spec 0005). Every tool folder describes itself with these
 * types: plain data plus pure functions. Nothing here talks to the AI or the database.
 *
 * Tool folders may import only this file, `tools/_kit/`, `zod` and `@/lib/result`
 * (an ESLint rule enforces it).
 */
import type { z } from "zod";
import type { Result } from "@/lib/result";

// ---------------------------------------------------------------------------
// Questions and answers (moved here from components/answer-cards/types.ts)
// ---------------------------------------------------------------------------

export type Option = { readonly value: string; readonly label: string };

export type QuestionView =
  | {
      readonly kind: "single";
      readonly id: string;
      readonly prompt: string;
      readonly help?: string;
      readonly options: readonly Option[];
    }
  | {
      readonly kind: "multi";
      readonly id: string;
      readonly prompt: string;
      readonly help?: string;
      readonly options: readonly Option[];
      readonly min: number;
      readonly max: number;
    }
  | {
      readonly kind: "scale";
      readonly id: string;
      readonly prompt: string;
      readonly help?: string;
      readonly min: number;
      readonly max: number;
      readonly minLabel: string;
      readonly maxLabel: string;
    }
  | {
      readonly kind: "text";
      readonly id: string;
      readonly prompt: string;
      readonly help?: string;
      readonly input: "text" | "number" | "money";
      readonly placeholder?: string;
      readonly maxLength?: number;
      /** A text answer that may run to several lines: drawn as a text area (spec 0013). */
      readonly multiline?: true;
      /** A text answer the client may skip: a Skip button saves "" (spec 0013). */
      readonly optional?: true;
      readonly minValue?: number;
      readonly maxValue?: number;
    };

/** Where a card sits in its run, shown above it ("Question 4 of 7"). Counts start at 1. */
export type QuestionProgress = {
  readonly area?: {
    readonly index: number;
    readonly total: number;
    readonly name: string;
  };
  readonly question: { readonly index: number; readonly total: number };
};

/** A text card's length limit when the question sets none. */
export const DEFAULT_TEXT_MAX = 200;

export type AnswerValue = string | number | readonly string[];

/** Question id to answer value. */
export type Answers = Readonly<Record<string, AnswerValue>>;

export type ToolQuestion = QuestionView & {
  /** Progress grouping (Luna squares, Beacon categories). */
  readonly area?: string;
  /** Pure. The question is hidden when this returns false. */
  readonly when?: (answers: Answers) => boolean;
  /** An extra rule after the card's own checks. Returns a short reason, or null when fine. */
  readonly refine?: (value: AnswerValue) => string | null;
  /** The profile fact this answer maps to and from (spec 0012). */
  readonly fact?: QuestionFact;
};

/**
 * How a question links to a business profile fact (spec 0012, AC-2). Both functions are
 * pure. `toFact` turns an answer into the canonical fact value, or null to store nothing;
 * `fromFact` turns a stored fact into exactly one valid answer, or null when no single
 * option covers it.
 */
export type QuestionFact = {
  readonly key: string;
  readonly toFact: (answer: AnswerValue) => unknown;
  readonly fromFact: (fact: unknown) => AnswerValue | null;
};

// ---------------------------------------------------------------------------
// Report blocks (the view model drawn by components/report/report-view.tsx)
// ---------------------------------------------------------------------------

export type Verdict = "good" | "caution" | "risk";

export type CategoryBarItem = {
  readonly label: string;
  readonly score: number;
  readonly max: number;
  /** Fills the bar with the verdict color. Without it the bar uses `--primary`. */
  readonly verdict?: Verdict;
};

export type AdvicePriority = "high" | "medium" | "low";

export type AdviceItem = {
  readonly title: string;
  readonly detail?: string;
  readonly priority: AdvicePriority;
};

/** A line of a rich section list: an optional bold lead, then text. */
export type RichLine = { readonly lead?: string; readonly text: string };

/**
 * One part of a rich section (spec 0010). Plain text only: the renderer draws text
 * nodes, never HTML or markdown. `tight` changes only the spacing above the part.
 */
export type RichPart = { readonly tight?: true } & (
  | {
      readonly kind: "paragraph";
      readonly lead?: string;
      readonly text: string;
    }
  | { readonly kind: "note"; readonly text: string }
  | { readonly kind: "label"; readonly text: string }
  | { readonly kind: "subheading"; readonly text: string }
  | { readonly kind: "bullets"; readonly items: readonly RichLine[] }
  | { readonly kind: "numbered"; readonly items: readonly RichLine[] }
  | { readonly kind: "rule" }
);

export type ReportBlock =
  | {
      readonly kind: "score_header";
      readonly title: string;
      readonly score: number;
      readonly max: number;
      readonly verdict: Verdict;
      readonly summary: string;
    }
  | {
      readonly kind: "category_bars";
      readonly title: string;
      readonly items: readonly CategoryBarItem[];
    }
  | {
      readonly kind: "advice_list";
      readonly title: string;
      readonly items: readonly AdviceItem[];
    }
  | {
      readonly kind: "text";
      readonly title: string;
      readonly paragraphs: readonly string[];
    }
  | {
      readonly kind: "bullets";
      readonly title: string;
      readonly items: readonly string[];
    }
  | {
      readonly kind: "timeline";
      readonly title: string;
      readonly steps: readonly {
        readonly label: string;
        readonly items: readonly string[];
      }[];
    }
  | {
      readonly kind: "rich_section";
      readonly title: string;
      readonly parts: readonly RichPart[];
    }
  | {
      readonly kind: "resources";
      readonly title: string;
      readonly items: readonly {
        readonly title: string;
        readonly description: string;
        readonly url: string | null;
      }[];
    };

// ---------------------------------------------------------------------------
// Report phases and modules
// ---------------------------------------------------------------------------

/** Model roles a phase may ask for. The runner maps each to a model id in `assistant/models.ts`. */
/** `report_long` is a faster model for long phases that must fit one call (spec 0013). */
export const modelRoles = ["report", "report_long"] as const;
export type ModelRole = (typeof modelRoles)[number];

export type PromptParts = {
  readonly instructions: string;
  readonly prompt: string;
};

/** Who the report is for, filled by the runner from the run owner (spec 0010). */
export type PhaseClient = {
  /** The account holder's name, or null for a guest or a blank name. */
  readonly firstName: string | null;
};

/** What `buildPrompt` and `check` see. */
export type PhaseContext = {
  /** Visible answers only. */
  readonly answers: Answers;
  /** Parsed by `scoresSchema`. */
  readonly scores: unknown;
  /** Outputs of the phases before this one, by phase key. */
  readonly earlier: Readonly<Record<string, unknown>>;
  readonly client: PhaseClient;
};

export type ReportPhase = {
  /** Top level key in the report content. */
  readonly key: string;
  /** The skeleton step label, in plain words. */
  readonly label: string;
  readonly modelRole: ModelRole;
  /** Capped by the runner's global ceiling. */
  readonly maxOutputTokens: number;
  /** Per AI call. */
  readonly timeoutMs: number;
  /** What this phase must return. */
  readonly output: z.ZodType;
  readonly buildPrompt: (ctx: PhaseContext) => PromptParts;
  /**
   * Optional and pure: problems with an output that passed `output`, as short lines.
   * An empty list accepts it. The runner calls it only with the value its own schema
   * parse produced, and treats problems like schema problems (one repair call).
   */
  readonly check?: (output: unknown, ctx: PhaseContext) => readonly string[];
};

export type ViewInput = {
  readonly scores: unknown;
  readonly content: unknown;
  readonly answers: Answers;
};

/** The read side of one tool version. */
export type ToolReader = {
  readonly questions: readonly ToolQuestion[];
  readonly scoresSchema: z.ZodType;
  readonly contentSchema: z.ZodType;
  readonly toView: (input: ViewInput) => readonly ReportBlock[];
};

export type ScoreError = {
  readonly code: "incomplete";
  readonly missing: readonly string[];
};

/**
 * The tool to suggest once this tool's report is ready (spec 0020, AC-1). `fact` reads
 * one result from the stored scores (already parsed); null when it has none to give.
 */
export type NextStep<S = unknown> = {
  readonly toolId: string;
  readonly pitch: string;
  readonly fact: (scores: S) => string | null;
};

export type ToolModule = ToolReader & {
  /** Stored as `tool_run.tool_id`. Never changes. */
  readonly id: string;
  /** Stored as `tool_run.tool_version`. */
  readonly version: string;
  /** Shown to clients. */
  readonly name: string;
  /** One line for clients. */
  readonly summary: string;
  /** One sentence for the model, used for routing (#6). */
  readonly whenToUse: string;
  /** Positive integer credits (spec 0004). */
  readonly creditPrice: number;
  readonly score: (answers: Answers) => Result<unknown, ScoreError>;
  /** At least one. */
  readonly phases: readonly ReportPhase[];
  /** Frozen read sides of older versions, by version. */
  readonly readers?: Readonly<Record<string, ToolReader>>;
  /**
   * Pure. Blocks shown while the report is not ready yet, from the scores alone
   * (spec 0011). They must equal the first blocks of `toView` for the same scores.
   * Receives scores already parsed by `scoresSchema`.
   */
  readonly toPreview?: (scores: unknown) => readonly ReportBlock[];
  /**
   * 1 runs one phase per report call and saves the report as `partial` between calls
   * (spec 0013); absent runs every phase in one call.
   */
  readonly phasesPerCall?: 1;
  readonly nextStep?: NextStep;
};

// ---------------------------------------------------------------------------
// Typed definitions, erased by defineTool / defineReader
// ---------------------------------------------------------------------------

export type TypedPhaseContext<S> = Omit<PhaseContext, "scores"> & {
  readonly scores: S;
};

/** A phase with typed scores `S` and a typed output `O`. */
export type TypedPhase<S, O = unknown> = Omit<
  ReportPhase,
  "buildPrompt" | "check" | "output"
> & {
  readonly output: z.ZodType<O>;
  readonly buildPrompt: (ctx: TypedPhaseContext<S>) => PromptParts;
  /**
   * Method syntax on purpose: it lets a phase with a typed output sit in a tool's
   * phase list (`TypedPhase<S>`). `defineTool` passes it only a value parsed by
   * `output`.
   */
  check?(output: O, ctx: TypedPhaseContext<S>): readonly string[];
};

export type TypedReader<S, C> = {
  readonly questions: readonly ToolQuestion[];
  readonly scoresSchema: z.ZodType<S>;
  readonly contentSchema: z.ZodType<C>;
  readonly toView: (input: {
    readonly scores: S;
    readonly content: C;
    readonly answers: Answers;
  }) => readonly ReportBlock[];
};

export type TypedTool<S, C> = TypedReader<S, C> & {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly summary: string;
  readonly whenToUse: string;
  readonly creditPrice: number;
  readonly score: (answers: Answers) => Result<S, ScoreError>;
  readonly phases: readonly [TypedPhase<S>, ...TypedPhase<S>[]];
  readonly readers?: Readonly<Record<string, ToolReader>>;
  readonly toPreview?: (scores: S) => readonly ReportBlock[];
  readonly phasesPerCall?: 1;
  readonly nextStep?: NextStep<S>;
};

/**
 * Thrown only on a programming error: a caller handed a reader data it did not parse
 * with that reader's schemas first. Callers parse stored data before calling `toView`
 * or `buildPrompt`, and turn a failed parse into `stored_data_invalid`.
 */
const unparsed = (what: string, error: z.ZodError): never => {
  throw new Error(`${what} was not parsed with the tool's schema first`, {
    cause: error,
  });
};

const parseWith = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  what: string,
): T => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : unparsed(what, parsed.error);
};

/** Erases a typed reader into the uniform `ToolReader` the registry holds. */
export const defineReader = <S, C>(def: TypedReader<S, C>): ToolReader => ({
  questions: def.questions,
  scoresSchema: def.scoresSchema,
  contentSchema: def.contentSchema,
  toView: (input) =>
    def.toView({
      scores: parseWith(def.scoresSchema, input.scores, "scores"),
      content: parseWith(def.contentSchema, input.content, "content"),
      answers: input.answers,
    }),
});

/**
 * Takes a typed module (scores type `S`, content type `C`) and returns the erased
 * `ToolModule`, so each tool is fully typed inside its folder and the registry holds
 * one uniform type.
 */
export const defineTool = <S, C>(def: TypedTool<S, C>): ToolModule => ({
  ...defineReader(def),
  id: def.id,
  version: def.version,
  name: def.name,
  summary: def.summary,
  whenToUse: def.whenToUse,
  creditPrice: def.creditPrice,
  score: def.score,
  phases: def.phases.map((phase): ReportPhase => {
    const typed = (ctx: PhaseContext): TypedPhaseContext<S> => ({
      answers: ctx.answers,
      scores: parseWith(def.scoresSchema, ctx.scores, "scores"),
      earlier: ctx.earlier,
      client: ctx.client,
    });
    const { check, ...rest } = phase;
    return {
      ...rest,
      buildPrompt: (ctx) => phase.buildPrompt(typed(ctx)),
      ...(check
        ? {
            check: (output: unknown, ctx: PhaseContext) =>
              check(parseWith(phase.output, output, "output"), typed(ctx)),
          }
        : {}),
    };
  }),
  ...(def.readers ? { readers: def.readers } : {}),
  ...(def.phasesPerCall ? { phasesPerCall: def.phasesPerCall } : {}),
  ...(def.toPreview
    ? {
        toPreview: (scores: unknown) =>
          def.toPreview?.(parseWith(def.scoresSchema, scores, "scores")) ?? [],
      }
    : {}),
  ...(def.nextStep
    ? {
        nextStep: {
          toolId: def.nextStep.toolId,
          pitch: def.nextStep.pitch,
          // Stored scores that no longer parse give no fact; the card still shows.
          fact: (scores: unknown) => {
            const parsed = def.scoresSchema.safeParse(scores);
            return parsed.success
              ? (def.nextStep?.fact(parsed.data) ?? null)
              : null;
          },
        },
      }
    : {}),
});
