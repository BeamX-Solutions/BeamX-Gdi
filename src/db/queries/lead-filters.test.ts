import { describe, expect, it } from "vitest";
import { leadFiltersQuery, parseLeadFilters } from "./lead-filters";

// Spec 0022, AC-10 and AC-12: the leads tab and filters live in the URL.

describe("parseLeadFilters", () => {
  it("defaults to the Asked tab with every filter open (covers: AC-10, AC-12)", () => {
    expect(parseLeadFilters({})).toEqual({
      tab: "asked",
      tool: "any",
      status: "any",
      period: "all",
    });
  });

  it("reads every valid value", () => {
    expect(
      parseLeadFilters({
        tab: "prospects",
        tool: "beacon",
        status: "call_booked",
        period: "90",
      }),
    ).toEqual({
      tab: "prospects",
      tool: "beacon",
      status: "call_booked",
      period: "90",
    });
  });

  it("falls back per field, so one bad value keeps the rest", () => {
    expect(
      parseLeadFilters({
        tab: "everyone",
        tool: "luna",
        status: "won",
        period: "365",
      }),
    ).toEqual({ tab: "asked", tool: "any", status: "won", period: "all" });
  });

  it("takes the first of a repeated parameter", () => {
    expect(parseLeadFilters({ tool: ["stellar", "beacon"] }).tool).toBe(
      "stellar",
    );
  });

  it("ignores the cursor and anything else in the URL", () => {
    expect(parseLeadFilters({ cursor: "abc", x: "1" })).toEqual(
      parseLeadFilters({}),
    );
  });
});

describe("leadFiltersQuery", () => {
  it("is empty for the defaults, so the plain link stays short", () => {
    expect(leadFiltersQuery(parseLeadFilters({}))).toBe("");
  });

  it("keeps only the values that differ from the default", () => {
    expect(
      leadFiltersQuery({
        tab: "prospects",
        tool: "any",
        status: "new",
        period: "7",
      }),
    ).toBe("?tab=prospects&status=new&period=7");
  });

  it("round trips through parseLeadFilters, so a shared link shows the same view", () => {
    const f = {
      tab: "prospects",
      tool: "stellar",
      status: "not_interested",
      period: "30",
    } as const;
    const params = Object.fromEntries(
      new URLSearchParams(leadFiltersQuery(f).slice(1)),
    );
    expect(parseLeadFilters(params)).toEqual(f);
  });

  it("adds extra parameters such as the next page cursor, encoded", () => {
    expect(leadFiltersQuery(parseLeadFilters({}), { cursor: "a+b/c=" })).toBe(
      "?cursor=a%2Bb%2Fc%3D",
    );
  });
});
