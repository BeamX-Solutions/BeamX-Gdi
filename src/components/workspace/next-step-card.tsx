"use client";

import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import type { NextStepPayload } from "@/components/report/report-payload";
import { Button } from "@/components/ui/button";

type NextStepCardProps = {
  readonly step: NextStepPayload;
  /** Sends the tap (text plus the chain part); the server answers with the price card. */
  readonly onStart: () => void;
  readonly disabled?: boolean;
};

/** The link to a plan made after this report, in its own chat (spec 0020, AC-7). */
const existingCopy = (status: "completed" | "open") =>
  status === "completed"
    ? { text: "You already have a marketing plan.", link: "Open your plan" }
    : { text: "You started a marketing plan.", link: "Continue your plan" };

/**
 * The next step under a ready Stellar or Beacon report (spec 0020, AC-1, AC-7): the next
 * tool, why it fits, and its price. Starting it goes through the usual approval card.
 */
export function NextStepCard({
  step,
  onStart,
  disabled = false,
}: NextStepCardProps) {
  const titleId = useId();
  const existing = step.existing;
  const href =
    existing?.conversationId != null ? `/c/${existing.conversationId}` : null;
  const copy = existing ? existingCopy(existing.status) : null;
  return (
    <section
      aria-labelledby={titleId}
      className="flex w-full min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground md:p-5"
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Next step</p>
        <h3 id={titleId} className="text-base font-medium wrap-anywhere">
          Build your marketing plan with {step.toolName}
        </h3>
      </div>
      <p className="text-sm wrap-anywhere text-muted-foreground">
        {step.sentence}
      </p>
      {copy && href ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">{copy.text}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild>
              <Link href={href}>
                {copy.link}
                <ArrowRightIcon aria-hidden />
              </Link>
            </Button>
            <Button
              variant="ghost"
              onClick={onStart}
              disabled={disabled}
              className="text-muted-foreground"
            >
              Make a new one
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onStart} disabled={disabled}>
            Start {step.toolName}
            <ArrowRightIcon aria-hidden />
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {step.price} credits
          </span>
        </div>
      )}
    </section>
  );
}
