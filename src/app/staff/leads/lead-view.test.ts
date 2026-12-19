import { describe, expect, it, vi } from "vitest";
import type { LeadRow } from "@/db/queries/leads";

// Spec 0022, AC-11: what one lead row shows on the page and in the CSV.

vi.hoisted(() => {
  process.env.SKIP_ENV_VALIDATION = "1";
});
vi.mock("@/db/client", () => ({ db: {} }));

const { leadView } = await import("./lead-view");

const stellarScores = {
  level: "yellow",
  score: 60,
  totalPositive: 6,
  title: "Promising",
  summary: "s",
  actionItems: [],
  timeframe: "t",
  dimensions: [],
};

const row = (over: Partial<LeadRow> = {}): LeadRow => ({
  userId: "u1",
  email: "ada@adabakery.ng",
  name: "Ada",
  leadAt: "2026-12-18 10:00:00+00",
  report: {
    runId: "r1",
    toolId: "stellar",
    toolVersion: "1",
    scores: stellarScores,
    completedAt: "2026-12-17 10:00:00+00",
  },
  call: null,
  status: "new",
  note: null,
  statusUpdatedAt: null,
  statusUpdatedBy: null,
  businessName: "Ada Bakery",
  industry: "food_beverage",
  hubLink: null,
  ...over,
});

describe("leadView", () => {
  it("shows the tool, the score out of 100, the verdict and the Lagos report day (covers: AC-11)", () => {
    const v = leadView(row());
    expect(v).toMatchObject({
      tool: "Stellar",
      score: "60",
      verdict: "Yellow",
      reportDay: "17 Dec 2026",
      statusLabel: "New",
    });
  });

  it("keeps the row but blanks the score and verdict when the scores do not parse (covers: AC-10, AC-11)", () => {
    const v = leadView(
      row({
        report: { ...row().report!, scores: { level: "red" } },
      }),
    );
    expect(v.tool).toBe("Stellar");
    expect(v.score).toBe("");
    expect(v.verdict).toBe("");
  });

  it("blanks the verdict for a run version the registry no longer reads", () => {
    const v = leadView(
      row({ report: { ...row().report!, toolVersion: "999" } }),
    );
    expect(v.verdict).toBe("");
    expect(v.score).toBe("");
  });

  it("shows nothing for a client with no report", () => {
    const v = leadView(row({ report: null }));
    expect(v).toMatchObject({
      tool: "",
      score: "",
      verdict: "",
      reportDay: "",
    });
  });

  it("reads profile facts through the catalog and blanks one that does not fit (covers: AC-11)", () => {
    expect(leadView(row()).businessName).toBe("Ada Bakery");
    expect(leadView(row({ industry: "not_an_industry" })).industry).toBe("");
    expect(leadView(row({ businessName: null })).businessName).toBe("");
  });

  it("says Booked with the call time, or Opened booking with the open time (covers: AC-11)", () => {
    const booked = leadView(
      row({ call: { kind: "booked", startTime: "2026-12-20 09:00:00+00" } }),
    );
    expect(booked.callStatus).toBe("Booked");
    expect(booked.callTime).toBe("20 Dec 2026 10:00");
    const opened = leadView(
      row({ call: { kind: "opened", openedAt: "2026-12-18 23:30:00+00" } }),
    );
    expect(opened.callStatus).toBe("Opened booking");
    expect(opened.callTime).toBe("19 Dec 2026 00:30");
    expect(leadView(row()).callStatus).toBe("");
  });

  it("labels each lead status", () => {
    expect(leadView(row({ status: "not_interested" })).statusLabel).toBe(
      "Not interested",
    );
  });
});
