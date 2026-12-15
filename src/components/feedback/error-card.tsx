import Link from "next/link";
import {
  CloudAlertIcon,
  GaugeIcon,
  UserRoundPlusIcon,
  WifiOffIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ErrorKind = "ai_error" | "network" | "limit_reached" | "spend_cap";

type ErrorAction =
  | { readonly label: string; readonly onAction: () => void }
  | { readonly label: string; readonly href: string };

type ErrorCardProps = {
  readonly kind: ErrorKind;
  readonly title: string;
  readonly message: string;
  /** Exactly one primary action. */
  readonly action: ErrorAction;
  /** An optional second, outlined action (Got it beside a guest's Sign up, spec 0009). */
  readonly secondaryAction?: {
    readonly label: string;
    readonly onAction: () => void;
  };
};

/** Failures get destructive accents; limits are notices, not errors, so they stay neutral. */
const isFailure = (kind: ErrorKind): boolean =>
  kind === "ai_error" || kind === "network";

const kindIcon: Readonly<Record<ErrorKind, LucideIcon>> = {
  ai_error: CloudAlertIcon,
  network: WifiOffIcon,
  limit_reached: UserRoundPlusIcon,
  spend_cap: GaugeIcon,
};

/**
 * Every expected failure, shown inline in the thread or the report panel. Neutral surface;
 * real failures (`ai_error`, `network`) get destructive accents, limits stay neutral
 * (never verdict colors), a short message, one action (and at most
 * one outlined second action). It is not a
 * live region: the Thread owns the one live region, so the caller sets the thread status
 * when a failure should be spoken.
 */
export function ErrorCard({
  kind,
  title,
  message,
  action,
  secondaryAction,
}: ErrorCardProps) {
  const Icon = kindIcon[kind];
  return (
    <section
      data-error-kind={kind}
      aria-label={title}
      className={cn(
        "flex w-full min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground md:p-5",
        isFailure(kind) && "border-destructive/40",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Icon
          className={cn(
            "mt-0.5 size-5 shrink-0",
            isFailure(kind) ? "text-destructive" : "text-muted-foreground",
          )}
          aria-hidden
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-semibold wrap-anywhere">{title}</p>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {message}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {"href" in action ? (
          <Button asChild>
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : (
          <Button onClick={action.onAction}>{action.label}</Button>
        )}
        {secondaryAction ? (
          <Button variant="outline" onClick={secondaryAction.onAction}>
            {secondaryAction.label}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
