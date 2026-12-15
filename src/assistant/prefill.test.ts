import { describe, expect, it } from "vitest";
import { getTool } from "@/tools/registry";
import {
  PREFILL_OFFER_TITLES,
  prefillOffers,
  prefillOfferTitle,
} from "./prefill";

// Spec 0012, AC-6 and AC-7: profile facts beside chat facts on the prefill card.

const beacon = (() => {
  const found = getTool("beacon");
  if (!found.ok) throw new Error("beacon is not registered");
  return found.value;
})();

const profile = [
  { key: "business_name", value: "Ada Foods" },
  { key: "industry", value: "restaurants" },
  { key: "years_in_business", value: { min: 1, max: 2 } },
];

describe("prefillOffers", () => {
  it("offers mapped profile facts for unanswered questions, in question order", () => {
    expect(prefillOffers(beacon, {}, [], profile)).toEqual([
      { questionId: "business_name", value: "Ada Foods", source: "profile" },
      { questionId: "industry", value: "food-and-beverage", source: "profile" },
      {
        questionId: "years_in_business",
        value: "1-3-years",
        source: "profile",
      },
    ]);
  });

  it("lets a chat fact win for the same question", () => {
    const offers = prefillOffers(
      beacon,
      {},
      [{ questionId: "business_name", value: "Ada's Kitchen" }],
      profile,
    );
    expect(offers[0]).toEqual({
      questionId: "business_name",
      value: "Ada's Kitchen",
      source: "chat",
    });
  });

  it("skips answered questions and facts no option covers", () => {
    expect(
      prefillOffers(
        beacon,
        { business_name: "Saved" },
        [],
        [
          { key: "business_name", value: "Ada Foods" },
          { key: "industry", value: "real_estate" },
          { key: "years_in_business", value: "garbage" },
        ],
      ),
    ).toEqual([]);
  });
});

describe("prefillOfferTitle (AC-7)", () => {
  it("names one source, or both", () => {
    const p = { questionId: "a", value: "x", source: "profile" } as const;
    const c = { questionId: "b", value: "y", source: "chat" } as const;
    expect(prefillOfferTitle([p])).toBe(PREFILL_OFFER_TITLES.profile);
    expect(prefillOfferTitle([c])).toBe(PREFILL_OFFER_TITLES.chat);
    expect(prefillOfferTitle([p, c])).toBe(PREFILL_OFFER_TITLES.both);
  });
});

// Spec 0020, AC-4 and AC-5: answers carried from an earlier run.
describe("prefillOffers with an earlier run", () => {
  const luna = (() => {
    const found = getTool("luna");
    if (!found.ok) throw new Error("luna is not registered");
    return found.value;
  })();
  const run = {
    toolName: "Stellar",
    facts: [
      { questionId: "business-name", value: "From the report" },
      { questionId: "core-problem-solved", value: "Fresh bread every morning" },
    ],
  };

  it("offers run facts after chat and profile, labelled with the tool", () => {
    const offers = prefillOffers(
      luna,
      {},
      [{ questionId: "business-name", value: "Ada Bakes" }],
      [],
      run,
    );
    expect(offers).toEqual([
      { questionId: "business-name", value: "Ada Bakes", source: "chat" },
      {
        questionId: "core-problem-solved",
        value: "Fresh bread every morning",
        source: "run",
        fromTool: "Stellar",
      },
    ]);
  });

  it("lets a profile fact win over the run for the same question", () => {
    const offers = prefillOffers(
      luna,
      {},
      [],
      [{ key: "business_name", value: "Ada Foods" }],
      run,
    );
    expect(offers[0]).toMatchObject({
      questionId: "business-name",
      source: "profile",
    });
  });

  it("titles a card of run facts alone with the report", () => {
    const offers = prefillOffers(luna, {}, [], [], run);
    expect(prefillOfferTitle(offers)).toBe("From your Stellar report");
  });
});

describe("prefillOffers with files (spec 0019, AC-5)", () => {
  const F1 = "0190a000-0000-7000-8000-0000000000f1";
  const F2 = "0190a000-0000-7000-8000-0000000000f2";
  const fact = (
    questionId: string,
    value: string,
    fileId = F1,
    fileName = "sales.csv",
  ) => ({ questionId, value, fileId, fileName }) as const;

  it("offers file facts with their file, after the chat and before the profile", () => {
    const offers = prefillOffers(
      beacon,
      {},
      [{ questionId: "business_name", value: "Said in chat" }],
      profile,
      null,
      [fact("business_name", "From file"), fact("industry", "retail")],
    );
    expect(offers[0]).toMatchObject({ source: "chat", value: "Said in chat" });
    expect(offers[1]).toEqual({
      questionId: "industry",
      value: "retail",
      source: "file",
      fileId: F1,
      fromFile: "sales.csv",
    });
  });

  it("titles a card from one file with its name, from several files plainly", () => {
    const one = prefillOffers(beacon, {}, [], [], null, [
      fact("business_name", "Ada Foods"),
    ]);
    expect(prefillOfferTitle(one)).toBe("From your file: sales.csv");
    const two = prefillOffers(beacon, {}, [], [], null, [
      fact("business_name", "Ada Foods"),
      fact("industry", "retail", F2, "plan.pdf"),
    ]);
    expect(prefillOfferTitle(two)).toBe("From your files");
  });
});
