import { beforeEach, describe, expect, it, vi } from "vitest";

// The profile page's contact switch (spec 0022, AC-18): an account turns contact on or
// off; guests and bad values change nothing. Session and query mocked at the boundary.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const { sessionUser, setAllowed } = vi.hoisted(() => ({
  sessionUser: vi.fn(),
  setAllowed: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/auth/session", () => ({ sessionUser }));
vi.mock("@/db/queries/contact", () => ({ setAllowed }));
vi.mock("@/db/queries/profile", () => ({}));
vi.mock("@/lib/log", () => ({ logEvent: vi.fn() }));

const { setContactAction } = await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  sessionUser.mockResolvedValue({ id: "u1", isAnonymous: false });
  setAllowed.mockResolvedValue(undefined);
});

describe("setContactAction", () => {
  it("turns contact off and on for an account (covers: AC-18)", async () => {
    expect(await setContactAction(false)).toBe(true);
    expect(await setContactAction(true)).toBe(true);
    expect(setAllowed.mock.calls).toEqual([
      ["u1", false],
      ["u1", true],
    ]);
  });

  it("changes nothing for a guest (covers: AC-18)", async () => {
    sessionUser.mockResolvedValue({ id: "g1", isAnonymous: true });
    expect(await setContactAction(false)).toBe(false);
    expect(setAllowed).not.toHaveBeenCalled();
  });

  it("changes nothing with no session", async () => {
    sessionUser.mockResolvedValue(null);
    expect(await setContactAction(false)).toBe(false);
    expect(setAllowed).not.toHaveBeenCalled();
  });

  it("refuses anything but a boolean, since the action is a public POST", async () => {
    for (const value of ["false", 0, null, undefined, {}])
      expect(await setContactAction(value)).toBe(false);
    expect(setAllowed).not.toHaveBeenCalled();
  });
});
