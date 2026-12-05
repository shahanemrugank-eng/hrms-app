import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/csv";

import { dedupe, parseDate, parsePunchTable, parseTime, readDateTime, type Mapping } from "./parse";

const punchMap: Mapping = { layout: "punch", pin: "Emp Code", datetime: "Punch Time", direction: "Status" };

describe("dates and times", () => {
  it("reads DD/MM and MM/DD from the template, not by guessing", () => {
    expect(parseDate("03/04/2026", "DD/MM/YYYY")).toEqual({ y: 2026, m: 4, d: 3 });
    expect(parseDate("03/04/2026", "MM/DD/YYYY")).toEqual({ y: 2026, m: 3, d: 4 });
    expect(parseDate("3-4-26", "DD/MM/YYYY")).toEqual({ y: 2026, m: 4, d: 3 });
    expect(parseDate("03.04.2026", "DD/MM/YYYY")).toEqual({ y: 2026, m: 4, d: 3 });
  });

  it("says when the format is probably wrong", () => {
    expect(() => parseDate("25/11/2026", "MM/DD/YYYY")).toThrow(/month 25.*MM\/DD\/YYYY/);
    expect(() => parseDate("31/11/2026", "DD/MM/YYYY")).toThrow(/Invalid date/);
    expect(() => parseDate("25/11/2026", "YYYY-MM-DD")).toThrow(/does not match/);
  });

  it("always accepts ISO dates", () => {
    expect(parseDate("2026-11-25", "DD/MM/YYYY")).toEqual({ y: 2026, m: 11, d: 25 });
  });

  it("reads 24-hour and 12-hour times", () => {
    expect(parseTime("9:05")).toEqual({ h: 9, mi: 5, s: 0 });
    expect(parseTime("18:30:15")).toEqual({ h: 18, mi: 30, s: 15 });
    expect(parseTime("06:15 PM")).toEqual({ h: 18, mi: 15, s: 0 });
    expect(parseTime("12:10 am")).toEqual({ h: 0, mi: 10, s: 0 });
    expect(() => parseTime("25:00")).toThrow();
    expect(() => parseTime("13:00 pm")).toThrow();
  });

  it("reads date-times from text, Excel dates and Excel serial numbers", () => {
    expect(readDateTime("18/11/2026 09:00", "DD/MM/YYYY")).toBe("2026-11-18T09:00:00");
    expect(readDateTime("11/18/2026 9:00 AM", "MM/DD/YYYY")).toBe("2026-11-18T09:00:00");
    expect(readDateTime("2026-11-18T09:00:00", "DD/MM/YYYY")).toBe("2026-11-18T09:00:00");
    // Excel cells: the UTC fields are the wall clock shown in the sheet.
    expect(readDateTime(new Date(Date.UTC(2026, 10, 18, 9, 0, 0)), "DD/MM/YYYY")).toBe("2026-11-18T09:00:00");
    expect(readDateTime(46344.375, "DD/MM/YYYY")).toBe("2026-11-18T09:00:00");
  });
});

describe("punch layout (one row per punch)", () => {
  const csv = `Emp Code,Name,Punch Time,Status,Fingerprint
1003,Asha,18/11/2026 09:00,0,AAECAwQ=
1003,Asha,18/11/2026 13:00,1,AAECAwQ=
1003,Asha,18/11/2026 14:00,C/In,
1003,Asha,18/11/2026 18:30,Check Out,

1004,Ravi,19/11/2026 09:10,,
1005,Meera,31/11/2026 09:00,0,
,Nobody,19/11/2026 09:00,0,
`;

  it("reads single and many punches, and reports bad rows by spreadsheet row number", () => {
    const r = parsePunchTable(parseCsv(csv, { keepBlank: true }), punchMap, "DD/MM/YYYY");
    expect(r.total).toBe(7);
    expect(r.punches.map((p) => [p.row, p.pin, p.time, p.direction])).toEqual([
      [2, "1003", "2026-11-18T09:00:00", "in"],
      [3, "1003", "2026-11-18T13:00:00", "out"],
      [4, "1003", "2026-11-18T14:00:00", "in"],
      [5, "1003", "2026-11-18T18:30:00", "out"],
      [7, "1004", "2026-11-19T09:10:00", "unknown"],
    ]);
    expect(r.errors).toEqual([
      { row: 8, error: "Invalid date" },
      { row: 9, error: "The pin is empty" },
    ]);
  });

  it("keeps only the mapped columns: never fingerprints, photos or names", () => {
    const r = parsePunchTable(parseCsv(csv, { keepBlank: true }), punchMap, "DD/MM/YYYY");
    expect(Object.keys(r.punches[0]!.cells)).toEqual(["Emp Code", "Punch Time", "Status"]);
    expect(JSON.stringify(r.punches)).not.toContain("AAECAwQ");
  });

  it("the same file in MM/DD reads different dates (or refuses impossible ones)", () => {
    const r = parsePunchTable(
      parseCsv("Emp Code,Punch Time\n1003,03/04/2026 09:00\n1003,18/11/2026 09:00\n"),
      { layout: "punch", pin: "Emp Code", datetime: "Punch Time" },
      "MM/DD/YYYY",
    );
    expect(r.punches.map((p) => p.time)).toEqual(["2026-03-04T09:00:00"]);
    expect(r.errors[0]!.error).toMatch(/month 18/);
  });

  it("reads separate date and time columns, and Excel numbers for pins", () => {
    const r = parsePunchTable(
      [
        ["EnNo", "Date", "Time"],
        [1003, new Date(Date.UTC(2026, 10, 18)), new Date(Date.UTC(1899, 11, 30, 9, 5))],
        [1003, "18-11-2026", 0.75],
      ],
      { layout: "punch", pin: "enno", date: "date", time: "TIME" },
      "DD/MM/YYYY",
    );
    expect(r.punches.map((p) => [p.pin, p.time])).toEqual([
      ["1003", "2026-11-18T09:05:00"],
      ["1003", "2026-11-18T18:00:00"],
    ]);
  });

  it("names a missing column", () => {
    expect(() =>
      parsePunchTable(parseCsv("Code,When\n1,x\n"), { layout: "punch", pin: "Code", datetime: "Time" }, "DD/MM/YYYY"),
    ).toThrow('Column "Time" is not in the file');
  });

  it("drops a repeated punch inside one file", () => {
    const r = parsePunchTable(
      parseCsv("Emp Code,Punch Time\n1003,18/11/2026 09:00\n1003,18/11/2026 09:00\n"),
      { layout: "punch", pin: "Emp Code", datetime: "Punch Time" },
      "DD/MM/YYYY",
    );
    expect(dedupe(r.punches)).toMatchObject({ duplicates: 1, unique: [{ row: 2 }] });
  });
});

describe("day layout (one row per person and day)", () => {
  const map: Mapping = { layout: "day", pin: "Code", date: "Date", in: "In", out: "Out" };

  it("makes an in and an out punch; an out before the in is the next morning", () => {
    const r = parsePunchTable(
      parseCsv(
        "Code,Date,In,Out\n1003,18/11/2026,09:00,18:00\n1003,20/11/2026,22:00,06:00\n1003,21/11/2026,,\n1004,19/11/2026,09:30,\n",
      ),
      map,
      "DD/MM/YYYY",
    );
    expect(r.punches.map((p) => [p.time, p.direction])).toEqual([
      ["2026-11-18T09:00:00", "in"],
      ["2026-11-18T18:00:00", "out"],
      ["2026-11-20T22:00:00", "in"],
      ["2026-11-21T06:00:00", "out"],
      ["2026-11-19T09:30:00", "in"],
    ]);
    expect(r.total).toBe(4);
    expect(r.errors).toEqual([]);
  });
});
