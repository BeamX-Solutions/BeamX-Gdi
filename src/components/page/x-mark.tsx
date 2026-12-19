import { cn } from "@/lib/utils";

/**
 * Two crossed rounded bars, the shape of the BeamX X, as a faint watermark on a brand
 * panel (the Hub look). Decoration only. Place it inside a `relative overflow-hidden` box.
 */
export function XMark({ className }: { readonly className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute -right-24 -bottom-24 size-80 opacity-10",
        className,
      )}
    >
      <span className="absolute top-1/2 left-0 h-14 w-full -translate-y-1/2 rotate-45 rounded-full bg-on-brand" />
      <span className="absolute top-1/2 left-0 h-14 w-full -translate-y-1/2 -rotate-45 rounded-full bg-on-brand" />
    </div>
  );
}
