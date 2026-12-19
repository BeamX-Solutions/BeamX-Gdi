import { beforeEach, describe, expect, it, vi } from "vitest";

// The staff lead status action (spec 0022, AC-14). An action is a public POST, so it
// checks staff again; the write and its audit row are mocked at the query boundary
// (the one statement itself is checked in `leads.int.test.ts`).

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const { staffMember, setLeadStatus } = vi.hoisted(() => ({
  staffMember: vi.fn(),
  setLeadStatus: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/auth/staff", () => ({ staffMember }));
vi.mock("@/db/queries/leads", () => ({ setLeadStatus }));
vi.mock("@/db/queries/credits", () => ({}));
vi.mock("@/db/queries/hub", () => ({}));
vi.mock("@/lib/log", () => ({ logEvent: vi.fn() }));

const { setLeadStatusAction } = await import("./actions");

const CLIENT = "0193b6a2-0000-7000-8000-000000000002";

beforeEach(() => {
  vi.clearAllMocks();
  staffMember.mockResolvedValue({ id: "s1", email: "boss@beamx.com" });
  setLeadStatus.mockResolvedValue({ ok: true, value: { changed: true } });
});

describe("setLeadStatusAction", () => {
  it("saves a trimmed note under the staff member's id (covers: AC-14)", async () => {
    const result = await setLeadStatusAction({
      clientId: CLIENT,
      status: "contacted",
      note: "  Called on Monday  ",
    });
    expect(result).toEqual({ ok: true, changed: true });
    expect(setLeadStatus).toHaveBeenCalledWith("s1", {
      clientId: CLIENT,
      status: "contacted",
      note: "Called on Monday",
    });
  });

  it("stores an empty note as null (covers: AC-14)", async () => {
    await setLeadStatusAction({ clientId: CLIENT, status: "won", note: "   " });
    expect(setLeadStatus.mock.calls[0]?.[1]).toMatchObject({ note: null });
  });

  it("reports an unchanged save so the page need not refresh (covers: AC-14)", async () => {
    setLeadStatus.mockResolvedValue({ ok: true, value: { changed: false } });
    expect(
      await setLeadStatusAction({ clientId: CLIENT, status: "won", note: "" }),
    ).toEqual({ ok: true, changed: false });
  });

  it("refuses a note over 500 characters without writing (covers: AC-14)", async () => {
    const result = await setLeadStatusAction({
      clientId: CLIENT,
      status: "won",
      note: "x".repeat(501),
    });
    expect(result).toEqual({
      ok: false,
      message: "Keep the note under 500 characters",
    });
    expect(setLeadStatus).not.toHaveBeenCalled();
  });

  it("refuses an unknown status or a bad client id without writing", async () => {
    for (const input of [
      { clientId: CLIENT, status: "hot", note: "" },
      { clientId: "nope", status: "won", note: "" },
      null,
    ]) {
      const result = await setLeadStatusAction(input);
      expect(result.ok).toBe(false);
    }
    expect(setLeadStatus).not.toHaveBeenCalled();
  });

  it("explains that a note needs a status when New carries one", async () => {
    expect(
      await setLeadStatusAction({ clientId: CLIENT, status: "new", note: "x" }),
    ).toEqual({ ok: false, message: "Pick a status to save a note" });
  });

  it("maps the query's note_needs_status refusal to the same words", async () => {
    setLeadStatus.mockResolvedValue({
      ok: false,
      error: { code: "note_needs_status" },
    });
    expect(
      await setLeadStatusAction({ clientId: CLIENT, status: "new", note: "" }),
    ).toEqual({ ok: false, message: "Pick a status to save a note" });
  });

  it("answers anyone but staff like a missing page and writes nothing (covers: AC-1, AC-14)", async () => {
    staffMember.mockResolvedValue(null);
    expect(
      await setLeadStatusAction({ clientId: CLIENT, status: "won", note: "" }),
    ).toEqual({ ok: false, message: "Not found" });
    expect(setLeadStatus).not.toHaveBeenCalled();
  });
});
