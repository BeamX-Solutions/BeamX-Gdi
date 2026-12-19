import { describe, expect, it } from "vitest";
import { hubControl, type HubControlInput } from "./hub-format";

// Spec 0023: what a lead's Hub control shows.

const base: HubControlInput = {
  status: "won",
  contactOff: false,
  link: null,
  connected: true,
  hrefFor: (id) => `https://hub.example.test/team/clients/${id}`,
};

describe("hubControl", () => {
  it("offers the button on a Won lead (covers: AC-1)", () => {
    expect(hubControl(base)).toEqual({ kind: "ready" });
  });

  it.each(["new", "contacted", "call_booked", "not_interested"] as const)(
    "hides it for %s (covers: AC-1)",
    (status) => {
      expect(hubControl({ ...base, status })).toEqual({ kind: "hidden" });
    },
  );

  it("shows it disabled when Hub is not connected (covers: AC-1)", () => {
    expect(hubControl({ ...base, connected: false })).toEqual({
      kind: "disconnected",
    });
  });

  it("hides it when the client turned contact off (covers: AC-2)", () => {
    expect(hubControl({ ...base, contactOff: true })).toEqual({
      kind: "hidden",
    });
  });

  it("shows the pill once sent, whatever the status is now (covers: AC-9)", () => {
    expect(
      hubControl({
        ...base,
        status: "not_interested",
        link: { hubClientId: 12, outcome: "created" },
      }),
    ).toEqual({
      kind: "sent",
      label: "In Hub",
      href: "https://hub.example.test/team/clients/12",
    });
    expect(
      hubControl({
        ...base,
        link: { hubClientId: 3, outcome: "linked" },
        hrefFor: () => null,
      }),
    ).toEqual({ kind: "sent", label: "Linked in Hub", href: null });
  });
});
