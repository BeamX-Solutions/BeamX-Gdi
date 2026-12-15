"use client";

import {
  ArrowUpIcon,
  FileTextIcon,
  LoaderCircleIcon,
  PaperclipIcon,
  XIcon,
} from "lucide-react";
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { SIGN_UP_LABEL } from "@/components/auth/auth-copy";
import { useAuthOpen } from "@/components/auth/auth-open-context";
import { sentFiles, uploading } from "@/components/files/attachments";
import type { AttachmentsState } from "@/components/files/use-attachments";
import { PolicyNotice } from "@/components/legal/policy-notice";
import { ACCEPT_ATTRIBUTE } from "@/files/rules";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  canSend,
  counterText,
  DEFAULT_MAX_LENGTH,
  enterShouldSend,
  showCounter,
} from "./composer-rules";

export type ComposerHandle = {
  readonly focus: () => void;
  /** Puts text back in the box and focuses it (a refused message's "Got it"). */
  readonly restore: (text: string) => void;
  /** Files dropped on the chat (spec 0019, AC-1, AC-2): same checks as the paperclip. */
  readonly attachFiles: (files: readonly File[]) => void;
};

type ComposerProps = {
  /** Called with the trimmed text. What it means (an answer, a side question) is the caller's call. */
  readonly onSend: (text: string) => void;
  /** Small helper text above the field, like "Or type your answer". */
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly maxLength?: number;
  /** Lets the parent move focus here, for example after an answer card is answered. */
  readonly ref?: Ref<ComposerHandle>;
  /**
   * Files (spec 0019). With `guest`, the paperclip shows the sign up prompt instead
   * (AC-2). Left out, the composer has no paperclip.
   */
  readonly attach?: {
    readonly state: AttachmentsState;
    readonly guest: boolean;
  };
};

/** The copy a guest sees on the paperclip (spec 0019, AC-2). */
export const GUEST_ATTACH_PROMPT = "Create a free account to attach files";

/**
 * The message box. Grows with its text up to 6 lines; Enter sends on desktop and adds a
 * line on touch screens; Send is off for empty or over long text (AC-7). Text is 16px so
 * phones do not zoom in. It pads for the phone's safe area. The small print under it links
 * the policies (spec 0017, AC-4).
 */
export function Composer({
  onSend,
  hint,
  disabled = false,
  maxLength = DEFAULT_MAX_LENGTH,
  ref,
  attach,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [guestPrompt, setGuestPrompt] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const auth = useAuthOpen();
  const files = attach?.state.items ?? [];
  const notice = attach?.state.notice ?? null;
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => localRef.current?.focus(),
      restore: (value: string) => {
        setText(value);
        localRef.current?.focus();
      },
      attachFiles: (dropped: readonly File[]) => {
        if (!attach || disabled) return;
        if (attach.guest) setGuestPrompt(true);
        else attach.state.pick(dropped);
      },
    }),
    [attach, disabled],
  );
  const hintId = useId();
  const counterId = useId();

  // Auto grow: reset, then fit the content. `max-h-40` (6 lines of 24px plus padding) caps it.
  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const withFiles = sentFiles(files).length > 0;
  const sendable =
    !disabled &&
    !uploading(files) &&
    (canSend(text, maxLength) || (withFiles && text.length <= maxLength));
  const counting = showCounter(text, maxLength);
  const overLimit = text.length > maxLength;

  function send() {
    if (!sendable) return;
    onSend(text.trim());
    setText("");
    setGuestPrompt(false);
  }

  function openPicker() {
    if (!attach) return;
    if (attach.guest) {
      setGuestPrompt(true);
      return;
    }
    fileInput.current?.click();
  }

  const describedBy =
    [hint ? hintId : null, counting ? counterId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <form
      className="shrink-0 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {hint ? (
        <p id={hintId} className="px-1 pb-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {guestPrompt ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-2 px-1 pb-1.5 text-sm text-muted-foreground"
        >
          {GUEST_ATTACH_PROMPT}
          {auth ? (
            <button
              type="button"
              onClick={() => auth.openAuth("sign-up")}
              className="inline-flex min-h-6 items-center rounded-sm font-medium text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {SIGN_UP_LABEL}
            </button>
          ) : null}
        </p>
      ) : null}
      {notice ? (
        <p
          role="alert"
          className="flex items-center justify-between gap-2 px-1 pb-1.5 text-sm text-destructive"
        >
          {notice}
          <button
            type="button"
            onClick={attach?.state.dismissNotice}
            aria-label="Dismiss"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul
          aria-label="Files to send"
          className="flex flex-wrap gap-2 px-1 pb-1.5"
        >
          {files.map((file) => (
            <li
              key={file.fileId}
              className={cn(
                "flex max-w-full min-w-0 items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-2.5 text-sm",
                file.status === "error" && "border-destructive",
              )}
            >
              {file.status === "uploading" ? (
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
              <span className="truncate text-foreground">{file.name}</span>
              <span className="sr-only">
                {file.status === "uploading"
                  ? "Uploading"
                  : file.status === "error"
                    ? "Upload failed"
                    : "Ready to send"}
              </span>
              <button
                type="button"
                onClick={() => attach?.state.remove(file.fileId)}
                aria-label={`Remove ${file.name}`}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-end gap-2 rounded-xl border bg-card p-1.5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        {attach ? (
          <>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Attach a file"
              disabled={disabled}
              onClick={openPicker}
              className="rounded-lg text-muted-foreground"
            >
              <PaperclipIcon aria-hidden />
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT_ATTRIBUTE}
              tabIndex={-1}
              aria-hidden
              className="sr-only"
              onChange={(event) => {
                attach.state.pick([...(event.target.files ?? [])]);
                // Lets the same file be picked again after a removal.
                event.target.value = "";
              }}
            />
          </>
        ) : null}
        <textarea
          ref={localRef}
          rows={1}
          value={text}
          disabled={disabled}
          aria-label="Message"
          aria-describedby={describedBy}
          aria-invalid={overLimit || undefined}
          placeholder="Message BeamX"
          className="max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground disabled:opacity-50"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            const coarsePointer =
              window.matchMedia("(pointer: coarse)").matches;
            if (
              enterShouldSend({
                key: event.key,
                shiftKey: event.shiftKey,
                isComposing: event.nativeEvent.isComposing,
                coarsePointer,
              })
            ) {
              event.preventDefault();
              send();
            }
          }}
        />
        <Button
          type="submit"
          size="icon"
          disabled={!sendable}
          aria-label="Send"
          variant={sendable ? "default" : "secondary"}
          className="rounded-lg disabled:opacity-100"
        >
          <ArrowUpIcon aria-hidden />
        </Button>
      </div>
      {counting ? (
        <p
          id={counterId}
          className={cn(
            "px-1 pt-1.5 text-right text-base",
            overLimit
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {counterText(text, maxLength)}
        </p>
      ) : null}
      <PolicyNotice
        lead="By chatting you agree to"
        className="px-1 pt-1.5 text-center"
      />
    </form>
  );
}
