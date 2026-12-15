import Image from "next/image";
import { cn } from "@/lib/utils";

type BrandMarkProps = {
  readonly variant: "logo" | "mark";
  /** `large` is 36px tall, for the landing page header; `default` is 28px. */
  readonly size?: "default" | "large";
  readonly className?: string;
};

/**
 * The BeamX logo (full lockup) or mark (the X alone), 28px tall. The logo PNG has dark blue
 * and ink text, so in the dark theme it sits on a white rounded badge. The mark's blue X
 * vanishes on dark too, so it gets the same badge.
 */
export function BrandMark({
  variant,
  size = "default",
  className,
}: BrandMarkProps) {
  const height = size === "large" ? "h-9 w-auto" : "h-7 w-auto";
  if (variant === "mark") {
    return (
      <span className={cn("rounded-md p-1 dark:bg-logo-badge", className)}>
        <Image
          src="/brand/mark.png"
          alt="BeamX Solutions"
          width={228}
          height={256}
          priority
          className={height}
        />
      </span>
    );
  }
  return (
    <span className={cn("rounded-md px-2 py-1 dark:bg-logo-badge", className)}>
      <Image
        src="/brand/logo.png"
        alt="BeamX Solutions"
        width={640}
        height={292}
        priority
        className={height}
      />
    </span>
  );
}
