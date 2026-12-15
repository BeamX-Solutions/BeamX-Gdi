"use client";

import { AdjustCreditsForm } from "./adjust-credits-form";

const CLIENT = "0193b3a0-0000-7000-8000-000000000001";

/** The staff credit correction on fixture props, for `/design` (spec 0021). */
export function StaffGallery() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Credit correction</h3>
        <div className="rounded-xl border bg-card p-4 text-card-foreground md:p-5">
          <AdjustCreditsForm
            clientId={CLIENT}
            account={{ balance: 180, held: 40 }}
            starterGrant={30}
            onSubmit={async () => ({
              ok: true,
              balance: 280,
              held: 40,
              replayed: false,
            })}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">No credit account yet, refused save</h3>
        <div className="rounded-xl border bg-card p-4 text-card-foreground md:p-5">
          <AdjustCreditsForm
            clientId={CLIENT}
            account={null}
            starterGrant={30}
            onSubmit={async () => ({
              ok: false,
              message:
                "Not saved: 40 credits are on hold, and the balance is 45. Remove at most 5.",
            })}
          />
        </div>
      </div>
    </div>
  );
}
