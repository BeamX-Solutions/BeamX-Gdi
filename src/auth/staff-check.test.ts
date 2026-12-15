import { describe, expect, it } from "vitest";
import { isStaff } from "./staff-check";

const LIST = ["ops@beamx.co", "ada@beamx.co"] as const;
const base = { email: "ops@beamx.co", emailVerified: true, isAnonymous: false };

describe("isStaff", () => {
  it("accepts a verified, signed up account on the list", () => {
    expect(isStaff(base, LIST)).toBe(true);
  });
  it("ignores case and spaces in the account email", () => {
    expect(isStaff({ ...base, email: " Ada@BeamX.co " }, LIST)).toBe(true);
  });
  it("accepts a null guest flag as an account", () => {
    expect(isStaff({ ...base, isAnonymous: null }, LIST)).toBe(true);
  });
  it("refuses an email not on the list", () => {
    expect(isStaff({ ...base, email: "client@example.com" }, LIST)).toBe(false);
  });
  it("refuses an unverified email", () => {
    expect(isStaff({ ...base, emailVerified: false }, LIST)).toBe(false);
  });
  it("refuses a guest", () => {
    expect(isStaff({ ...base, isAnonymous: true }, LIST)).toBe(false);
  });
  it("refuses everyone when the list is empty", () => {
    expect(isStaff(base, [])).toBe(false);
  });
});
