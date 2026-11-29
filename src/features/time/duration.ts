/**
 * Durations as people type them in a timesheet cell.
 *   "2:30" → 150   "2.5" / "2,5" → 150   "150m" → 150   "2h" → 120   "2h30m" / "2h 30" → 150   "" → 0
 * Returns null for anything else (shown as an error on the cell).
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(",", ".");
  if (s === "") return 0;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{1,2}):([0-5]\d)$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d{1,4})\s*m(in)?$/))) return Number(m[1]);
  if ((m = s.match(/^(\d{1,2})\s*h(?:\s*(\d{1,2})\s*m?)?$/))) {
    const mins = m[2] ? Number(m[2]) : 0;
    return mins < 60 ? Number(m[1]) * 60 + mins : null;
  }
  if ((m = s.match(/^(\d{1,2})(\.\d{1,2})?$/))) return Math.round(Number(s) * 60);
  return null;
}

/** 150 → "2:30", 0 → "", 1440 → "24:00". */
export function formatMinutes(minutes: number | null | undefined, empty = ""): string {
  if (!minutes) return empty;
  const sign = minutes < 0 ? "−" : "";
  const abs = Math.abs(minutes);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

/** The Monday of the week containing an ISO date. */
export function weekStartOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
