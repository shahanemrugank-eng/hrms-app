import { addDays } from "@/lib/dates";

/** "2026-11" → first and last day. Falls back to the month of `today` for anything invalid or future. */
export function monthRange(wanted: string | undefined, today: string): { month: string; from: string; to: string } {
  const current = today.slice(0, 7);
  const month = wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) && wanted <= current ? wanted : current;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month, from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

export { addDays };
