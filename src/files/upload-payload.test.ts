import { describe, expect, it } from "vitest";
import { isRepeatUpload, planUpload } from "./upload-payload";

const USER = "0193b3a0-0000-7000-8000-00000000000a";
const FILE = "0193b3a0-0000-7000-8000-00000000000b";
const CHAT = "0193b3a0-0000-7000-8000-00000000000c";
const path = `files/${USER}/${FILE}`;
const payload = (over: Record<string, unknown> = {}) => ({
  conversationId: CHAT,
  fileId: FILE,
  name: "sales.csv",
  size: 1200,
  contentType: "application/vnd.ms-excel",
  ...over,
});

describe("planUpload", () => {
  it("plans the row with the stored type, a clean name and the server's key", () => {
    expect(planUpload(USER, payload({ name: "../x/sales.csv" }))).toEqual({
      ok: true,
      row: {
        fileId: FILE,
        conversationId: CHAT,
        blobPathname: path,
        name: "sales.csv",
        contentType: "text/csv",
        sizeBytes: 1200,
      },
    });
  });
  it("keys the object under the session user, whatever the body says", () => {
    const plan = planUpload(USER, payload({ pathname: "files/other/x" }));
    expect(plan.ok && plan.row.blobPathname).toBe(path);
  });
  it("refuses a bad body, a wrong type and a big file", () => {
    expect(planUpload(USER, "{")).toEqual({ ok: false, status: 400 });
    expect(planUpload(USER, null)).toEqual({ ok: false, status: 400 });
    expect(planUpload(USER, payload({ name: "a.exe" }))).toEqual({
      ok: false,
      status: 415,
    });
    expect(planUpload(USER, payload({ size: 11 * 1024 * 1024 }))).toEqual({
      ok: false,
      status: 413,
    });
    expect(planUpload(USER, payload({ size: 0 }))).toEqual({
      ok: false,
      status: 400,
    });
  });
});

describe("isRepeatUpload", () => {
  const row = {
    conversationId: CHAT,
    contentType: "text/csv",
    sizeBytes: 1200,
  };
  const existing = { ...row, status: "uploaded", messageId: null };
  it("is a repeat for the same unsent file in the same chat", () => {
    expect(isRepeatUpload(existing, row)).toBe(true);
  });
  it("is not a repeat once sent, read, moved or changed", () => {
    expect(isRepeatUpload({ ...existing, messageId: "m1" }, row)).toBe(false);
    expect(isRepeatUpload({ ...existing, status: "ready" }, row)).toBe(false);
    expect(isRepeatUpload({ ...existing, conversationId: "x" }, row)).toBe(
      false,
    );
    expect(isRepeatUpload({ ...existing, sizeBytes: 99 }, row)).toBe(false);
  });
});
