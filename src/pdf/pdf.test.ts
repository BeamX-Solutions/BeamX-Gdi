/**
 * Spec 0015, AC-2 to AC-4: real PDFs from a Beacon report's blocks and from a Luna
 * plan (the standalone's example plan, split into Luna's slices).
 */
import { inflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import examplePlan from "../../fixtures/parity/luna/example-plan.json";
import { beaconAdvisoryView } from "@/components/fixtures/report";
import { lunaContentSchema } from "@/tools/luna/plan";
import { reportPdf } from ".";
import { lunaPlan, NEXT_STEPS_MAX, NEXT_STEPS_NOTE } from "./luna-plan";

const plan = examplePlan.plan;

const content = lunaContentSchema.parse({
  analysis: {
    businessModelAssessment: "-",
    marketOpportunity: "-",
    competitivePositioning: "-",
    customerAvatarRefinement: "-",
    strategicRecommendations: ["-"],
    riskFactors: ["-"],
    growthPotential: "-",
  },
  core: {
    customerJourney: plan.customerJourney,
    strategicInsights: plan.strategicInsights,
    risksPositioning: plan.risksPositioning,
  },
  overview: {
    executiveSummary: plan.executiveSummary,
    implementation: plan.implementation,
  },
  operations: { resources: plan.resources, kpis: plan.kpis },
  assets: { templates: plan.templates, investmentRoi: plan.investmentRoi },
});

const facts = {
  business: "Ada's Kitchen",
  industry: "Restaurants & Food Service",
  model: "B2B",
  date: "27 November 2026",
};

const isPdf = (b: Buffer) => b.subarray(0, 5).toString("latin1") === "%PDF-";

describe("lunaPlan (AC-2)", () => {
  it("carries the slices and builds next steps from the first roadmap phase", () => {
    const built = lunaPlan(content, facts);
    expect(built.business).toBe("Ada's Kitchen");
    expect(built.kpis).toEqual(content.operations.kpis);
    expect(built.nextSteps.steps).toEqual(
      (content.overview.implementation.phases[0]?.steps ?? []).slice(
        0,
        NEXT_STEPS_MAX,
      ),
    );
    expect(built.nextSteps.note).toBe(NEXT_STEPS_NOTE);
  });
});

describe("reportPdf (AC-2, AC-3, AC-4)", () => {
  it("renders a Beacon report's blocks as a PDF", async () => {
    const pdf = await reportPdf({
      kind: "blocks",
      toolName: "Beacon",
      business: "Ada Foods",
      date: "27 November 2026",
      blocks: beaconAdvisoryView,
    });
    expect(isPdf(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(10_000);
  }, 60_000);

  it("renders a Luna plan in the ported layout", async () => {
    const pdf = await reportPdf({ kind: "luna", content, facts });
    expect(isPdf(pdf)).toBe(true);
    // Cover, contents and eight sections run to several pages.
    const pages = pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(pages.length).toBeGreaterThan(5);
  }, 60_000);
});

/**
 * Where each piece of text really lands on the page. Reads the page streams, follows
 * the save/restore stack (`q`/`Q`) and every transform (`cm`, `Tm`), and records each
 * text run's baseline (`y`, PDF points from the bottom edge) and font size (`Tf`).
 * react-pdf lays text out top down inside nested transforms, so only this composed
 * position says whether a line overlaps another or falls off the page.
 */
type Run = { readonly x: number; readonly y: number; readonly size: number };
type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const matrixOf = (line: string): Matrix => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = line
    .split(/\s+/)
    .slice(0, 6)
    .map(Number);
  return [a, b, c, d, e, f];
};

const pageRuns = (pdf: Buffer): Run[][] => {
  const raw = pdf.toString("latin1");
  const pages: Run[][] = [];
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const start = m.index + m[0].length;
    const body = pdf.subarray(start, raw.indexOf("endstream", start));
    let text: string;
    try {
      text = inflateSync(body).toString("latin1");
    } catch {
      continue; // not a deflated stream
    }
    if (!/\bBT\b/.test(text) || !/ T[Jj]\s*$/m.test(text)) continue;
    const runs: Run[] = [];
    const stack: Matrix[] = [];
    let ctm = IDENTITY;
    let tm = IDENTITY;
    let size = 0;
    for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
      if (line === "q") stack.push(ctm);
      else if (line === "Q") ctm = stack.pop() ?? IDENTITY;
      else if (line.endsWith(" cm")) ctm = times(matrixOf(line), ctm);
      else if (line === "BT") tm = IDENTITY;
      else if (line.endsWith(" Tm")) tm = matrixOf(line);
      else if (line.endsWith(" Tf")) size = Number(line.split(/\s+/)[1]);
      else if (/ T[Jj]$/.test(line)) {
        const at = times(tm, ctm);
        runs.push({ x: at[4], y: at[5], size });
      }
    }
    pages.push(runs);
  }
  return pages;
};

/** A4 height in points. */
const PAGE_HEIGHT = 841.89;

describe("block report PDF layout (AC-1, AC-3)", () => {
  // A business name long enough to wrap, the case that collided with the date and logo.
  const LONG_NAME = "I help market traders sell more by taking orders online.";
  let pages: Run[][] = [];

  beforeAll(async () => {
    pages = pageRuns(
      await reportPdf({
        kind: "blocks",
        toolName: "Beacon",
        business: LONG_NAME,
        date: "2 December 2026",
        blocks: beaconAdvisoryView,
      }),
    );
  }, 60_000);

  it("draws every line of text inside the page", () => {
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const runs of pages)
      for (const run of runs) {
        expect(run.y).toBeGreaterThan(0);
        expect(run.y).toBeLessThan(PAGE_HEIGHT);
      }
  });

  it("puts the footer, beamxsolutions.com and the page number, at the foot of every page", () => {
    for (const runs of pages) {
      // The footer is the only 8 point text in the bottom margin: two runs, one baseline.
      const footer = runs.filter((r) => r.size === 8 && r.y < 56);
      expect(footer).toHaveLength(2);
      const [left, right] = [...footer].sort((a, b) => a.x - b.x);
      expect(left?.y).toBeCloseTo(right?.y ?? 0, 1);
      expect(right!.x - left!.x).toBeGreaterThan(300); // site left, page number right
    }
  });

  it("spaces a wrapped title by at least its font size, so its lines never overlap", () => {
    for (const runs of pages) {
      const title = runs.filter((r) => r.size === 20).map((r) => r.y);
      expect(title.length).toBeGreaterThanOrEqual(2);
      for (let n = 1; n < title.length; n++)
        expect(title[n - 1]! - title[n]!).toBeGreaterThanOrEqual(20);
      // The date sits below the title's last line, clear of its descenders.
      const date = runs.find((r) => r.size === 9);
      expect(Math.min(...title) - date!.y).toBeGreaterThanOrEqual(9);
    }
  });

  it("keeps the big score clear of the verdict line under it", () => {
    const first = pages[0] ?? [];
    const score = first.find((r) => r.size === 28);
    expect(score).toBeDefined();
    // The verdict is the 10 point line nearest the score. When the score's line was
    // too short, the verdict was drawn up over the number, so look both ways.
    const verdict = first
      .filter((r) => r.size === 10)
      .sort((a, b) => Math.abs(a.y - score!.y) - Math.abs(b.y - score!.y))[0];
    expect(score!.y - verdict!.y).toBeGreaterThanOrEqual(12);
  });
});
