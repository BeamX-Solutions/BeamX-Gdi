"use client";

import { FileTextIcon, LoaderCircleIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  chipFailed,
  fileStateLabel,
  formatSize,
  type ChipState,
} from "./file-copy";

export type FileChip = {
  readonly fileId: string;
  readonly name: string;
  readonly size: number;
  readonly state: ChipState;
  readonly reason?: "too_many_pages" | "password_protected" | "unreadable";
};

/**
 * The files a user message carried, as a right aligned row of chips (spec 0019, AC-1,
 * AC-15). The name opens the file; Remove deletes it from the chat.
 */
export function FileChips({
  files,
  onRemove,
}: {
  readonly files: readonly FileChip[];
  readonly onRemove?: (fileId: string) => void;
}) {
  return (
    <ul
      aria-label="Attached files"
      className="flex max-w-[85%] flex-wrap justify-end gap-2 self-end"
    >
      {files.map((file) => {
        const gone = file.state === "missing";
        return (
          <li
            key={file.fileId}
            className="flex max-w-full min-w-0 items-center gap-2 rounded-lg border bg-card py-2 pr-1.5 pl-3"
          >
            {file.state === "reading" ? (
              <LoaderCircleIcon
                aria-hidden
                className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
              />
            ) : (
              <FileTextIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            )}
            <span className="flex min-w-0 flex-col">
              {gone ? (
                <span className="truncate text-sm font-medium text-muted-foreground line-through">
                  {file.name}
                </span>
              ) : (
                <a
                  href={`/api/files/${file.fileId}`}
                  className="truncate rounded-sm text-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {file.name}
                </a>
              )}
              <span
                className={cn(
                  "text-xs tabular-nums",
                  chipFailed(file.state)
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              >
                {gone
                  ? fileStateLabel(file.state)
                  : `${formatSize(file.size)} · ${fileStateLabel(file.state, file.reason)}`}
              </span>
            </span>
            {onRemove && !gone && file.state !== "reading" ? (
              <button
                type="button"
                onClick={() => onRemove(file.fileId)}
                aria-label={`Remove ${file.name}`}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon aria-hidden className="size-4" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
