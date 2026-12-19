import { chartScale } from "./day-chart-math";

export type ChartDay = {
  readonly day: string;
  readonly label: string;
  readonly value: number;
};

/**
 * Daily bars, oldest on the left, today in full brand blue. A picture only: the table
 * beside it holds the same numbers for screen readers, so the bars are hidden from them.
 */
export function DayChart({
  days,
  format,
}: {
  readonly days: readonly ChartDay[];
  readonly format: (n: number) => string;
}) {
  const { max, heights } = chartScale(days.map((d) => d.value));
  const first = days[0];
  const last = days.at(-1);
  return (
    <figure aria-hidden className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between text-xs text-muted-foreground tabular-nums">
        <span>{format(max)}</span>
      </div>
      <div className="relative h-40 border-b">
        <div className="absolute inset-x-0 top-0 border-t border-dashed" />
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed" />
        <div className="relative flex h-full items-end gap-[2px] md:gap-1">
          {days.map((d, i) => (
            <div
              key={d.day}
              title={`${d.label}: ${format(d.value)}`}
              className={`min-w-0 flex-1 rounded-t-sm ${
                i === days.length - 1 ? "bg-primary" : "bg-primary/40"
              }`}
              style={{ height: `${heights[i] ?? 0}%` }}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{first?.label}</span>
        <span>{last?.label}</span>
      </div>
    </figure>
  );
}
