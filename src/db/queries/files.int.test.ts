import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../client";
import { newId } from "../id";
import { file, toolRunAnswer } from "../schema";
import { guestTracker, runWithAnswers, unwrap } from "../test/helpers";
import * as files from "./files";
import * as runs from "./runs";

// Spec 0019: the five file rule, ownership, and the answer's file link.

const tracker = guestTracker();
afterAll(() => tracker.cleanup());

const upload = (userId: string, conversationId: string, fileId = newId()) =>
  files.createUpload({
    userId,
    conversationId,
    fileId,
    blobPathname: `files/${userId}/${fileId}`,
    name: "sales.csv",
    contentType: "text/csv",
    sizeBytes: 100,
  });

describe("files queries (spec 0019)", () => {
  it("creates the chat on first upload and refuses another owner's chat", async () => {
    const [a, b] = await Promise.all([tracker.guest(), tracker.guest()]);
    const chat = newId();
    expect((await upload(a, chat)).ok).toBe(true);
    const other = await upload(b, chat);
    expect(other.ok ? null : other.error.code).toBe("other_owner");
  });

  it("holds a chat to five files, even when uploads race", async () => {
    const a = await tracker.guest();
    const chat = newId();
    const results = await Promise.all(
      Array.from({ length: 7 }, () => upload(a, chat)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(
      results
        .flatMap((r) => (r.ok ? [] : [r.error.code]))
        .every((c) => c === "too_many"),
    ).toBe(true);
    expect(await files.listForChat(a, chat)).toHaveLength(5);
  });

  it("shows a file only to its owner, and removes it only for its owner", async () => {
    const [a, b] = await Promise.all([tracker.guest(), tracker.guest()]);
    const id = newId();
    unwrap(await upload(a, newId(), id));
    expect(await files.getOwned(b, id)).toBeNull();
    expect((await files.getOwned(a, id))?.originalName).toBe("sales.csv");
    expect(await files.removeRow(b, id)).toBe(false);
    expect(await files.removeRow(a, id)).toBe(true);
    expect(await files.getOwned(a, id)).toBeNull();
  });

  it("returns ready texts newest first and leaves other files out", async () => {
    const a = await tracker.guest();
    const chat = newId();
    const [first, second, unread] = [newId(), newId(), newId()];
    for (const id of [first, second, unread]) unwrap(await upload(a, chat, id));
    for (const [id, text] of [
      [first, "old"],
      [second, "new"],
    ] as const)
      await db
        .update(file)
        .set({ status: "ready", extractedText: text, extractedTokens: 1 })
        .where(eq(file.id, id));
    const ready = await files.readyTexts(a, chat);
    expect(ready.map((f) => f.text)).toEqual(["new", "old"]);
  });

  it("links a file answer to the user's own file only, and clears it on delete", async () => {
    const [a, b] = await Promise.all([tracker.guest(), tracker.guest()]);
    const { conv, run } = await runWithAnswers(a, "stellar", "1", {});
    const mine = newId();
    const theirs = newId();
    unwrap(await upload(a, conv.id, mine));
    unwrap(await upload(b, newId(), theirs));
    unwrap(await runs.saveAnswer(a, run.id, "q1", "x", "file", mine));
    unwrap(await runs.saveAnswer(a, run.id, "q2", "y", "file", theirs));
    unwrap(await runs.saveAnswer(a, run.id, "q3", "z", "chat", mine));
    const linkOf = async (questionId: string) =>
      (
        await db
          .select({ fileId: toolRunAnswer.fileId })
          .from(toolRunAnswer)
          .where(
            and(
              eq(toolRunAnswer.runId, run.id),
              eq(toolRunAnswer.questionId, questionId),
            ),
          )
      )[0]?.fileId;
    expect(await linkOf("q1")).toBe(mine);
    expect(await linkOf("q2")).toBeNull();
    expect(await linkOf("q3")).toBeNull();
    await files.removeRow(a, mine);
    expect(await linkOf("q1")).toBeNull();
  });
});
