import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// `GET /staff/leads/export` (spec 0022, AC-1, AC-15): staff get a CSV of the rows the
// tab and filters match. The staff check and the audited read are mocked at the
// boundary; the rows are shaped by the real `leadView` and CSV helpers.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});

const { staffMember, leadsExport } = vi.hoisted(() => ({
  staffMember: vi.fn(),
  leadsExport: vi.fn(),
}));

vi.mock("@/auth/staff", () => ({ staffMember }));
vi.mock("@/db/queries/leads", () => ({ leadsExport }));

const { GET } = await import("./route");

const row = {
  userId: "u2",
  email: "ada@adabakery.ng",
  name: "Ada, Obi",
  leadAt: "2026-12-18 10:00:00+00",
  report: {
    runId: "r1",
    toolId: "stellar",
    toolVersion: "0",
    scores: { level: "red", score: 30 },
    completedAt: "2026-12-17 10:00:00+00",
  },
  call: { kind: "opened", openedAt: "2026-12-18 09:00:00+00" },
  status: "contacted",
  note: '=SUM(A1) said "call me"',
  statusUpdatedAt: "2026-12-18 11:00:00+00",
  statusUpdatedBy: "boss@beamx.com",
  businessName: "Ada Bakery",
  industry: null,
  hubLink: null,
};

const get = (query = "") =>
  GET(new NextRequest(`http://x/staff/leads/export${query}`));

beforeEach(() => {
  vi.clearAllMocks();
  staffMember.mockResolvedValue({ id: "s1", email: "boss@beamx.com" });
  leadsExport.mockResolvedValue([row]);
});

describe("GET /staff/leads/export", () => {
  it("sends a dated CSV attachment, never cached (covers: AC-15)", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="BeamX-leads-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("writes the header and one quoted line per lead, guarding formulas (covers: AC-15)", async () => {
    const lines = (await (await get()).text()).split("\r\n");
    expect(lines[0]).toBe(
      '"email","name","business name","industry","tool","score","verdict","report date","call status","call time","lead status","note"',
    );
    expect(lines[1]).toContain('"ada@adabakery.ng","Ada, Obi","Ada Bakery",""');
    expect(lines[1]).toContain('"Contacted"');
    expect(lines[1]).toContain('"Opened booking"');
    expect(lines[1]).toContain(`"'=SUM(A1) said ""call me"""`);
    expect(lines).toHaveLength(3);
  });

  it("passes the URL's tab and filters to the audited read, falling back on bad values (covers: AC-12, AC-15)", async () => {
    await get("?tab=prospects&tool=beacon&status=won&period=bogus");
    expect(leadsExport).toHaveBeenCalledWith(
      "s1",
      { tab: "prospects", tool: "beacon", status: "won", period: "all" },
      expect.objectContaining({ privacyVersion: expect.any(String) }),
    );
  });

  it("sends only the header when nothing matches", async () => {
    leadsExport.mockResolvedValue([]);
    expect(
      (await (await get()).text()).split("\r\n").filter(Boolean),
    ).toHaveLength(1);
  });

  it("answers anyone but staff with a plain 404 and reads nothing (covers: AC-1)", async () => {
    staffMember.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).not.toContain("ada@");
    expect(leadsExport).not.toHaveBeenCalled();
  });

  it("sends nothing when the audited read fails (covers: AC-15)", async () => {
    leadsExport.mockRejectedValue(new Error("audit insert failed"));
    await expect(get()).rejects.toThrow("audit insert failed");
  });
});
