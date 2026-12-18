"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { leadStatuses, type LeadStatus } from "@/db/queries/lead-filters";
import { leadInputSchema, leadStatusLabel, NOTE_MAX } from "./lead-format";
import { SELECT_CLASS } from "./select-field";

export type LeadSaveOutcome =
  | { readonly ok: true; readonly changed: boolean }
  | { readonly ok: false; readonly message: string };

type Props = {
  readonly clientId: string;
  readonly email: string;
  readonly status: LeadStatus;
  readonly note: string | null;
  /** The Server Action, passed in so components never import from `src/app`. */
  readonly onSave: (input: unknown) => Promise<LeadSaveOutcome>;
};

/** Set a lead's status and note (spec 0022, AC-14), in a dialog from the lead row. */
export function LeadStatusEditor({
  clientId,
  email,
  status,
  note,
  onSave,
}: Props) {
  const [open, setOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<LeadStatus>(status);
  const [nextNote, setNextNote] = useState(note ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const ids = useId();

  const save = () => {
    const input = { clientId, status: nextStatus, note: nextNote };
    const parsed = leadInputSchema.safeParse(input);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    startTransition(async () => {
      const result = await onSave(input);
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setProblem(null);
      setOpen(false);
      if (result.changed) router.refresh();
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setNextStatus(status);
          setNextNote(note ?? "");
          setProblem(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Update<span className="sr-only"> lead {email}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update lead</DialogTitle>
          <DialogDescription className="break-all">{email}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-status`}>Status</Label>
            <select
              id={`${ids}-status`}
              className={SELECT_CLASS}
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as LeadStatus)}
            >
              {leadStatuses.map((s) => (
                <option key={s} value={s}>
                  {leadStatusLabel[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-note`}>Note</Label>
            <Textarea
              id={`${ids}-note`}
              value={nextNote}
              maxLength={NOTE_MAX}
              onChange={(e) => setNextNote(e.target.value)}
              aria-describedby={`${ids}-hint`}
            />
            <p id={`${ids}-hint`} className="text-sm text-muted-foreground">
              Up to {NOTE_MAX} characters. Only staff see it.
            </p>
          </div>
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
