import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HubContext } from "@/db/queries/hub";

// Send to Hub's Server Actions (spec 0023). The reads and the one write statement are
// mocked at the query boundary (checked against a real database in `hub.int.test.ts`),
// and Hub itself at `fetch`.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
  process.env.HUB_URL = "https://hub.example.test";
  process.env.HUB_LENS_SECRET = "s".repeat(40);
  process.env.NEXT_PUBLIC_APP_URL = "https://lens.example.test";
});

const { staffMember, hubContext, recordLink, logEvent } = vi.hoisted(() => ({
  staffMember: vi.fn(),
  hubContext: vi.fn(),
  recordLink: vi.fn(),
  logEvent: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/auth/staff", () => ({ staffMember }));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/db/queries/hub", () => ({ hubContext, recordLink }));
vi.mock("@/db/queries/leads", () => ({}));
vi.mock("@/db/queries/credits", () => ({}));
vi.mock("@/lib/log", () => ({ logEvent }));

const { previewHubSendAction, sendToHubAction } = await import("./actions");

const CLIENT = "0193b6a2-0000-7000-8000-000000000002";

const ctx = (over: Partial<HubContext> = {}): HubContext => ({
  userId: CLIENT,
  email: "ada@adabakery.ng",
  name: "Ada",
  status: "won",
  contactOff: false,
  link: null,
  businessName: "Ada Bakery",
  reports: [],
  ...over,
});

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  staffMember.mockResolvedValue({ id: "s1", email: "boss@beamx.com" });
  hubContext.mockResolvedValue(ctx());
  recordLink.mockResolvedValue({ inserted: true });
  fetchMock.mockResolvedValue(
    Response.json({ clientId: 12, outcome: "created" }, { status: 201 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendToHubAction", () => {
  it("sends, records the link under the staff id and returns the In Hub pill (covers: AC-9)", async () => {
    const result = await sendToHubAction({ clientId: CLIENT, confirmed: true });
    expect(result).toEqual({
      ok: true,
      pill: {
        label: "In Hub",
        href: "https://hub.example.test/team/clients/12",
      },
    });
    expect(recordLink).toHaveBeenCalledWith("s1", CLIENT, 12, "created");
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      lensUserId: CLIENT,
      name: "Ada Bakery",
      contactEmail: "ada@adabakery.ng",
      sentBy: "boss@beamx.com",
    });
    expect(body.notes).toContain(
      `Lens client page: https://lens.example.test/staff/clients/${CLIENT}`,
    );
  });

  it("refuses a caller who is not staff, with no Hub call and no write (covers: AC-11)", async () => {
    staffMember.mockResolvedValue(null);
    const result = await sendToHubAction({ clientId: CLIENT, confirmed: true });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(hubContext).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordLink).not.toHaveBeenCalled();
  });

  it("refuses without the confirmation box (covers: AC-3)", async () => {
    for (const confirmed of [undefined, false, "true"]) {
      expect(
        await sendToHubAction({ clientId: CLIENT, confirmed }),
      ).toMatchObject({ ok: false, code: "not_confirmed" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "contacted" } as const, "not_won"],
    [{ contactOff: true }, "contact_opted_out"],
    [
      {
        link: {
          hubClientId: 3,
          outcome: "linked",
          sentAt: "2026-12-18 09:00:00+00",
        },
      } as const,
      "already_sent",
    ],
  ])(
    "refuses %o as %s without calling Hub (covers: AC-1, AC-2)",
    async (over, code) => {
      hubContext.mockResolvedValue(ctx(over));
      expect(
        await sendToHubAction({ clientId: CLIENT, confirmed: true }),
      ).toMatchObject({ ok: false, code });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(recordLink).not.toHaveBeenCalled();
    },
  );

  it("refuses a guest or unknown client (covers: AC-11)", async () => {
    hubContext.mockResolvedValue(null);
    expect(
      await sendToHubAction({ clientId: CLIENT, confirmed: true }),
    ).toMatchObject({ ok: false, code: "not_found" });
  });

  it.each([
    [
      401,
      "hub_keys",
      "Lens and Hub keys or clocks don't match. Ask whoever set up Hub.",
    ],
    [503, "hub_not_ready", "Hub isn't set up to receive clients yet."],
    [
      422,
      "hub_rejected",
      "Hub refused this client's details. Check the email and try again later.",
    ],
    [
      500,
      "hub_unreachable",
      "Hub didn't answer. Nothing was saved. Try again.",
    ],
  ] as const)(
    "on a %i writes nothing and says why (covers: AC-10)",
    async (status, code, message) => {
      fetchMock.mockResolvedValue(Response.json({}, { status }));
      expect(
        await sendToHubAction({ clientId: CLIENT, confirmed: true }),
      ).toEqual({ ok: false, code, message });
      expect(recordLink).not.toHaveBeenCalled();
      expect(logEvent).toHaveBeenCalledWith("hub_send_failed", {
        status,
        code,
      });
    },
  );
});

describe("previewHubSendAction", () => {
  it("shows exactly what the send would carry (covers: AC-3)", async () => {
    const result = await previewHubSendAction({ clientId: CLIENT });
    expect(result).toMatchObject({
      ok: true,
      preview: {
        name: "Ada Bakery",
        contactName: "Ada",
        contactEmail: "ada@adabakery.ng",
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses like the send (covers: AC-1, AC-11)", async () => {
    hubContext.mockResolvedValue(ctx({ status: "new" }));
    expect(await previewHubSendAction({ clientId: CLIENT })).toEqual({
      ok: false,
      message: "Only a Won lead can be sent to Hub.",
    });
    staffMember.mockResolvedValue(null);
    expect(await previewHubSendAction({ clientId: CLIENT })).toEqual({
      ok: false,
      message: "Not found",
    });
  });
});
