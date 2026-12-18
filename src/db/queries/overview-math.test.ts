import { describe, expect, it } from "vitest";
import {
  BEFORE_FIRST,
  formatRate,
  margin,
  parsePeriod,
  periodBounds,
  rate,
  topStops,
} from "./overview-math";

describe("periodBounds", () => {
  it("covers N Lagos days ending today, plus the previous N", () => {
    const b = periodBounds("2026-12-18", 7);
    expect(b.from).toBe("2026-12-12T00:00:00+01:00");
    expect(b.to).toBe("2026-12-19T00:00:00+01:00");
    expect(b.prevFrom).toBe("2026-12-05T00:00:00+01:00");
    expect(b.days).toHaveLength(7);
    expect(b.days[0]).toBe("2026-12-18");
    expect(b.days[6]).toBe("2026-12-12");
  });
  it("crosses a month and a year", () => {
    const b = periodBounds("2027-01-02", 30);
    expect(b.from).toBe("2026-12-04T00:00:00+01:00");
    expect(b.to).toBe("2027-01-03T00:00:00+01:00");
  });
});

describe("parsePeriod", () => {
  it("accepts 7 and falls back to 30", () => {
    expect(parsePeriod("7")).toBe("7");
    expect(parsePeriod(["7"])).toBe("7");
    expect(parsePeriod("90")).toBe("30");
    expect(parsePeriod(undefined)).toBe("30");
  });
});

describe("rate and margin", () => {
  it("caps at 100 and is None with nothing to divide by", () => {
    expect(rate(1, 3)).toBe(33);
    expect(rate(5, 3)).toBe(100);
    expect(rate(0, 0)).toBeNull();
    expect(formatRate(null)).toBe("None");
    expect(formatRate(33)).toBe("33%");
  });
  it("prices credits used against AI cost in naira", () => {
    const cfg = { ngnPerCredit: 100, usdToNgn: 1700 };
    // 530 credits = ₦53,000; $2.50 = ₦4,250.
    expect(margin(530, 2.5, cfg)).toBe(48750);
  });
});

describe("topStops", () => {
  const prompts: Record<string, string> = {
    q1: "What do you sell?",
    q3: "How many staff do you have?",
  };
  const promptOf = (_t: string, v: string, q: string) =>
    v === "2" ? (prompts[q] ?? null) : null;

  it("ranks stopping questions, merges versions, and falls back to the raw id", () => {
    const lines = topStops(
      [
        { toolId: "beacon", toolVersion: "2", questionId: "q3", runs: 2 },
        { toolId: "beacon", toolVersion: "2", questionId: "q1", runs: 1 },
        { toolId: "beacon", toolVersion: "2", questionId: null, runs: 1 },
        { toolId: "beacon", toolVersion: "1", questionId: "old_q", runs: 4 },
        { toolId: "stellar", toolVersion: "2", questionId: "q1", runs: 9 },
      ],
      "beacon",
      promptOf,
    );
    expect(lines).toEqual([
      { label: "Stopped after: old_q", runs: 4 },
      { label: "Stopped after: How many staff do you have?", runs: 2 },
      { label: "Stopped after: What do you sell?", runs: 1 },
      { label: BEFORE_FIRST, runs: 1 },
    ]);
  });
  it("keeps the top five", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      toolId: "luna",
      toolVersion: "1",
      questionId: `q${i}`,
      runs: i + 1,
    }));
    expect(topStops(many, "luna", () => null)).toHaveLength(5);
  });
});
