import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { emailDomain, includedEmail, isExcluded } from "./exclude";

describe("isExcluded", () => {
  const staff = ["boss@beamx.com"];
  const domains = ["test.beamx"];
  it("leaves out staff, whatever the case", () => {
    expect(isExcluded(" Boss@BeamX.com ", staff, domains)).toBe(true);
  });
  it("leaves out an excluded domain, matched after the last @", () => {
    expect(isExcluded("ada@Test.Beamx", staff, domains)).toBe(true);
    expect(isExcluded("a@b@test.beamx", staff, domains)).toBe(true);
  });
  it("keeps everyone else, including a look alike domain", () => {
    expect(isExcluded("ada@bakery.ng", staff, domains)).toBe(false);
    expect(isExcluded("ada@nottest.beamx.ng", staff, domains)).toBe(false);
  });
  it("reads the domain after the last @", () => {
    expect(emailDomain("x@y@Z.com")).toBe("z.com");
  });
});

describe("includedEmail", () => {
  const dialect = new PgDialect();
  const render = (staff: string[], domains: string[]) =>
    dialect.sqlToQuery(includedEmail(sql`u.email`, staff, domains));
  it("is TRUE with nothing to leave out", () => {
    expect(render([], []).sql).toBe("TRUE");
  });
  it("binds every value as a parameter", () => {
    const q = render(["boss@beamx.com"], ["test.beamx"]);
    expect(q.params).toEqual(["boss@beamx.com", "test.beamx"]);
    expect(q.sql).not.toContain("test.beamx");
  });
});
