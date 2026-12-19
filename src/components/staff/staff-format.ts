/**
 * Pure helpers for the staff console (spec 0021). Safe in client and server code.
 */
import { z } from "zod";

export const ADJUST_MAX = 2000;
export const REASON_MIN = 10;
export const REASON_MAX = 500;

/** The credit correction form (AC-5), checked on both sides. */
export const adjustInputSchema = z.object({
  clientId: z.uuid(),
  amount: z.int().refine((n) => n !== 0 && Math.abs(n) <= ADJUST_MAX, {
    message: `Enter between 1 and ${ADJUST_MAX.toLocaleString("en")} credits`,
  }),
  reason: z
    .string()
    .trim()
    .min(REASON_MIN, `Write a reason of at least ${REASON_MIN} characters`)
    .max(REASON_MAX, `Keep the reason under ${REASON_MAX} characters`),
  key: z.uuid(),
});

export type AdjustInput = z.infer<typeof adjustInputSchema>;

/** The form's first error message, or null when it is valid. */
export const adjustProblem = (input: unknown): string | null => {
  const parsed = adjustInputSchema.safeParse(input);
  return parsed.success
    ? null
    : (parsed.error.issues[0]?.message ?? "Check the form");
};

/** What the confirm step shows: the balance the client will have (AC-5). */
export const confirmLine = (
  current: { readonly balance: number; readonly held: number } | null,
  starter: number,
  amount: number,
): {
  readonly opensAccount: boolean;
  readonly before: number;
  readonly after: number;
  readonly held: number;
  readonly belowHeld: boolean;
} => {
  const before = current?.balance ?? starter;
  const held = current?.held ?? 0;
  const after = before + amount;
  return {
    opensAccount: current === null,
    before,
    after,
    held,
    belowHeld: after < held,
  };
};

const scoreSchema = z.union([
  z.object({ score: z.number() }),
  z.object({ total: z.number() }),
]);

/** A run's headline score out of 100 (Stellar's `score`, Beacon's `total`), or null. */
export const scoreOf = (scores: unknown): number | null => {
  const parsed = scoreSchema.safeParse(scores);
  if (!parsed.success) return null;
  return Math.round(
    "score" in parsed.data ? parsed.data.score : parsed.data.total,
  );
};

const toDate = (timestamp: string): Date =>
  new Date(timestamp.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));

/** `2026-12-15 10:04:05.123+00` (or ISO) as `15 Dec 2026`, in Lagos time. */
export const formatDay = (timestamp: string | null): string => {
  if (timestamp === null) return "None";
  const date = toDate(timestamp);
  return Number.isNaN(date.getTime())
    ? timestamp
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      });
};

/** The same timestamp as `11:04`, in Lagos time, so it matches `formatDay`. */
export const formatTime = (timestamp: string): string => {
  const date = toDate(timestamp);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "Africa/Lagos",
      });
};

/** Kobo as naira, `₦12,500`. */
export const formatNaira = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString("en", { maximumFractionDigits: 2 })}`;

/** `+100` or `-25`. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

const STATUS_TONE: Readonly<
  Record<string, "neutral" | "blue" | "good" | "caution" | "risk">
> = {
  completed: "good",
  succeeded: "good",
  booked: "good",
  ready: "good",
  in_progress: "blue",
  pending: "blue",
  generating: "blue",
  partial: "blue",
  offered: "blue",
  paused: "caution",
  failed: "risk",
  abandoned: "neutral",
  canceled: "neutral",
};

/** A run, report, payment or call status as a pill: its tone and its words. */
export const statusPill = (
  status: string,
): {
  readonly tone: "neutral" | "blue" | "good" | "caution" | "risk";
  readonly label: string;
} => {
  const words = status.replaceAll("_", " ");
  return {
    tone: STATUS_TONE[status] ?? "neutral",
    label: words.charAt(0).toUpperCase() + words.slice(1),
  };
};
