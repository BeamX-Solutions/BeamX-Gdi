import { describe, expect, it } from "vitest";
import { getTool, tools } from "@/tools/registry";
import {
  chainRequest,
  chainSourcesOf,
  chainWindowStart,
  nextStepFor,
  nextStepSentence,
  resolveSource,
  type ChainDeps,
} from "./chain";
import type { SavedMessage } from "./parts";

// Spec 0020: tool chaining, the pure parts.

const SOURCE = "0193a000-0000-7000-8000-000000000001";
const OTHER = "0193a000-0000-7000-8000-000000000002";
const NOW = Date.parse("2026-12-15T12:00:00Z");

const user = (id: string, parts: unknown[]): SavedMessage => ({
  id,
  role: "user",
  parts,
});
const chainPart = (sourceRunId = SOURCE, toolId = "luna") => ({
  type: "data-chain",
  data: { sourceRunId, toolId },
});
const text = (t: string) => ({ type: "text", text: t });
const approval = {
  type: "tool-approval-response",
  approvalId: "a1",
  approved: true,
};

describe("chainRequest", () => {
  it("reads the tap from the latest client message (AC-3)", () => {
    expect(
      chainRequest([user("m1", [text("Build my plan"), chainPart()])]),
    ).toEqual({ sourceRunId: SOURCE, toolId: "luna" });
  });

  it("skips approval taps, so the approval request still finds the tap", () => {
    expect(
      chainRequest([
        user("m1", [text("Build my plan"), chainPart()]),
        { id: "a", role: "assistant", parts: [] },
        user("m2", [approval]),
      ]),
    ).toEqual({ sourceRunId: SOURCE, toolId: "luna" });
  });

  it("is null when the latest real message has no tap", () => {
    expect(
      chainRequest([
        user("m1", [text("Build my plan"), chainPart()]),
        user("m2", [text("Actually, something else")]),
      ]),
    ).toBeNull();
  });

  it("is null for a malformed tap", () => {
    expect(
      chainRequest([user("m1", [text("x"), chainPart("not-a-uuid")])]),
    ).toBeNull();
  });
});

describe("chainSourcesOf", () => {
  it("lists Stellar and Beacon as Luna's sources", () => {
    expect([...chainSourcesOf(tools, "luna")].sort()).toEqual([
      "beacon",
      "stellar",
    ]);
  });

  it("is empty for a tool nothing leads to", () => {
    expect(chainSourcesOf(tools, "stellar")).toEqual([]);
  });
});

const deps = (over: Partial<ChainDeps> = {}): ChainDeps => ({
  tools,
  completedRun: async (_o, id) =>
    id === SOURCE ? { id: SOURCE, toolId: "stellar" } : null,
  latestCompleted: async () => ({ id: OTHER, toolId: "beacon" }),
  now: () => NOW,
  ...over,
});

describe("resolveSource", () => {
  it("uses the tapped run when it is the owner's completed source run (AC-3)", async () => {
    expect(
      await resolveSource(deps(), "u1", "luna", {
        sourceRunId: SOURCE,
        toolId: "luna",
      }),
    ).toBe(SOURCE);
  });

  it("ignores a run that is not the owner's, and falls back to the latest (AC-10, AC-6)", async () => {
    expect(
      await resolveSource(
        deps({ completedRun: async () => null }),
        "u1",
        "luna",
        { sourceRunId: SOURCE, toolId: "luna" },
      ),
    ).toBe(OTHER);
  });

  it("ignores a tapped run of a tool that does not lead here", async () => {
    expect(
      await resolveSource(
        deps({
          completedRun: async () => ({ id: SOURCE, toolId: "luna" }),
          latestCompleted: async () => null,
        }),
        "u1",
        "luna",
        { sourceRunId: SOURCE, toolId: "luna" },
      ),
    ).toBeNull();
  });

  it("looks back 30 days for a run started in words (AC-6)", async () => {
    let since = "";
    await resolveSource(
      deps({
        latestCompleted: async (_o, _t, s) => {
          since = s;
          return null;
        },
      }),
      "u1",
      "luna",
      null,
    );
    expect(since).toBe(chainWindowStart(NOW));
    expect(since).toBe("2026-11-15T12:00:00.000Z");
  });

  it("is null for a tool with no sources, and on a failed read", async () => {
    expect(await resolveSource(deps(), "u1", "stellar", null)).toBeNull();
    expect(
      await resolveSource(
        deps({
          latestCompleted: async () => {
            throw new Error("down");
          },
        }),
        "u1",
        "luna",
        null,
      ),
    ).toBeNull();
  });
});

const tool = (id: string) => {
  const found = getTool(id);
  if (!found.ok) throw new Error(`${id} is not registered`);
  return found.value;
};

describe("nextStepSentence", () => {
  it("puts Stellar's score before the pitch (AC-1)", () => {
    const stellar = tool("stellar");
    const scores = {
      level: "yellow",
      score: 62,
      totalPositive: 6,
      title: "t",
      summary: "s",
      actionItems: [],
      timeframe: "t",
      dimensions: [],
    };
    expect(nextStepSentence(stellar.nextStep!, scores)).toBe(
      `Your idea scored 62 out of 100. ${stellar.nextStep!.pitch}`,
    );
  });

  it("names Beacon's weakest category (AC-1)", () => {
    const beacon = tool("beacon");
    const category = (name: string, percentage: number) => ({
      name,
      score: percentage / 5,
      max: 20,
      percentage,
      grade: "C",
      insights: [],
    });
    const scores = {
      total: 55,
      band: "building_blocks",
      categories: {
        financial_health: category("Financial Health", 70),
        customer_strength: category("Customer Strength", 30),
        operational_maturity: category("Operational Maturity", 60),
        financial_intelligence: category("Financial Intelligence", 50),
        growth_resilience: category("Growth Resilience", 65),
      },
      flags: { critical: [], opportunities: [] },
    };
    expect(nextStepSentence(beacon.nextStep!, scores)).toBe(
      `Your weakest area is customer strength. ${beacon.nextStep!.pitch}`,
    );
  });

  it("falls back to the pitch alone when the scores no longer parse", () => {
    const stellar = tool("stellar");
    expect(nextStepSentence(stellar.nextStep!, { nope: true })).toBe(
      stellar.nextStep!.pitch,
    );
  });
});

describe("nextStepFor", () => {
  type Later = {
    id: string;
    status: "completed" | "in_progress" | "paused";
    conversationId: string | null;
  } | null;
  const nextDeps = (later: Later) => ({
    getTool: (id: string) => {
      const found = getTool(id);
      return found.ok ? found.value : null;
    },
    laterRun: async () => later,
  });
  const run = {
    id: SOURCE,
    toolId: "stellar",
    scores: {},
    completedAt: "2026-12-14 10:00:00+00",
  };

  it("suggests Luna with its price (AC-1)", async () => {
    const step = await nextStepFor(nextDeps(null), "u1", run);
    expect(step).toMatchObject({
      sourceRunId: SOURCE,
      toolId: "luna",
      toolName: tool("luna").name,
      price: tool("luna").creditPrice,
      existing: null,
    });
  });

  it("links a later plan: completed, or still open (AC-7)", async () => {
    const done = await nextStepFor(
      nextDeps({ id: OTHER, status: "completed", conversationId: SOURCE }),
      "u1",
      run,
    );
    expect(done?.existing).toEqual({
      runId: OTHER,
      status: "completed",
      conversationId: SOURCE,
    });
    const open = await nextStepFor(
      nextDeps({ id: OTHER, status: "paused", conversationId: null }),
      "u1",
      run,
    );
    expect(open?.existing?.status).toBe("open");
  });

  it("is null for a tool with no next step", async () => {
    expect(
      await nextStepFor(nextDeps(null), "u1", { ...run, toolId: "luna" }),
    ).toBeNull();
  });
});
