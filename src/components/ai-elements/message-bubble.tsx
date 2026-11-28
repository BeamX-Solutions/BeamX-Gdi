import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// No "use client": these are plain markup, so a server page (the landing preview, spec
// 0018) can draw real chat bubbles without shipping the markdown renderer.

type MessageProps = HTMLAttributes<HTMLDivElement> & {
  readonly from: "user" | "assistant";
};

/** One chat turn. The user's turn sits on the right in a royal blue bubble. */
export function Message({ className, from, ...props }: MessageProps) {
  return (
    <div
      data-from={from}
      className={cn(
        "group flex w-full min-w-0 flex-col gap-1",
        from === "user" ? "is-user items-end" : "is-assistant items-start",
        className,
      )}
      {...props}
    />
  );
}

/** The bubble. Assistant text is on the muted surface; the user's is on `--primary`. */
export function MessageContent({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl px-4 py-2.5 text-base wrap-anywhere",
        "group-[.is-user]:max-w-[85%] group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground",
        "group-[.is-assistant]:max-w-full group-[.is-assistant]:bg-muted group-[.is-assistant]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}
