import { describe, expect, it } from "vitest";
import {
  adjustProblem,
  confirmLine,
  formatDay,
  formatTime,
  formatNaira,
  scoreOf,
  signed,
  statusPill,
} from "./staff-format";

const ID = "0193b3a0-0000-7000-8000-000000000001";
const KEY = "0193b3a0-0000-7000-8000-000000000002";
const valid = {
  clientId: ID,
  amount: 100,
  reason: "goodwill after outage",
  key: KEY,
};

describe("adjustProblem", () => {
  it("accepts a valid correction", () => {
    expect(adjustProblem(valid)).toBeNull();
  });
  it.each([0, 2001, -2001, 1.5])("refuses an amount of %s", (amount) => {
    expect(adjustProblem({ ...valid, amount })).not.toBeNull();
  });
  it("accepts the limits", () => {
    expect(adjustProblem({ ...valid, amount: 2000 })).toBeNull();
    expect(adjustProblem({ ...valid, amount: -1 })).toBeNull();
  });
  it("refuses a short reason, counting after trimming", () => {
    expect(adjustProblem({ ...valid, reason: "  too short  " })).toMatch(
      /10 characters/,
    );
  });
  it("refuses a missing key", () => {
    expect(adjustProblem({ ...valid, key: "x" })).not.toBeNull();
  });
});

describe("confirmLine", () => {
  it("adds to the current balance", () => {
    expect(confirmLine({ balance: 50, held: 10 }, 20, 25)).toEqual({
      opensAccount: false,
      before: 50,
      after: 75,
      held: 10,
      belowHeld: false,
    });
  });
  it("starts from the starter grant when there is no account", () => {
    expect(confirmLine(null, 20, 5)).toMatchObject({
      opensAccount: true,
      before: 20,
      after: 25,
    });
  });
  it("flags a removal below what is held", () => {
    expect(confirmLine({ balance: 50, held: 40 }, 20, -11).belowHeld).toBe(
      true,
    );
    expect(confirmLine({ balance: 50, held: 40 }, 20, -10).belowHeld).toBe(
      false,
    );
  });
});

describe("scoreOf", () => {
  it("reads Stellar's score and Beacon's total", () => {
    expect(scoreOf({ score: 72, level: "x" })).toBe(72);
    expect(scoreOf({ total: 64.6 })).toBe(65);
  });
  it("is null for a run without a headline score", () => {
    expect(scoreOf({ answered: 12 })).toBeNull();
    expect(scoreOf(null)).toBeNull();
  });
});

describe("formatting", () => {
  it("formats a Postgres timestamp as a Lagos day", () => {
    expect(formatDay("2026-12-15 23:30:00.123456+00")).toBe("16 Dec 2026");
    expect(formatDay(null)).toBe("None");
  });
  it("formats the time in Lagos too, so a late UTC hour sits on the right day", () => {
    expect(formatDay("2026-12-16T23:04:17.349Z")).toBe("17 Dec 2026");
    expect(formatTime("2026-12-16T23:04:17.349Z")).toBe("00:04");
    expect(formatTime("2026-12-15 10:04:05.123+00")).toBe("11:04");
  });
  it("formats kobo as naira", () => {
    expect(formatNaira(1250000)).toBe("₦12,500");
  });
  it("signs amounts", () => {
    expect(signed(5)).toBe("+5");
    expect(signed(-5)).toBe("-5");
  });
});

describe("statusPill", () => {
  it("colors finished, open, paused and failed states", () => {
    expect(statusPill("completed")).toEqual({
      tone: "good",
      label: "Completed",
    });
    expect(statusPill("in_progress")).toEqual({
      tone: "blue",
      label: "In progress",
    });
    expect(statusPill("paused").tone).toBe("caution");
    expect(statusPill("failed").tone).toBe("risk");
    expect(statusPill("canceled").tone).toBe("neutral");
  });
  it("keeps an unknown status readable and grey", () => {
    expect(statusPill("on_hold")).toEqual({
      tone: "neutral",
      label: "On hold",
    });
  });
});
