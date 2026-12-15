/**
 * An XLSX workbook as markdown tables (spec 0019). The zip's declared unpacked size is
 * checked first (at most 100 MB), so a file that expands hugely is refused before
 * `exceljs` unpacks it; then at most 10 sheets, 5,000 rows a sheet, 50 columns and 500
 * characters a cell are read. No I/O beyond the bytes passed in.
 */
import ExcelJS from "exceljs";
import { SHEET_CAPS, toMarkdownTable } from "./csv";
import { MAX_UNZIPPED_BYTES, zipUnpackedSize } from "./zip";

/** One cell's shown text: a formula's result, a link's text, a date as YYYY-MM-DD. */
export const cellToText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date)
    return Number.isNaN(value.getTime())
      ? ""
      : value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText))
      return v.richText
        .map((part: unknown) =>
          typeof part === "object" && part !== null && "text" in part
            ? String((part as { text: unknown }).text)
            : "",
        )
        .join("");
    if ("result" in v) return cellToText(v.result);
    if ("text" in v) return cellToText(v.text);
    if ("error" in v) return String(v.error);
    return "";
  }
  return String(value);
};

export type XlsxResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: "unreadable" };

export const xlsxToText = async (bytes: Uint8Array): Promise<XlsxResult> => {
  const unpacked = zipUnpackedSize(bytes);
  if (unpacked === null || unpacked > MAX_UNZIPPED_BYTES)
    return { ok: false, reason: "unreadable" };
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(
      bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer,
    );
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const parts: string[] = [];
  book.worksheets.forEach((sheet, index) => {
    if (index === SHEET_CAPS.sheets)
      parts.push(`(Only the first ${SHEET_CAPS.sheets} sheets were read.)`);
    if (index >= SHEET_CAPS.sheets) return;
    const rows: string[][] = [];
    const last = Math.min(sheet.rowCount, SHEET_CAPS.rows);
    for (let r = 1; r <= last; r++) {
      const values = sheet.getRow(r).values;
      const cells = Array.isArray(values) ? values.slice(1) : [];
      rows.push(
        Array.from(
          { length: Math.min(cells.length, SHEET_CAPS.columns) },
          (_, i) => cellToText(cells[i]),
        ),
      );
    }
    const table = toMarkdownTable(rows);
    if (table === "") return;
    const cut = sheet.rowCount > SHEET_CAPS.rows;
    parts.push(
      `## ${sheet.name}\n\n${table}${cut ? `\n\n(Only the first ${SHEET_CAPS.rows} rows were read.)` : ""}`,
    );
  });
  return { ok: true, text: parts.join("\n\n") };
};
