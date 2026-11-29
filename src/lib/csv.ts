/**
 * Small RFC 4180 CSV reader and writer (quotes, escaped quotes, commas and newlines inside quotes, BOM).
 *
 * Spreadsheet formula injection: a cell starting with = + - @ (or tab / carriage return) can run as a
 * formula when the file is opened in Excel or Sheets. `neutralise` prefixes such values with an
 * apostrophe. Apply it to free-text values on import and to every cell on export.
 */

/** keepBlank: keep blank lines, so row numbers match what the person sees in a spreadsheet. */
export function parseCsv(text: string, { keepBlank = false } = {}): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
    } else if (c === '"' && cell === "") {
      quoted = true;
    } else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }
  if (quoted) throw new Error("The file has an unclosed quote");
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  // Drop blank lines (unless asked to keep them).
  return keepBlank ? rows : rows.filter((r) => r.some((v) => v.trim() !== ""));
}

/** Header row → objects keyed by normalised header ("Join date" → "join_date"). */
export function csvToObjects(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { headers: [], rows: [] };
  const headers = header.map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, ""),
  );
  return {
    headers,
    rows: body.map((cells) => Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? "").trim()]))),
  };
}

const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralise(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Write rows as CSV with every cell neutralised. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map((v) => quote(neutralise(v == null ? "" : String(v)))).join(",")).join("\r\n") + "\r\n";
}
