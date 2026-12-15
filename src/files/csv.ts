/**
 * A small CSV parser (RFC 4180: quoted fields, doubled quotes, CRLF or LF) and a
 * markdown table writer. Pure; no model reads a CSV (spec 0019).
 */

export const SHEET_CAPS = {
  sheets: 10,
  rows: 5000,
  columns: 50,
  cellChars: 500,
} as const;

/** Rows of cells, stopping after `maxRows`. A BOM and a trailing newline are ignored. */
export const parseCsv = (
  text: string,
  maxRows: number = SHEET_CAPS.rows,
): string[][] => {
  const src = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const delimiter = guessDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      if (rows.length >= maxRows) return rows;
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};

/** Comma, semicolon or tab: whichever appears most in the first line. */
const guessDelimiter = (text: string): string => {
  const end = text.search(/\r|\n/);
  const first = end === -1 ? text : text.slice(0, end);
  const counts = [",", ";", "\t"].map(
    (d) => [d, first.split(d).length - 1] as const,
  );
  const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : ",";
};

const cellText = (value: string): string =>
  value
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SHEET_CAPS.cellChars)
    .replace(/\|/g, "\\|");

/**
 * Rows as a markdown table: the first row is the header, at most 50 columns, empty
 * rows dropped. Empty input gives "".
 */
export const toMarkdownTable = (
  rows: readonly (readonly string[])[],
): string => {
  const kept = rows
    .map((r) => r.slice(0, SHEET_CAPS.columns).map(cellText))
    .filter((r) => r.some((c) => c !== ""));
  const [head, ...body] = kept;
  if (!head) return "";
  const width = Math.max(...kept.map((r) => r.length));
  const pad = (r: readonly string[]) =>
    `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [
    pad(head),
    `| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
    ...body.map(pad),
  ].join("\n");
};

/** A CSV file's text as one markdown table, with a note when rows were cut. */
export const csvToText = (text: string): string => {
  const rows = parseCsv(text, SHEET_CAPS.rows + 1);
  const cut = rows.length > SHEET_CAPS.rows;
  const table = toMarkdownTable(rows.slice(0, SHEET_CAPS.rows));
  return cut
    ? `${table}\n\n(Only the first ${SHEET_CAPS.rows} rows were read.)`
    : table;
};
