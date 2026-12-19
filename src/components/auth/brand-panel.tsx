import { CheckIcon } from "lucide-react";
import { XMark } from "@/components/page/x-mark";
import { BRAND_PANEL } from "./auth-copy";

/**
 * The blue BeamX panel beside the sign in form on desktop (the Hub look): the name, one
 * line on what BeamX does, three points, and a large X drawn faintly behind. Decoration
 * only for the dialog; the form beside it carries the title and description.
 */
export function BrandPanel() {
  return (
    <div className="relative flex flex-col gap-8 overflow-hidden bg-linear-155 from-brand-blue from-0% to-brand-navy to-75% p-8 text-on-brand">
      <XMark />
      <div className="relative flex flex-col leading-tight">
        <span className="text-lg font-semibold">BeamX</span>
        <span className="text-xs tracking-wide opacity-80">
          Business adviser
        </span>
      </div>
      <div className="relative my-auto flex flex-col gap-6">
        <p className="text-2xl leading-tight font-semibold">
          {BRAND_PANEL.headline}
        </p>
        <ul className="flex flex-col gap-4">
          {BRAND_PANEL.points.map((point) => (
            <li key={point} className="flex items-start gap-3 text-sm">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-on-brand/15">
                <CheckIcon className="size-4" aria-hidden />
              </span>
              <span className="pt-0.5">{point}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs opacity-75">
        BeamX Solutions · Lagos, Nigeria
      </p>
    </div>
  );
}
