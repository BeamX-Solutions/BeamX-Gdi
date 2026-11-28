"use client";

import type { ComponentProps } from "react";
import { memo } from "react";
import { Streamdown, type Components } from "streamdown";
import { cn } from "@/lib/utils";

export { Message, MessageContent } from "./message-bubble";

/** Links open in a new tab and never leak the opener or referrer. */
const components: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium wrap-anywhere text-primary underline underline-offset-2"
    >
      {children}
    </a>
  ),
};

type MessageResponseProps = Omit<
  ComponentProps<typeof Streamdown>,
  "plugins" | "components" | "linkSafety" | "controls"
>;

/**
 * Streaming markdown. Code highlighting, diagrams, and math are off (no plugins), the
 * copy and download controls are off, and raw HTML is never rendered, so model output
 * cannot inject script.
 */
export const MessageResponse = memo(
  ({ className, ...props }: MessageResponseProps) => (
    <Streamdown
      className={cn(
        "min-w-0 wrap-anywhere [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
      components={components}
      controls={false}
      linkSafety={{ enabled: false }}
      {...props}
    />
  ),
  (prev, next) =>
    prev.children === next.children && prev.isAnimating === next.isAnimating,
);
MessageResponse.displayName = "MessageResponse";
