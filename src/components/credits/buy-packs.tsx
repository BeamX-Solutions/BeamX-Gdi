"use client";

import { Loader2Icon } from "lucide-react";
import type { Pack } from "@/billing/config";
import { Button } from "@/components/ui/button";
import { useBuy, type BuyCredits } from "./buy";
import {
  BUY_PENDING,
  buyLabel,
  checkoutErrorLine,
  credits,
  perCreditLine,
} from "./credit-copy";

/**
 * One Buy button per pack (spec 0004, AC-8, AC-14), used by the short balance card and
 * `/credits`. Tapping one starts the Paystack checkout; while it opens, every button is
 * off. A failure shows one friendly line under the buttons (AC-21). `returnTo` is the
 * chat to land back in after paying.
 */
export function BuyPacks({
  packs,
  buy,
  returnTo,
  layout = "list",
}: {
  readonly packs: readonly Pack[];
  readonly buy: BuyCredits;
  readonly returnTo: string | null;
  /** `cards`: one price card per pack (the credits page); `list`: buttons (the chat). */
  readonly layout?: "list" | "cards";
}) {
  const { pending, error, start } = useBuy(buy, returnTo);
  const errorLine =
    error === null ? null : (
      <p className="text-sm wrap-anywhere text-destructive">
        {checkoutErrorLine(error)}
      </p>
    );
  if (layout === "cards")
    return (
      <div className="flex flex-col gap-3">
        <ul className="grid gap-3 sm:grid-cols-3">
          {packs.map((pack, i) => (
            <li
              key={pack.id}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-xs"
            >
              <div className="flex flex-col gap-1">
                <span className="text-sm text-muted-foreground">
                  {i === packs.length - 1 ? "Best value" : "Pack"}
                </span>
                <span className="text-2xl font-semibold tabular-nums">
                  {credits(pack.credits)}
                </span>
                <span className="text-sm tabular-nums">
                  ₦{pack.priceNgn.toLocaleString("en-NG")}
                  <span className="text-muted-foreground">
                    {" "}
                    · {perCreditLine(pack)}
                  </span>
                </span>
              </div>
              <Button
                variant={i === packs.length - 1 ? "default" : "outline"}
                className="mt-auto w-full"
                disabled={pending !== null}
                aria-busy={pending === pack.id}
                aria-label={pending === pack.id ? undefined : buyLabel(pack)}
                onClick={() => void start(pack.id)}
              >
                {pending === pack.id ? (
                  <>
                    <Loader2Icon
                      className="animate-spin motion-reduce:animate-none"
                      aria-hidden
                    />
                    {BUY_PENDING}
                  </>
                ) : (
                  "Buy"
                )}
              </Button>
            </li>
          ))}
        </ul>
        {errorLine}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {packs.map((pack) => (
          <li key={pack.id}>
            <Button
              variant="outline"
              className="w-full justify-start sm:w-auto"
              disabled={pending !== null}
              aria-busy={pending === pack.id}
              onClick={() => void start(pack.id)}
            >
              {pending === pack.id ? (
                <>
                  <Loader2Icon
                    className="animate-spin motion-reduce:animate-none"
                    aria-hidden
                  />
                  {BUY_PENDING}
                </>
              ) : (
                buyLabel(pack)
              )}
            </Button>
          </li>
        ))}
      </ul>
      {errorLine}
    </div>
  );
}
