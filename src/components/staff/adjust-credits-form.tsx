"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ADJUST_MAX,
  adjustProblem,
  confirmLine,
  REASON_MIN,
  signed,
} from "./staff-format";

export type AdjustOutcome =
  | {
      readonly ok: true;
      readonly balance: number;
      readonly held: number;
      readonly replayed: boolean;
    }
  | { readonly ok: false; readonly message: string };

type Props = {
  readonly clientId: string;
  readonly account: { readonly balance: number; readonly held: number } | null;
  readonly starterGrant: number;
  /** The Server Action, passed in so components never import from `src/app`. */
  readonly onSubmit: (input: unknown) => Promise<AdjustOutcome>;
};

type Step =
  | { readonly kind: "edit"; readonly problem: string | null }
  | { readonly kind: "confirm" }
  | { readonly kind: "done"; readonly outcome: AdjustOutcome };

/**
 * Add or remove credits with a reason (spec 0021, AC-5): edit, then a confirm step with
 * the new balance and what is on hold, then the result. The key makes a double submit
 * save once (AC-11).
 */
export function AdjustCreditsForm({
  clientId,
  account,
  starterGrant,
  onSubmit,
}: Props) {
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [credits, setCredits] = useState("");
  const [reason, setReason] = useState("");
  // Made on the first Review and kept until a save succeeds, so a double submit
  // (or a retry after a lost response) saves once. Never made during render.
  const [key, setKey] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "edit", problem: null });
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useState(account);
  const router = useRouter();

  const amount = (direction === "add" ? 1 : -1) * Number(credits);
  const input = { clientId, amount, reason, key };
  const line = confirmLine(current, starterGrant, amount);

  const review = () => {
    const k = key ?? crypto.randomUUID();
    setKey(k);
    const problem = adjustProblem({ ...input, key: k });
    setStep(problem ? { kind: "edit", problem } : { kind: "confirm" });
  };

  const save = () =>
    startTransition(async () => {
      const outcome = await onSubmit(input);
      if (outcome.ok) {
        setCurrent({ balance: outcome.balance, held: outcome.held });
        setCredits("");
        setReason("");
        setKey(null);
        // The balance line and the ledger above are server rendered.
        router.refresh();
      }
      setStep({ kind: "done", outcome });
    });

  if (step.kind === "done") {
    const { outcome } = step;
    return (
      <div className="flex flex-col gap-3" role="status">
        <p className="text-sm">
          {outcome.ok
            ? outcome.replayed
              ? `Already saved. The balance is ${outcome.balance} (${outcome.held} on hold).`
              : `Saved. The balance is now ${outcome.balance} (${outcome.held} on hold).`
            : outcome.message}
        </p>
        <Button
          variant="outline"
          className="self-start"
          onClick={() => setStep({ kind: "edit", problem: null })}
        >
          {outcome.ok ? "Make another correction" : "Back to the form"}
        </Button>
      </div>
    );
  }

  if (step.kind === "confirm")
    return (
      <div className="flex flex-col gap-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          {line.opensAccount ? (
            <dd className="col-span-2 text-muted-foreground">
              No credit account yet: one is opened first with the {starterGrant}{" "}
              credit starter grant.
            </dd>
          ) : null}
          <dt className="text-muted-foreground">Change</dt>
          <dd className="tabular-nums">{signed(amount)}</dd>
          <dt className="text-muted-foreground">Balance</dt>
          <dd className="tabular-nums">
            {line.before} to {line.after}
          </dd>
          <dt className="text-muted-foreground">On hold</dt>
          <dd className="tabular-nums">{line.held}</dd>
          <dt className="text-muted-foreground">Reason</dt>
          <dd className="break-words">{reason.trim()}</dd>
        </dl>
        {line.belowHeld ? (
          <p className="text-sm text-destructive">
            This would leave the balance below the {line.held} credits on hold,
            so it will be refused.
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving" : "Save correction"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setStep({ kind: "edit", problem: null })}
            disabled={pending}
          >
            Change
          </Button>
        </div>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        review();
      }}
    >
      <fieldset className="flex gap-4">
        <legend className="sr-only">Add or remove</legend>
        {(["add", "remove"] as const).map((d) => (
          <label key={d} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="direction"
              value={d}
              checked={direction === d}
              onChange={() => setDirection(d)}
              className="size-4 accent-primary"
            />
            {d === "add" ? "Add credits" : "Remove credits"}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="adjust-credits">Credits</Label>
        <Input
          id="adjust-credits"
          inputMode="numeric"
          value={credits}
          onChange={(e) => setCredits(e.target.value.replace(/\D/g, ""))}
          placeholder={`1 to ${ADJUST_MAX}`}
          className="max-w-40"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="adjust-reason">Reason</Label>
        <Textarea
          id="adjust-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={`At least ${REASON_MIN} characters, kept in the audit log`}
        />
      </div>
      {step.problem ? (
        <p className="text-sm text-destructive" role="alert">
          {step.problem}
        </p>
      ) : null}
      <Button type="submit" className="self-start">
        Review
      </Button>
    </form>
  );
}
