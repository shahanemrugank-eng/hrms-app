import { describe, expect, it } from "vitest";

import {
  addDays,
  compareDates,
  dayOfWeek,
  dayRangeIn,
  diffDays,
  eachDay,
  formatDate,
  formatDateTime,
  isIsoDate,
  isValidTimeZone,
  startOfDayIn,
  toZonedDate,
  todayIn,
  weekdayOccurrence,
} from "./index";

describe("isIsoDate", () => {
  it("accepts real dates and rejects impossible ones", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2023-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("2026-1-1")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("isValidTimeZone", () => {
  it("validates IANA names", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });
});

describe("zone conversion", () => {
  it("uses the company time zone for 'today'", () => {
    // 20:00 UTC on 31 Dec is 01:30 on 1 Jan in India.
    const now = new Date("2026-12-31T20:00:00Z");
    expect(todayIn("Asia/Kolkata", now)).toBe("2027-01-01");
    expect(todayIn("UTC", now)).toBe("2026-12-31");
    expect(todayIn("America/New_York", now)).toBe("2026-12-31");
  });

  it("finds the start of a day in IST", () => {
    expect(startOfDayIn("2026-04-01", "Asia/Kolkata").toISOString()).toBe("2026-03-31T18:30:00.000Z");
  });

  it("handles DST days without losing a date", () => {
    // US spring forward: 8 Mar 2026 is a 23-hour day.
    const { start, end } = dayRangeIn("2026-03-08", "America/New_York");
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(23);
    expect(toZonedDate(start, "America/New_York")).toBe("2026-03-08");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
  });

  it("round-trips start of day to the same date", () => {
    for (const tz of ["Asia/Kolkata", "Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
      expect(toZonedDate(startOfDayIn("2026-06-15", tz), tz)).toBe("2026-06-15");
    }
  });
});

describe("date arithmetic", () => {
  it("adds days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("diffs and compares", () => {
    expect(diffDays("2026-12-31", "2026-01-01")).toBe(364);
    expect(diffDays("2026-01-01", "2026-01-01")).toBe(0);
    expect(compareDates("2026-01-02", "2026-01-10")).toBe(-1);
    expect(compareDates("2026-01-10", "2026-01-10")).toBe(0);
  });

  it("lists days inclusively", () => {
    expect(eachDay("2026-02-27", "2026-03-02")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
    expect(eachDay("2026-03-02", "2026-03-01")).toEqual([]);
  });

  it("knows weekdays and which Saturday of the month it is", () => {
    expect(dayOfWeek("2026-11-29")).toBe(0); // Sunday
    expect(dayOfWeek("2026-11-14")).toBe(6); // Saturday
    expect(weekdayOccurrence("2026-11-07")).toBe(1);
    expect(weekdayOccurrence("2026-11-14")).toBe(2);
    expect(weekdayOccurrence("2026-11-28")).toBe(4);
  });

  it("rejects bad input", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
  });
});

describe("formatting", () => {
  it("formats dates and instants for India", () => {
    expect(formatDate("2026-11-29")).toBe("29 Nov 2026");
    expect(formatDateTime(new Date("2026-11-29T09:00:00Z"), "Asia/Kolkata")).toMatch(/29 Nov 2026.*2:30\s?pm/i);
  });
});
