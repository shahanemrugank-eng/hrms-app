/**
 * Turn rows from any device's CSV or Excel export into punches, using a saved column mapping.
 * Pure: no database, no clock. Times stay wall-clock ("2026-11-18T09:00:00"); the database reads them in the
 * device's (or company's) time zone, so this file never converts time zones.
 *
 * Layouts
 * - "punch": one row per punch: pin + date-time (one column, or a date and a time column) + optional direction.
 * - "day":   one row per person and day: pin + date + in time + out time. An out time earlier than the in
 *            time is the next morning (a night shift).
 */
import { z } from "zod";

export type Cell = string | number | boolean | Date | null | undefined;

export const DATE_FORMATS = ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const DEFAULT_IN_VALUES = ["in", "i", "0", "check in", "checkin", "c/in", "entry", "duty on"];
export const DEFAULT_OUT_VALUES = ["out", "o", "1", "check out", "checkout", "c/out", "exit", "duty off"];

const column = z.string().trim().min(1).max(80);
export const mappingSchema = z.discriminatedUnion("layout", [
  z.object({
    layout: z.literal("punch"),
    pin: column,
    datetime: column.optional(),
    date: column.optional(),
    time: column.optional(),
    direction: column.optional(),
    in_values: z.array(z.string().trim().toLowerCase().max(30)).max(20).optional(),
    out_values: z.array(z.string().trim().toLowerCase().max(30)).max(20).optional(),
  }),
  z.object({ layout: z.literal("day"), pin: column, date: column, in: column, out: column }),
]);
export type Mapping = z.infer<typeof mappingSchema>;

export interface ParsedPunch {
  row: number;
  pin: string;
  /** Wall-clock "YYYY-MM-DDTHH:mm:ss". */
  time: string;
  direction: "in" | "out" | "unknown";
  /** The mapped cells only, for the record. Nothing else from the file is kept. */
  cells: Record<string, string>;
}

export interface ParseResult {
  /** Data rows read (excluding the header and blank rows). */
  total: number;
  punches: ParsedPunch[];
  errors: { row: number; error: string }[];
}

export const MAX_ROWS = 10_000;

interface Ymd {
  y: number;
  m: number;
  d: number;
}
interface Hms {
  h: number;
  mi: number;
  s: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymdString = (v: Ymd) => `${v.y}-${pad(v.m)}-${pad(v.d)}`;
const stamp = (v: Ymd, t: Hms) => `${ymdString(v)}T${pad(t.h)}:${pad(t.mi)}:${pad(t.s)}`;

function validYmd(v: Ymd): Ymd {
  const dt = new Date(Date.UTC(v.y, v.m - 1, v.d));
  if (v.m < 1 || v.m > 12 || dt.getUTCFullYear() !== v.y || dt.getUTCMonth() !== v.m - 1 || dt.getUTCDate() !== v.d) {
    throw new Error("Invalid date");
  }
  return v;
}

function nextDay(v: Ymd): Ymd {
  const dt = new Date(Date.UTC(v.y, v.m - 1, v.d + 1));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** Excel stores dates as days since 1899-12-30 and times as a fraction of a day. */
function fromSerial(serial: number): { date: Ymd; time: Hms } {
  const ms = Math.round(serial * 86_400_000);
  const dt = new Date(Date.UTC(1899, 11, 30) + ms);
  return {
    date: { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() },
    time: { h: dt.getUTCHours(), mi: dt.getUTCMinutes(), s: dt.getUTCSeconds() },
  };
}

/** Excel dates arrive as Date objects whose UTC fields are the wall-clock value in the sheet. */
function fromDate(dt: Date): { date: Ymd; time: Hms } {
  if (Number.isNaN(dt.getTime())) throw new Error("Invalid date");
  return {
    date: { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() },
    time: { h: dt.getUTCHours(), mi: dt.getUTCMinutes(), s: dt.getUTCSeconds() },
  };
}

export function parseDate(text: string, format: DateFormat): Ymd {
  const t = text.trim();
  // ISO dates are unambiguous whatever the template says.
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (iso) return validYmd({ y: +iso[1]!, m: +iso[2]!, d: +iso[3]! });
  const parts = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
  if (!parts || format === "YYYY-MM-DD") throw new Error(`Date "${t}" does not match ${format}`);
  const y = parts[3]!.length === 2 ? 2000 + +parts[3]! : +parts[3]!;
  const [a, b] = [+parts[1]!, +parts[2]!];
  const v = format === "DD/MM/YYYY" ? { y, m: b, d: a } : { y, m: a, d: b };
  if (v.m > 12) throw new Error(`Date "${t}" has month ${v.m}: check the date format (${format})`);
  return validYmd(v);
}

export function parseTime(text: string): Hms {
  const t = text.trim().toLowerCase();
  const m = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\.\d+)?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(t);
  if (!m) throw new Error(`Time "${text.trim()}" is not a time`);
  let h = +m[1]!;
  const mi = +m[2]!;
  const s = m[3] ? +m[3] : 0;
  const ampm = m[4]?.replace(/\./g, "");
  if (ampm) {
    if (h < 1 || h > 12) throw new Error(`Time "${text.trim()}" is not a time`);
    h = (h % 12) + (ampm === "pm" ? 12 : 0);
  }
  if (h > 23 || mi > 59 || s > 59) throw new Error(`Time "${text.trim()}" is not a time`);
  return { h, mi, s };
}

function cellText(c: Cell): string {
  if (c == null) return "";
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? "" : c.toISOString();
  return String(c).trim();
}

function readDate(c: Cell, format: DateFormat): Ymd {
  if (c instanceof Date) return fromDate(c).date;
  if (typeof c === "number") return fromSerial(c).date;
  return parseDate(cellText(c), format);
}

function readTime(c: Cell): Hms {
  if (c instanceof Date) return fromDate(c).time;
  if (typeof c === "number") return fromSerial(c % 1).time;
  return parseTime(cellText(c));
}

export function readDateTime(c: Cell, format: DateFormat): string {
  if (c instanceof Date) {
    const v = fromDate(c);
    return stamp(v.date, v.time);
  }
  if (typeof c === "number") {
    const v = fromSerial(c);
    return stamp(v.date, v.time);
  }
  const t = cellText(c);
  const m = /^(\S+)(?:[T\s]+)(.+)$/.exec(t);
  if (!m) throw new Error(`"${t}" needs a date and a time`);
  return stamp(parseDate(m[1]!, format), parseTime(m[2]!));
}

function readPin(c: Cell): string {
  // Excel turns codes into numbers (1003 -> 1003, sometimes 1003.0).
  const t = typeof c === "number" && Number.isInteger(c) ? String(c) : cellText(c).replace(/\.0+$/, "");
  if (!/^[A-Za-z0-9._-]{1,32}$/.test(t)) throw new Error(t ? `Pin "${t}" is not valid` : "The pin is empty");
  return t;
}

function readDirection(c: Cell, mapping: Extract<Mapping, { layout: "punch" }>): ParsedPunch["direction"] {
  const v = cellText(c).toLowerCase();
  if (!v) return "unknown";
  if ((mapping.in_values?.length ? mapping.in_values : DEFAULT_IN_VALUES).includes(v)) return "in";
  if ((mapping.out_values?.length ? mapping.out_values : DEFAULT_OUT_VALUES).includes(v)) return "out";
  return "unknown";
}

const normaliseHeader = (h: Cell) => cellText(h).toLowerCase().replace(/\s+/g, " ");

/** Columns the mapping needs, by header name (case and spacing ignored). */
export function mappedColumns(mapping: Mapping): string[] {
  if (mapping.layout === "day") return [mapping.pin, mapping.date, mapping.in, mapping.out];
  return [mapping.pin, mapping.datetime, mapping.date, mapping.time, mapping.direction].filter((c): c is string => !!c);
}

export function parsePunchTable(rows: Cell[][], mapping: Mapping, format: DateFormat): ParseResult {
  if (mapping.layout === "punch" && !mapping.datetime && !(mapping.date && mapping.time)) {
    throw new Error("Map a date-time column, or a date column and a time column");
  }
  const [header, ...body] = rows;
  if (!header) return { total: 0, punches: [], errors: [] };
  const index = new Map(header.map((h, i) => [normaliseHeader(h), i]));
  const col = (name: string) => {
    const i = index.get(name.trim().toLowerCase().replace(/\s+/g, " "));
    if (i === undefined) throw new Error(`Column "${name}" is not in the file`);
    return i;
  };
  const wanted = mappedColumns(mapping);
  const at = Object.fromEntries(wanted.map((c) => [c, col(c)]));

  const result: ParseResult = { total: 0, punches: [], errors: [] };
  body.forEach((cells, i) => {
    const row = i + 2; // as the person sees it in the spreadsheet (header is row 1)
    if (!cells.some((c) => cellText(c) !== "")) return;
    result.total++;
    const get = (name: string) => cells[at[name]!];
    const kept = Object.fromEntries(wanted.map((c) => [c, cellText(get(c)).slice(0, 100)]));
    try {
      const pin = readPin(get(mapping.pin));
      if (mapping.layout === "punch") {
        const time = mapping.datetime
          ? readDateTime(get(mapping.datetime), format)
          : stamp(readDate(get(mapping.date!), format), readTime(get(mapping.time!)));
        const direction = mapping.direction ? readDirection(get(mapping.direction), mapping) : "unknown";
        result.punches.push({ row, pin, time, direction, cells: kept });
      } else {
        const date = readDate(get(mapping.date), format);
        const inText = cellText(get(mapping.in));
        const outText = cellText(get(mapping.out));
        if (!inText && !outText) return; // a day without punches: nothing to record
        const tin = inText ? readTime(get(mapping.in)) : null;
        const tout = outText ? readTime(get(mapping.out)) : null;
        if (tin) result.punches.push({ row, pin, time: stamp(date, tin), direction: "in", cells: kept });
        if (tout) {
          const crosses = tin && tout.h * 3600 + tout.mi * 60 + tout.s < tin.h * 3600 + tin.mi * 60 + tin.s;
          result.punches.push({
            row,
            pin,
            time: stamp(crosses ? nextDay(date) : date, tout),
            direction: "out",
            cells: kept,
          });
        }
      }
    } catch (e) {
      result.errors.push({ row, error: e instanceof Error ? e.message : "Could not read this row" });
    }
  });
  if (result.punches.length > MAX_ROWS) {
    throw new Error(`The file has ${result.punches.length.toLocaleString("en-IN")} punches; the limit is 10,000`);
  }
  return result;
}

/** The same pin and time twice in one file: keep the first. */
export function dedupe(punches: ParsedPunch[]): { unique: ParsedPunch[]; duplicates: number } {
  const seen = new Set<string>();
  const unique = punches.filter((p) => {
    const k = `${p.pin}|${p.time}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { unique, duplicates: punches.length - unique.length };
}
