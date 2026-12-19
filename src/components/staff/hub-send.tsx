"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ExternalLinkIcon, SendIcon } from "lucide-react";
import { Pill } from "@/components/page/page-parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  HUB_CONFIRM_LABEL,
  HUB_DISCONNECTED_HINT,
  type HubControl,
} from "./hub-format";

export type HubPreviewOutcome =
  | {
      readonly ok: true;
      readonly preview: {
        readonly name: string;
        readonly contactName: string | null;
        readonly contactEmail: string;
        readonly notes: string;
      };
    }
  | { readonly ok: false; readonly message: string };

export type HubSendOutcome =
  | {
      readonly ok: true;
      readonly pill: { readonly label: string; readonly href: string | null };
    }
  | { readonly ok: false; readonly message: string };

type Props = {
  readonly clientId: string;
  readonly email: string;
  readonly control: HubControl;
  /** The Server Actions, passed in so components never import from `src/app`. */
  readonly onPreview: (input: unknown) => Promise<HubPreviewOutcome>;
  readonly onSend: (input: unknown) => Promise<HubSendOutcome>;
};

/** The In Hub pill, linking to the client in Hub in a new tab (spec 0023, AC-9). */
export function HubPill({
  label,
  href,
}: {
  readonly label: string;
  readonly href: string | null;
}) {
  if (href === null) return <Pill tone="good">{label}</Pill>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-1 rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Pill tone="good">{label}</Pill>
      <ExternalLinkIcon
        aria-hidden
        className="size-3.5 text-muted-foreground"
      />
      <span className="sr-only">(opens Hub in a new tab)</span>
    </a>
  );
}

/**
 * Send a Won lead to Hub (spec 0023, AC-1 to AC-3, AC-9, AC-10): the button, a dialog
 * showing exactly what will be sent with a confirmation box, then the In Hub pill.
 */
export function HubSend({
  clientId,
  email,
  control,
  onPreview,
  onSend,
}: Props) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<HubPreviewOutcome | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<{
    readonly label: string;
    readonly href: string | null;
  } | null>(null);
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();
  const router = useRouter();
  const ids = useId();

  if (sent !== null) return <HubPill label={sent.label} href={sent.href} />;
  switch (control.kind) {
    case "hidden":
      return null;
    case "sent":
      return <HubPill label={control.label} href={control.href} />;
    case "disconnected":
      return (
        <div className="flex flex-col items-start gap-1 md:items-end">
          <Button
            variant="outline"
            size="sm"
            disabled
            aria-describedby={`${ids}-off`}
          >
            <SendIcon aria-hidden />
            Send to Hub
          </Button>
          <span id={`${ids}-off`} className="text-xs text-muted-foreground">
            {HUB_DISCONNECTED_HINT}
          </span>
        </div>
      );
    case "ready":
      break;
    default: {
      const unreachable: never = control;
      return unreachable;
    }
  }

  const load = () => {
    setPreview(null);
    startLoading(async () => {
      setPreview(await onPreview({ clientId }));
    });
  };

  const send = () => {
    startSending(async () => {
      const result = await onSend({ clientId, confirmed });
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setProblem(null);
      setOpen(false);
      setSent(result.pill);
      router.refresh();
    });
  };

  const ready = preview?.ok === true;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setConfirmed(false);
          setProblem(null);
          load();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <SendIcon aria-hidden />
          Send to Hub<span className="sr-only"> {email}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send to Hub</DialogTitle>
          <DialogDescription>
            Hub gets this client and the note below, which only BeamX staff see.
            No email goes to the client.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {loading || preview === null ? (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Getting the details
            </p>
          ) : !preview.ok ? (
            <p role="alert" className="text-sm text-destructive">
              {preview.message}
            </p>
          ) : (
            <dl
              className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm"
              data-testid="hub-preview"
            >
              <dt className="text-muted-foreground">Client</dt>
              <dd className="font-medium break-words">
                {preview.preview.name}
              </dd>
              <dt className="text-muted-foreground">Contact</dt>
              <dd className="break-words">
                {preview.preview.contactName ?? "None"}
              </dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{preview.preview.contactEmail}</dd>
              <dt className="text-muted-foreground">Note</dt>
              <dd className="rounded-md bg-secondary px-3 py-2 text-xs whitespace-pre-line text-muted-foreground">
                {preview.preview.notes}
              </dd>
            </dl>
          )}
          <div className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={`${ids}-ok`}
              checked={confirmed}
              disabled={!ready}
              onCheckedChange={(v) => setConfirmed(v === true)}
            />
            <Label htmlFor={`${ids}-ok`}>{HUB_CONFIRM_LABEL}</Label>
          </div>
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={send} disabled={!ready || !confirmed || sending}>
            {sending ? "Sending" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
