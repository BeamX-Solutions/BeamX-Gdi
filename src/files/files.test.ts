import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { csvToText, parseCsv, toMarkdownTable } from "./csv";
import {
  blobPathname,
  capText,
  cleanName,
  estimateTokens,
  kindOf,
  MAX_FILE_BYTES,
  MAX_TEXT_CHARS,
  refusalOf,
  XLSX_TYPE,
} from "./rules";
import { bytesMatch } from "./sniff";
import { cellToText, xlsxToText } from "./xlsx";
import { zipUnpackedSize } from "./zip";

const bytes = (...b: number[]) => new Uint8Array(b);
const utf8 = (s: string) => new TextEncoder().encode(s);

describe("kindOf", () => {
  it("takes the type from the extension", () => {
    expect(kindOf("Statement.PDF", "application/pdf")).toBe("pdf");
    expect(kindOf("photo.jpeg", "")).toBe("jpg");
    expect(kindOf("book.xlsx", XLSX_TYPE)).toBe("xlsx");
  });
  it("accepts the common CSV labels", () => {
    for (const t of ["text/csv", "application/vnd.ms-excel", "", "text/plain"])
      expect(kindOf("sales.csv", t)).toBe("csv");
  });
  it("refuses other types and a mismatched label", () => {
    expect(kindOf("run.exe", "application/octet-stream")).toBeNull();
    expect(kindOf("notes.docx", "")).toBeNull();
    expect(kindOf("a.pdf", "image/png")).toBeNull();
  });
});

describe("refusalOf", () => {
  const ok = { name: "a.csv", size: 10, type: "text/csv" };
  it("passes a good file", () => expect(refusalOf(ok, 4)).toBeNull());
  it("refuses a big file, an empty one, a sixth one and a wrong type", () => {
    expect(refusalOf({ ...ok, size: MAX_FILE_BYTES + 1 }, 0)).toEqual({
      code: "too_big",
    });
    expect(refusalOf({ ...ok, size: 0 }, 0)).toEqual({ code: "empty" });
    expect(refusalOf(ok, 5)).toEqual({ code: "too_many" });
    expect(refusalOf({ ...ok, name: "a.exe" }, 0)).toEqual({
      code: "wrong_type",
    });
  });
});

describe("cleanName", () => {
  it("drops path parts and control characters", () => {
    expect(cleanName("..\\..\\C:\\x\\bank\u0007 statement.pdf")).toBe(
      "bank statement.pdf",
    );
    expect(cleanName("/etc/passwd")).toBe("passwd");
  });
  it("is never empty and at most 200 characters", () => {
    expect(cleanName("  ")).toBe("file");
    expect(cleanName("..")).toBe("file");
    expect(cleanName("a".repeat(300))).toHaveLength(200);
  });
});

describe("helpers", () => {
  it("builds the blob path, estimates tokens and caps text", () => {
    expect(blobPathname("u", "f")).toBe("files/u/f");
    expect(estimateTokens("abcde")).toBe(2);
    expect(capText("x".repeat(MAX_TEXT_CHARS + 5))).toHaveLength(
      MAX_TEXT_CHARS,
    );
  });
});

describe("bytesMatch", () => {
  it("checks each signature", () => {
    expect(bytesMatch(utf8("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(
      bytesMatch(
        bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
        "image/png",
      ),
    ).toBe(true);
    expect(bytesMatch(bytes(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(true);
    expect(bytesMatch(bytes(0x50, 0x4b, 0x03, 0x04), XLSX_TYPE)).toBe(true);
    expect(bytesMatch(utf8("a,b\n1,2"), "text/csv")).toBe(true);
  });
  it("refuses a renamed executable", () => {
    const exe = bytes(0x4d, 0x5a, 0x90, 0x00);
    expect(bytesMatch(exe, "application/pdf")).toBe(false);
    expect(bytesMatch(exe, "text/csv")).toBe(false);
    expect(bytesMatch(bytes(0xc3, 0x28), "text/csv")).toBe(false);
  });
});

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, CRLF and a BOM", () => {
    expect(parseCsv('\uFEFFname,note\r\n"Ada, Ltd","said ""hi"""\r\n')).toEqual(
      [
        ["name", "note"],
        ["Ada, Ltd", 'said "hi"'],
      ],
    );
  });
  it("guesses a semicolon delimiter", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
  it("stops at the row cap", () => {
    expect(parseCsv("a\n1\n2\n3", 2)).toHaveLength(2);
  });
});

describe("toMarkdownTable and csvToText", () => {
  it("writes a header, a rule and padded rows, escaping pipes", () => {
    expect(toMarkdownTable([["Month", "Sales"], ["Jan", "1|2"], ["Feb"]])).toBe(
      "| Month | Sales |\n| --- | --- |\n| Jan | 1\\|2 |\n| Feb |  |",
    );
  });
  it("is empty for empty input", () => {
    expect(csvToText("")).toBe("");
  });
  it("notes when rows were cut", () => {
    const big = [
      "n",
      ...Array.from({ length: 5001 }, (_, i) => String(i)),
    ].join("\n");
    expect(csvToText(big)).toMatch(/Only the first 5000 rows/);
  });
});

describe("xlsx", () => {
  it("reads cell kinds as text", () => {
    expect(cellToText({ formula: "A1*2", result: 42 })).toBe("42");
    expect(cellToText({ richText: [{ text: "Ada " }, { text: "Ltd" }] })).toBe(
      "Ada Ltd",
    );
    expect(cellToText(new Date("2026-01-31T00:00:00Z"))).toBe("2026-01-31");
    expect(cellToText(null)).toBe("");
  });
  it("reads a workbook into markdown tables", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Sales");
    sheet.addRow(["Month", "Revenue"]);
    sheet.addRow(["Jan", 120000]);
    book.addWorksheet("Empty");
    const buffer = await book.xlsx.writeBuffer();
    const result = await xlsxToText(new Uint8Array(buffer as ArrayBuffer));
    expect(result).toEqual({
      ok: true,
      text: "## Sales\n\n| Month | Revenue |\n| --- | --- |\n| Jan | 120000 |",
    });
  });
});

describe("zipUnpackedSize", () => {
  it("is null for bytes that are not a zip", () => {
    expect(
      zipUnpackedSize(utf8("not a zip at all, just some text here")),
    ).toBeNull();
  });
  it("refuses a non zip as an unreadable workbook", async () => {
    expect(await xlsxToText(utf8("PK nope"))).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });
  it("sums the declared sizes of a real workbook", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("A").addRow(["x"]);
    const buffer = new Uint8Array(
      (await book.xlsx.writeBuffer()) as ArrayBuffer,
    );
    const size = zipUnpackedSize(buffer);
    expect(size).toBeGreaterThan(buffer.length);
  });
});
