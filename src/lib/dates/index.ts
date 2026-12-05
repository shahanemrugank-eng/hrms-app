/**
 * Company time-zone date helpers.
 *
 * Conventions used throughout the app:
 * - A calendar date (leave day, holiday, join date) is an ISO string "YYYY-MM-DD" (`IsoDate`).
 *   It has no time zone. Do not store calendar dates as timestamps.
 * - An instant (created_at, decided_at) is a JS `Date` / timestamptz.
 * - Converting between them always needs the company's IANA time zone, e.g. "Asia/Kolkata".
 *
 * Date-only arithmetic is done in UTC so daylight-saving changes can never shift a day.
 */
import { TZDate } from "@date-fns/tz";

export type IsoDate = string & { readonly __brand?: "IsoDate" };

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isIsoDate(value: string): value is IsoDate {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function parts(date: IsoDate): [number, number, number] {
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

function toUtc(date: IsoDate): Date {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(dt: Date): IsoDate {
  return dt.toISOString().slice(0, 10);
}

/** The calendar date of `instant` as seen in `tz`. */
export function toZonedDate(instant: Date, tz: string = DEFAULT_TIMEZONE): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Today's date in the company time zone. */
export function todayIn(tz: string = DEFAULT_TIMEZONE, now: Date = new Date()): IsoDate {
  return toZonedDate(now, tz);
}

/** The instant at which `date` begins (00:00) in `tz`. */
export function startOfDayIn(date: IsoDate, tz: string = DEFAULT_TIMEZONE): Date {
  const [y, m, d] = parts(date);
  return new Date(new TZDate(y, m - 1, d, 0, 0, 0, 0, tz).getTime());
}

/** Half-open instant range [start, end) covering `date` in `tz`. Use for timestamp queries. */
export function dayRangeIn(date: IsoDate, tz: string = DEFAULT_TIMEZONE): { start: Date; end: Date } {
  return { start: startOfDayIn(date, tz), end: startOfDayIn(addDays(date, 1), tz) };
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const dt = toUtc(date);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtc(dt);
}

/** Whole days from `from` to `to` (to - from). */
export function diffDays(to: IsoDate, from: IsoDate): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

export function compareDates(a: IsoDate, b: IsoDate): -1 | 0 | 1 {
  parts(a);
  parts(b);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Every date from `from` to `to`, both inclusive. Empty if `to` is before `from`. */
export function eachDay(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = from; compareDates(d, to) <= 0; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: IsoDate): number {
  return toUtc(date).getUTCDay();
}

/** Which occurrence of its weekday this date is within its month (1–5). E.g. 2nd Saturday → 2. */
export function weekdayOccurrence(date: IsoDate): number {
  return Math.ceil(parts(date)[2] / 7);
}

/** Display a calendar date, e.g. "29 Nov 2026". */
export function formatDate(date: IsoDate): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(toUtc(date));
}

/** Display an instant in the company time zone, e.g. "29 Nov 2026, 2:30 pm". */
export function formatDateTime(instant: Date, tz: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  }).format(instant);
}

/** Display the clock time of an instant in the company time zone, e.g. "09:05". */
export function formatTime(instant: Date, tz: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(instant);
}
