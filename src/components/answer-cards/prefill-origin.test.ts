import { describe, expect, it } from "vitest";
import { prefillOrigins } from "./prefill-origin";

// Spec 0012, AC-7.

describe("prefillOrigins", () => {
  it("labels each item when the card mixes the profile and the chat", () => {
    expect(
      prefillOrigins([{ source: "profile" }, { source: "chat" }, {}]),
    ).toEqual(["From your profile", "From our chat", "From our chat"]);
  });

  it("shows no item labels when every item has one source", () => {
    expect(
      prefillOrigins([{ source: "profile" }, { source: "profile" }]),
    ).toEqual([null, null]);
    expect(prefillOrigins([{}, { source: "chat" }])).toEqual([null, null]);
  });
});

describe("prefillOrigins, carried answers (spec 0020, AC-4)", () => {
  it("always labels an item carried from an earlier run with its tool", () => {
    expect(
      prefillOrigins([
        { source: "run", fromTool: "Stellar" },
        { source: "run", fromTool: "Stellar" },
      ]),
    ).toEqual(["From your Stellar report", "From your Stellar report"]);
    expect(
      prefillOrigins([
        { source: "chat" },
        { source: "run", fromTool: "Beacon" },
      ]),
    ).toEqual(["From our chat", "From your Beacon report"]);
  });
});
