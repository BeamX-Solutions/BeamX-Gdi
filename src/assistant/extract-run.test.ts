import { describe, expect, it } from "vitest";
import type { ToolQuestion } from "@/tools/registry";
import {
  CARRY_MAX_CHARS,
  carryText,
  sourceAnswerLines,
  withoutToolNames,
} from "./extract-run";

// Spec 0020, AC-4: the earlier run as the carry over call reads it.

const questions: readonly ToolQuestion[] = [
  {
    kind: "single",
    id: "stage",
    prompt: "How far along is the idea?",
    options: [
      { value: "idea", label: "Just an idea" },
      { value: "testing", label: "Testing with customers" },
    ],
  },
  {
    kind: "text",
    id: "customer",
    prompt: "Who is your customer?",
    input: "text",
  },
];

const source = (reportText = "Score 62 out of 100.") => ({
  toolName: "Stellar",
  questions,
  answers: [
    { questionId: "customer", value: "Office workers in Ibadan" },
    { questionId: "stage", value: "testing" },
    { questionId: "gone", value: "an answer to a removed question" },
  ],
  reportText,
});

describe("sourceAnswerLines", () => {
  it("writes each answer in plain words, in question order", () => {
    expect(sourceAnswerLines(source())).toEqual([
      "How far along is the idea? Testing with customers",
      "Who is your customer? Office workers in Ibadan",
    ]);
  });
});

describe("carryText", () => {
  it("holds the answers, then the report", () => {
    const text = carryText(source());
    expect(text).toContain("Answers the client gave in Stellar:");
    expect(text.indexOf("Office workers")).toBeLessThan(
      text.indexOf("Score 62"),
    );
  });

  it("is cut at the character cap", () => {
    expect(carryText(source("x".repeat(50_000)))).toHaveLength(CARRY_MAX_CHARS);
  });
});

describe("withoutToolNames", () => {
  it("drops a text answer that is only one of our own names", () => {
    const facts = [
      { questionId: "business_name", value: " Stellar " },
      { questionId: "industry", value: "food" },
      { questionId: "goals", value: ["beacon"] },
      { questionId: "staff", value: 3 },
      { questionId: "pitch", value: "Fresh bread, Stellar service" },
    ];
    expect(
      withoutToolNames(facts, ["Luna", "Stellar", "BeamX"]).map(
        (f) => f.questionId,
      ),
    ).toEqual(["industry", "goals", "staff", "pitch"]);
  });
});
