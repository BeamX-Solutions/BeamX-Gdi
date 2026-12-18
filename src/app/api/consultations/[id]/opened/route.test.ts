import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

// `POST /api/consultations/[id]/opened` (spec 0022, AC-17): records the first open of
// the booking dialog for the call's owner. The session and the query are mocked; the
// "first open is kept" rule is checked against a real database in the integration test.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const { sessionUserId, markOpened } = vi.hoisted(() => ({
  sessionUserId: vi.fn(),
  markOpened: vi.fn(),
}));

vi.mock("@/auth/session", () => ({ sessionUserId }));
vi.mock("@/db/queries/consultations", () => ({ markOpened }));

const { POST } = await import("./route");

const ID = "0193b6a2-0000-7000-8000-000000000001";
const call = (id: string) =>
  POST(
    new Request(`http://x/api/consultations/${id}/opened`, {
      method: "POST",
    }) as unknown as NextRequest,
    {
      params: Promise.resolve({ id }),
    },
  );

beforeEach(() => {
  vi.clearAllMocks();
  sessionUserId.mockResolvedValue("u1");
  markOpened.mockResolvedValue(true);
});

describe("POST /api/consultations/[id]/opened", () => {
  it("records the open for the owner and answers 204 with no body (covers: AC-17)", async () => {
    const res = await call(ID);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(markOpened).toHaveBeenCalledWith("u1", ID);
  });

  it("answers 404 when the call is not the session user's (covers: AC-17)", async () => {
    markOpened.mockResolvedValue(false);
    const res = await call(ID);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: "not_found" });
  });

  it("answers 401 with no session and writes nothing (covers: AC-17)", async () => {
    sessionUserId.mockResolvedValue(null);
    const res = await call(ID);
    expect(res.status).toBe(401);
    expect(markOpened).not.toHaveBeenCalled();
  });

  it("answers 400 for an id that is not a uuid, before reading the session", async () => {
    const res = await call("not-a-uuid");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "invalid_id" });
    expect(sessionUserId).not.toHaveBeenCalled();
    expect(markOpened).not.toHaveBeenCalled();
  });
});
