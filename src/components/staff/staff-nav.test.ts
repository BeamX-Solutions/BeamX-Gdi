import { describe, expect, it } from "vitest";
import { activeStaffNav, initials } from "./staff-nav";

describe("activeStaffNav", () => {
  it.each([
    ["/staff/overview", "overview"],
    ["/staff/leads", "leads"],
    ["/staff/leads/export", "leads"],
    ["/staff/audit", "audit"],
    ["/staff", "clients"],
    ["/staff/clients/abc/runs/def", "clients"],
  ] as const)("%s is %s", (path, id) => {
    expect(activeStaffNav(path)).toBe(id);
  });
});

describe("initials", () => {
  it("takes the first letters of two name parts", () => {
    expect(initials("staff-verify@test.beamx")).toBe("SV");
    expect(initials("ada.obi@beamx.ng")).toBe("AO");
  });
  it("takes two letters of a single part", () => {
    expect(initials("chimaobi@beamx.ng")).toBe("CH");
  });
  it("never returns an empty string", () => {
    expect(initials("@x")).toBe("?");
  });
});
