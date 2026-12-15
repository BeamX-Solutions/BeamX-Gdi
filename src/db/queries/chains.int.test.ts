import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../client";
import { toolRun } from "../schema";
import {
  completeFromAnswers,
  guestTracker,
  runWithAnswers,
  unwrap,
} from "../test/helpers";
import * as chains from "./chains";
import * as conversations from "./conversations";
import * as credits from "./credits";
import * as runs from "./runs";

// Spec 0020: the run a run follows, and the reads behind the next step card.

const tracker = guestTracker();
afterAll(() => tracker.cleanup());

const completedStellar = async (userId: string) => {
  const { conv, run } = await runWithAnswers(userId);
  unwrap(await completeFromAnswers(userId, run.id));
  return { conv, run };
};

const startLuna = async (
  userId: string,
  conversationId: string,
  sourceRunId: string | null,
) => {
  await credits.ensureAccount(userId, 1_000);
  return unwrap(
    await credits.startRunWithHold(
      userId,
      conversationId,
      "luna",
      "1",
      10,
      sourceRunId,
    ),
  ).run;
};

describe("startRunWithHold with a source run (AC-3, AC-10, AC-11)", () => {
  it("links the owner's completed run", async () => {
    const userId = await tracker.guest();
    const { conv, run } = await completedStellar(userId);
    const luna = await startLuna(userId, conv.id, run.id);
    expect(luna.sourceRunId).toBe(run.id);
    expect(await chains.sourceOf(userId, luna.id)).toBe(run.id);
  });

  it("links nothing for another user's run, but still starts", async () => {
    const owner = await tracker.guest();
    const other = await tracker.guest();
    const { run } = await completedStellar(owner);
    const conv = await conversations.create(other);
    const luna = await startLuna(other, conv.id, run.id);
    expect(luna.sourceRunId).toBeNull();
  });

  it("links nothing for a run that is not completed", async () => {
    const userId = await tracker.guest();
    const { conv, run } = await runWithAnswers(userId);
    const next = await conversations.create(userId);
    const luna = await startLuna(userId, next.id, run.id);
    expect(luna.sourceRunId).toBeNull();
    expect(conv.id).not.toBe(next.id);
  });

  it("clears the link when the source run is deleted, keeping the run", async () => {
    const userId = await tracker.guest();
    const { run } = await completedStellar(userId);
    const next = await conversations.create(userId);
    const luna = await startLuna(userId, next.id, run.id);
    await db.delete(toolRun).where(eq(toolRun.id, run.id));
    const after = unwrap(await runs.get(userId, luna.id));
    expect(after.run.sourceRunId).toBeNull();
  });
});

describe("chain reads", () => {
  it("completedRun reads only the owner's completed runs (AC-10)", async () => {
    const userId = await tracker.guest();
    const stranger = await tracker.guest();
    const { run } = await completedStellar(userId);
    expect(await chains.completedRun(userId, run.id)).toMatchObject({
      id: run.id,
      toolId: "stellar",
    });
    expect(await chains.completedRun(stranger, run.id)).toBeNull();
  });

  it("latestCompleted picks the newest source run in the window (AC-6)", async () => {
    const userId = await tracker.guest();
    await completedStellar(userId);
    const { run: newer } = await completedStellar(userId);
    const since = new Date(Date.now() - 60_000).toISOString();
    expect(
      (await chains.latestCompleted(userId, ["stellar", "beacon"], since))?.id,
    ).toBe(newer.id);
    const future = new Date(Date.now() + 60_000).toISOString();
    expect(
      await chains.latestCompleted(userId, ["stellar"], future),
    ).toBeNull();
  });

  it("laterRun finds a plan started after the report (AC-7)", async () => {
    const userId = await tracker.guest();
    const { conv, run } = await completedStellar(userId);
    const source = await chains.completedRun(userId, run.id);
    expect(
      await chains.laterRun(userId, "luna", source!.completedAt),
    ).toBeNull();
    const luna = await startLuna(userId, conv.id, run.id);
    expect(
      await chains.laterRun(userId, "luna", source!.completedAt),
    ).toMatchObject({ id: luna.id, status: "in_progress" });
  });
});
