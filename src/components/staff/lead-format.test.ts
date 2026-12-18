import { describe, expect, it } from "vitest";
import { getReader } from "@/tools/registry";
import {
  leadStatusTone,
  leadVerdictTone,
  csvCell,
  leadCsvName,
  leadInputSchema,
  leadVerdict,
  toCsv,
} from "./lead-format";

const cat = (name: string, percentage: number) => ({ name, percentage });

describe("leadVerdict", () => {
  it("labels Stellar's level", () => {
    expect(leadVerdict("stellar", { level: "red", score: 30 })).toBe("Red");
    expect(leadVerdict("stellar", { level: "pink" })).toBe("");
  });
  it("names Beacon's weakest category with its percentage", () => {
    const categories = {
      financial_health: cat("Financial Health", 61),
      customer_strength: cat("Customer Strength", 42.4),
      operational_maturity: cat("Operational Maturity", 70),
    };
    expect(leadVerdict("beacon", { categories })).toBe("Customer Strength 42%");
  });
  it("breaks a tie by the fixed category order after scoresSchema", () => {
    const beacon = getReader("beacon", "2");
    if (!beacon.ok) throw new Error("no beacon reader");
    const full = (name: string, percentage: number) => ({
      name,
      score: percentage / 5,
      max: 20,
      percentage,
      grade: "C",
      insights: [],
    });
    // Stored jsonb key order is not the fixed order (it is shuffled on purpose).
    const stored = {
      total: 50,
      band: "building_blocks",
      categories: {
        growth_resilience: full("Growth Resilience", 40),
        operational_maturity: full("Operational Maturity", 60),
        customer_strength: full("Customer Strength", 40),
        financial_intelligence: full("Financial Intelligence", 70),
        financial_health: full("Financial Health", 80),
      },
      flags: { critical: [], opportunities: [] },
    };
    const parsed = beacon.value.scoresSchema.parse(stored);
    expect(leadVerdict("beacon", parsed)).toBe("Customer Strength 40%");
  });
  it("is blank for an unknown shape or tool", () => {
    expect(leadVerdict("beacon", { total: 3 })).toBe("");
    expect(leadVerdict("luna", {})).toBe("");
  });
});

describe("leadInputSchema", () => {
  const id = "0193b6a2-0000-7000-8000-000000000000";
  it("trims the note and stores an empty one as null", () => {
    expect(
      leadInputSchema.parse({ clientId: id, status: "won", note: "  hi " })
        .note,
    ).toBe("hi");
    expect(
      leadInputSchema.parse({ clientId: id, status: "won", note: "   " }).note,
    ).toBeNull();
  });
  it("refuses a note on New and a note over 500 characters", () => {
    expect(
      leadInputSchema.safeParse({ clientId: id, status: "new", note: "x" })
        .success,
    ).toBe(false);
    expect(
      leadInputSchema.safeParse({
        clientId: id,
        status: "won",
        note: "x".repeat(501),
      }).success,
    ).toBe(false);
  });
});

describe("csv", () => {
  it("guards formula starts and quotes every cell", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"])
      expect(csvCell(`${start}1`)).toBe(`"'${start}1"`);
    expect(csvCell('a "b", c\nd')).toBe('"a ""b"", c\nd"');
  });
  it("joins rows with CRLF", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["c", ""],
      ]),
    ).toBe('"a","b"\r\n"c",""\r\n');
  });
  it("names the file by the Lagos day", () => {
    expect(leadCsvName("2026-12-18")).toBe("BeamX-leads-2026-12-18.csv");
  });
});

describe("leadStatusTone", () => {
  it("gives every status a tone", () => {
    expect(leadStatusTone("new")).toBe("blue");
    expect(leadStatusTone("contacted")).toBe("caution");
    expect(leadStatusTone("call_booked")).toBe("good");
    expect(leadStatusTone("won")).toBe("good");
    expect(leadStatusTone("not_interested")).toBe("neutral");
  });
});

describe("leadVerdictTone", () => {
  it("reads Stellar levels", () => {
    expect(leadVerdictTone("Red")).toBe("risk");
    expect(leadVerdictTone("Yellow")).toBe("caution");
    expect(leadVerdictTone("Green")).toBe("good");
  });
  it("reads a Beacon area by its percentage", () => {
    expect(leadVerdictTone("Marketing 20%")).toBe("risk");
    expect(leadVerdictTone("Sales 45%")).toBe("caution");
    expect(leadVerdictTone("Operations 50%")).toBe("good");
  });
  it("is neutral for blank or unknown text", () => {
    expect(leadVerdictTone("")).toBe("neutral");
    expect(leadVerdictTone("Something")).toBe("neutral");
  });
});
