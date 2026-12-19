"use client";

import { ContactSwitch } from "@/components/profile/contact-switch";
import { AdjustCreditsForm } from "./adjust-credits-form";
import { HubSend } from "./hub-send";
import { LeadStatusEditor } from "./lead-status-editor";

const CLIENT = "0193b3a0-0000-7000-8000-000000000001";

const preview = async () => ({
  ok: true as const,
  preview: {
    name: "Ada Bakery",
    contactName: "Ada Obi",
    contactEmail: "ada@adabakery.ng",
    notes:
      "From BeamX Lens, sent by staff@beamxsolutions.com on 2026-12-19.\nBeacon 42/100, Marketing 30% (2026-12-18)\nStellar 60/100, Yellow (2026-12-10)\nLens client page: https://beam-x-gdi.vercel.app/staff/clients/" +
      CLIENT,
  },
});

/**
 * The staff credit correction (spec 0021), the lead status editor and the client's
 * contact switch (spec 0022) and Send to Hub (spec 0023) on fixture props, for
 * `/design`.
 */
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
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Lead status</h3>
        <div className="rounded-xl border bg-card p-4 text-card-foreground md:p-5">
          <LeadStatusEditor
            clientId={CLIENT}
            email="ada@adabakery.ng"
            status="contacted"
            note="Called on Monday, wants a call after the holidays"
            onSave={async () => ({ ok: true, changed: false })}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Send to Hub</h3>
        <div className="flex flex-col items-start gap-4 rounded-xl border bg-card p-4 text-card-foreground md:p-5">
          <HubSend
            clientId={CLIENT}
            email="ada@adabakery.ng"
            control={{ kind: "ready" }}
            onPreview={preview}
            onSend={async () => ({
              ok: false,
              message: "Hub didn't answer. Nothing was saved. Try again.",
            })}
          />
          <HubSend
            clientId={CLIENT}
            email="ada@adabakery.ng"
            control={{ kind: "disconnected" }}
            onPreview={preview}
            onSend={async () => ({ ok: false, message: "" })}
          />
          <HubSend
            clientId={CLIENT}
            email="ada@adabakery.ng"
            control={{
              kind: "sent",
              label: "In Hub",
              href: "https://hub.beamxsolutions.com/team/clients/12",
            }}
            onPreview={preview}
            onSend={async () => ({ ok: false, message: "" })}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Contact switch (profile page)</h3>
        <ContactSwitch allowed onChange={async () => true} />
      </div>
    </div>
  );
}
