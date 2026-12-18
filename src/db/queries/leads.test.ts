import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

// Spec 0022, AC-10 to AC-13: how `leadsQuery` builds its SQL. Pure, so the database
// client is mocked; the rows themselves are checked in `leads.int.test.ts`.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});
vi.mock("../client", () => ({ db: {} }));

const { leadsQuery } = await import("./leads");

const dialect = new PgDialect();
const scope = {
  staffEmails: ["boss@beamx.com"],
  excludedDomains: ["test.beamx"],
  privacyVersion: "2026-12-18",
};
const base = {
  tab: "asked",
  tool: "any",
  status: "any",
  period: "all",
} as const;
const build = (
  f: Partial<{
    tab: "asked" | "prospects";
    tool: "any" | "stellar" | "beacon";
    status: "any" | "new" | "won";
    period: "7" | "all";
  }> = {},
  after: readonly [string, string] | null = null,
) => dialect.sqlToQuery(leadsQuery({ ...base, ...f }, scope, after, 51));

describe("leadsQuery", () => {
  it("leaves out guests, opted out clients and excluded accounts on both tabs (covers: AC-13)", () => {
    for (const tab of ["asked", "prospects"] as const) {
      const q = build({ tab });
      expect(q.sql).toContain("u.is_anonymous IS NOT TRUE");
      expect(q.sql).toContain("FROM contact_preference cp");
      expect(q.params).toEqual(
        expect.arrayContaining(["boss@beamx.com", "test.beamx"]),
      );
    }
  });

  it("asks Prospects for the current privacy version and keeps out clients who asked (covers: AC-10)", () => {
    const q = build({ tab: "prospects" });
    expect(q.sql).toContain("pa.policy = 'privacy'");
    expect(q.params).toContain("2026-12-18");
    expect(q.sql).toContain("NOT EXISTS (SELECT 1 FROM asked x");
    expect(q.sql).toContain("FROM prospect rep");
  });

  it("lists Asked for a call regardless of the privacy version (covers: AC-10)", () => {
    const q = build({ tab: "asked" });
    expect(q.sql).not.toContain("pa.policy = 'privacy'");
    expect(q.params).not.toContain("2026-12-18");
    expect(q.sql).toContain("FROM asked a");
  });

  it("keeps clients with no report on Asked only when the tool is Any (covers: AC-11, AC-12)", () => {
    expect(build({ tool: "any" }).sql).toContain("LEFT JOIN LATERAL");
    const stellar = build({ tool: "stellar" });
    expect(stellar.sql).not.toContain("LEFT JOIN LATERAL");
    expect(stellar.params).toContain("stellar");
  });

  it("treats New as no status row, and other statuses as an exact match (covers: AC-12, AC-14)", () => {
    expect(build({ status: "new" }).sql).toContain("ls.user_id IS NULL");
    const won = build({ status: "won" });
    expect(won.sql).toContain("ls.status = $");
    expect(won.params).toContain("won");
  });

  it("limits the period by the lead date only when one is chosen (covers: AC-12)", () => {
    expect(build({ period: "all" }).sql).not.toContain("make_interval");
    const week = build({ period: "7" });
    expect(week.sql).toContain("make_interval(days =>");
    expect(week.params).toContain(7);
  });

  it("pages newest first by a bound (lead date, user id) cursor (covers: AC-12)", () => {
    const after = [
      "2026-12-18 10:00:00+00",
      "0193b6a2-0000-7000-8000-000000000000",
    ] as const;
    const q = build({}, after);
    expect(q.sql).toContain("ORDER BY d.lead_at DESC, u.id DESC");
    expect(q.sql).toContain("(d.lead_at, u.id) <");
    expect(q.params).toEqual(expect.arrayContaining([...after, 51]));
  });

  it("never puts a value into the SQL text", () => {
    const q = build({
      tab: "prospects",
      tool: "beacon",
      status: "won",
      period: "7",
    });
    for (const value of ["boss@beamx.com", "test.beamx", "2026-12-18"])
      expect(q.sql).not.toContain(value);
  });
});
