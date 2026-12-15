import { describe, expect, it } from "vitest";
import { planUpload } from "./upload-payload";

const USER = "0193b3a0-0000-7000-8000-00000000000a";
const FILE = "0193b3a0-0000-7000-8000-00000000000b";
const CHAT = "0193b3a0-0000-7000-8000-00000000000c";
const path = `files/${USER}/${FILE}`;
const payload = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    conversationId: CHAT,
    fileId: FILE,
    name: "sales.csv",
    size: 1200,
    contentType: "application/vnd.ms-excel",
    ...over,
  });

describe("planUpload", () => {
  it("plans the row with the stored type and a clean name", () => {
    expect(planUpload(USER, path, payload({ name: "../x/sales.csv" }))).toEqual(
      {
        ok: true,
        row: {
          fileId: FILE,
          conversationId: CHAT,
          blobPathname: path,
          name: "sales.csv",
          contentType: "text/csv",
          sizeBytes: 1200,
        },
      },
    );
  });
  it("refuses another user's path", () => {
    const other = `files/0193b3a0-0000-7000-8000-00000000000d/${FILE}`;
    expect(planUpload(USER, other, payload())).toEqual({
      ok: false,
      status: 400,
    });
  });
  it("refuses a bad payload, a wrong type and a big file", () => {
    expect(planUpload(USER, path, "{")).toEqual({ ok: false, status: 400 });
    expect(planUpload(USER, path, null)).toEqual({ ok: false, status: 400 });
    expect(planUpload(USER, path, payload({ name: "a.exe" }))).toEqual({
      ok: false,
      status: 415,
    });
    expect(planUpload(USER, path, payload({ size: 11 * 1024 * 1024 }))).toEqual(
      { ok: false, status: 413 },
    );
    expect(planUpload(USER, path, payload({ size: 0 }))).toEqual({
      ok: false,
      status: 400,
    });
  });
});
