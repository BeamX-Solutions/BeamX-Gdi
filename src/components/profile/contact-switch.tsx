"use client";

import { useId, useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";

export const CONTACT_LABEL =
  "BeamX may email me about my reports and a free strategy call";

/**
 * The Contact section on the profile page (spec 0022, AC-18): one switch, on by default,
 * saved at once. A failed save puts the switch back and says so.
 */
export function ContactSwitch({
  allowed,
  onChange,
}: {
  readonly allowed: boolean;
  /** The Server Action, passed in so components never import from `src/app`. */
  readonly onChange: (allow: boolean) => Promise<boolean>;
}) {
  const [on, setOn] = useState(allowed);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useId();

  const change = (next: boolean) => {
    setOn(next);
    startTransition(async () => {
      const saved = await onChange(next).catch(() => false);
      if (saved) {
        setMessage(
          next
            ? "Saved. BeamX may email you."
            : "Saved. BeamX will not email you.",
        );
        return;
      }
      setOn(!next);
      setMessage("Not saved. Try again.");
    });
  };

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground md:p-5">
      <h2 className="font-semibold">Contact</h2>
      <div className="flex items-start justify-between gap-4">
        <label htmlFor={id} className="text-sm">
          {CONTACT_LABEL}
        </label>
        <Switch
          id={id}
          checked={on}
          disabled={pending}
          onCheckedChange={change}
          className="mt-0.5 mr-3.5"
        />
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {message}
      </p>
    </section>
  );
}
