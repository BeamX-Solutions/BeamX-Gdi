import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The page building blocks shared by the staff console and the client pages (the Hub
 * look): a page head, white panels on the grey page with a title row, stat cards,
 * list rows and dot pills. Server safe, no state.
 */

export function PageHeader({
  title,
  description,
  crumbs,
  actions,
}: {
  readonly title: string;
  readonly description?: ReactNode;
  /** A small trail above the title, like a back link to the list. */
  readonly crumbs?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        {crumbs ? (
          <div className="text-sm text-muted-foreground">{crumbs}</div>
        ) : null}
        <h1 className="text-2xl font-semibold wrap-anywhere">{title}</h1>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
  flush = false,
  id,
}: {
  /** A string becomes the panel heading; any other node (a filter form) fills the row. */
  readonly title?: ReactNode;
  /** A link or control at the right of the title row. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** No body padding: for tables and lists that draw their own rows. */
  readonly flush?: boolean;
  readonly id?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border bg-card text-card-foreground shadow-xs",
        className,
      )}
    >
      {title || action ? (
        <div className="flex min-h-13 items-center justify-between gap-3 border-b px-4 py-2">
          {typeof title === "string" ? (
            <h2 className="text-base font-semibold">{title}</h2>
          ) : (
            title
          )}
          {action}
        </div>
      ) : null}
      <div className={flush ? "min-w-0" : "min-w-0 p-4"}>{children}</div>
    </section>
  );
}

/** The blue link at the right of a panel's title row. */
export function PanelLink({
  href,
  children,
}: {
  readonly href: string;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

export type StatTone = "default" | "primary" | "good" | "caution" | "risk";

const toneText: Readonly<Record<StatTone, string>> = {
  default: "text-foreground",
  primary: "text-primary",
  good: "text-verdict-good-strong",
  caution: "text-verdict-caution-strong",
  risk: "text-verdict-risk-strong",
};

/** One figure in a stat row. Use inside a `<dl>` (`StatGrid`). */
export function StatCard({
  label,
  value,
  note,
  tone = "default",
}: {
  readonly label: string;
  readonly value: string;
  /** The comparison, like "3 in the previous 7 days". */
  readonly note?: string | null;
  readonly tone?: StatTone;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-4 py-3 shadow-xs">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-xl font-semibold tabular-nums md:text-2xl",
          toneText[tone],
        )}
      >
        {value}
      </dd>
      {note ? (
        <dd className="text-xs text-muted-foreground tabular-nums">{note}</dd>
      ) : null}
    </div>
  );
}

export function StatGrid({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]",
        className,
      )}
    >
      {children}
    </dl>
  );
}

export type PillTone = "neutral" | "blue" | "good" | "caution" | "risk";

const pillTone: Readonly<Record<PillTone, string>> = {
  neutral: "bg-secondary text-muted-foreground",
  blue: "bg-accent text-accent-foreground",
  good: "bg-verdict-good-muted text-verdict-good-strong",
  caution: "bg-verdict-caution-muted text-verdict-caution-strong",
  risk: "bg-verdict-risk-muted text-verdict-risk-strong",
};

/** A status pill: a dot plus its text label, so it never relies on color alone. */
export function Pill({
  tone = "neutral",
  children,
  className,
}: {
  readonly tone?: PillTone;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium whitespace-nowrap",
        pillTone[tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** A list inside a flush panel: rows split by hairlines. */
export function RowList({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}) {
  return (
    <ul aria-label={label} className="divide-y">
      {children}
    </ul>
  );
}

/** One row: a bold title with a muted meta line, and things on the right. */
export function Row({
  title,
  meta,
  end,
  children,
}: {
  readonly title: ReactNode;
  readonly meta?: ReactNode;
  readonly end?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="font-medium wrap-anywhere">{title}</div>
          {meta ? (
            <div className="text-sm wrap-anywhere text-muted-foreground">
              {meta}
            </div>
          ) : null}
        </div>
        {end ? (
          <div className="flex flex-wrap items-center gap-3">{end}</div>
        ) : null}
      </div>
      {children}
    </li>
  );
}

/** Calm empty state inside a panel. */
export function EmptyState({ children }: { readonly children: ReactNode }) {
  return (
    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** Table classes for data tables inside a flush panel. */
export const table = {
  wrap: "overflow-x-auto",
  table: "w-full text-sm",
  head: "text-left text-xs text-muted-foreground",
  headRow: "border-b",
  th: "px-4 py-2.5 font-medium whitespace-nowrap",
  thNum: "px-4 py-2.5 text-right font-medium whitespace-nowrap",
  row: "border-b last:border-0",
  cell: "px-4 py-2.5",
  num: "px-4 py-2.5 text-right tabular-nums",
} as const;
