import { describe, expect, it } from "vitest";
import { billingConfig } from "@/billing/config";
import { tools } from "@/tools/registry";
import { STEPS_SECTION, copyright, toolPrice } from "./landing-copy";

describe("landing copy (spec 0018, AC-3)", () => {
  it("prices a tool in credits and naira", () => {
    expect(toolPrice(30, 100)).toBe("30 credits (₦3,000)");
    expect(toolPrice(1, 100)).toBe("1 credit (₦100)");
    expect(toolPrice(500, 100)).toBe("500 credits (₦50,000)");
  });

  it("prices the three tools from their modules and the billing config", () => {
    const lines = tools.map(
      (t) =>
        `${t.name}: ${toolPrice(t.creditPrice, billingConfig.ngnPerCredit)}`,
    );
    expect(lines).toEqual([
      "Stellar: 30 credits (₦3,000)",
      "Beacon: 150 credits (₦15,000)",
      "Luna: 500 credits (₦50,000)",
    ]);
  });

  it("has three steps and a dated copyright", () => {
    expect(STEPS_SECTION.steps).toHaveLength(3);
    expect(copyright(2026, "BeamX Solutions")).toBe("© 2026 BeamX Solutions");
  });
});
