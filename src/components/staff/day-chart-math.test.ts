import { describe, expect, it } from "vitest";
import { chartScale } from "./day-chart-math";

describe("chartScale", () => {
  it("scales each day against the tallest", () => {
    expect(chartScale([50, 100, 25])).toEqual({
      max: 100,
      heights: [50, 100, 25],
    });
  });
  it("keeps a tiny day visible", () => {
    expect(chartScale([1, 1000]).heights[0]).toBe(2);
  });
  it("draws nothing for zero or negative days", () => {
    expect(chartScale([0, -5, 10]).heights).toEqual([0, 0, 100]);
    expect(chartScale([0, 0])).toEqual({ max: 0, heights: [0, 0] });
    expect(chartScale([])).toEqual({ max: 0, heights: [] });
  });
});
