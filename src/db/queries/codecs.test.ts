import { describe, expect, it } from "vitest";
import {
  decodeCursor,
  decodeListCursor,
  dedupeById,
  encodeCursor,
  encodeListCursor,
  isTimestamp,
  isUuid,
} from "./codecs";

const ID = "0196b4a0-0000-7000-8000-000000000000";
const b64 = (s: string) => Buffer.from(s).toString("base64url");

describe("message cursor", () => {
  it("round trips a seq", () => {
    expect(decodeCursor(encodeCursor(42))).toBe(42);
  });

  it.each(["0", "-1", "1.5", "1e3", "0x10", " 5", "", "abc", "9".repeat(20)])(
    "refuses %j",
    (raw) => {
      expect(decodeCursor(b64(raw))).toBeNull();
    },
  );
});

describe("isTimestamp", () => {
  it.each([
    "2026-11-18 06:08:07.123456+00",
    "2026-11-18 06:08:07+01",
    "2026-11-18T06:08:07Z",
    "2026-11-18T06:08:07.5-05:30",
    "2028-02-29 00:00:00+00",
  ])("accepts %j", (value) => {
    expect(isTimestamp(value)).toBe(true);
  });

  it.each([
    "2026-02-31 10:00:00+00",
    "2027-02-29 10:00:00+00",
    "2026-13-01 10:00:00+00",
    "2026-11-18 24:00:00+00",
    "2026-11-18 06:08:07",
    "2026-11-18 06:08:07.1234567+00",
    "yesterday",
    "",
  ])("refuses %j", (value) => {
    expect(isTimestamp(value)).toBe(false);
  });
});

describe("isUuid", () => {
  it("accepts a UUID and refuses junk", () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid("")).toBe(false);
  });
});

describe("list cursor", () => {
  it("round trips the last row of a page", () => {
    const row = { lastMessageAt: "2026-11-18 06:08:07.123456+00", id: ID };
    expect(decodeListCursor(encodeListCursor(row))).toEqual([
      row.lastMessageAt,
      row.id,
    ]);
  });

  it.each([
    ["not base64 JSON", "nope"],
    ["a bad timestamp", b64(JSON.stringify(["2026-02-31 10:00:00+00", ID]))],
    ["a bad id", b64(JSON.stringify(["2026-11-18 06:08:07+00", "x"]))],
    ["the wrong shape", b64(JSON.stringify({ at: "2026-11-18", id: ID }))],
    ["too many items", b64(JSON.stringify(["2026-11-18 06:08:07+00", ID, 1]))],
  ])("refuses %s", (_label, cursor) => {
    expect(decodeListCursor(cursor)).toBeNull();
  });
});

describe("dedupeById", () => {
  it("keeps the last entry's content at the first entry's position", () => {
    expect(
      dedupeById([
        { id: "a", v: 1 },
        { id: "b", v: 2 },
        { id: "a", v: 3 },
      ]),
    ).toEqual([
      { id: "a", v: 3 },
      { id: "b", v: 2 },
    ]);
  });

  it("returns an empty list unchanged", () => {
    expect(dedupeById([])).toEqual([]);
  });
});
