import { describe, expect, it } from "vitest";

import { csvToObjects, neutralise, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("handles quotes, commas, escaped quotes and newlines inside quotes", () => {
    expect(parseCsv('a,"b,c","say ""hi""","line1\nline2"\r\n1,2,3,4')).toEqual([
      ["a", "b,c", 'say "hi"', "line1\nline2"],
      ["1", "2", "3", "4"],
    ]);
  });

  it("strips a BOM, skips blank lines and keeps empty cells", () => {
    expect(parseCsv("﻿a,b\n\n,x\n")).toEqual([
      ["a", "b"],
      ["", "x"],
    ]);
  });

  it("rejects an unclosed quote", () => {
    expect(() => parseCsv('a,"b')).toThrow(/unclosed/);
  });
});

describe("csvToObjects", () => {
  it("normalises headers", () => {
    const { headers, rows } = csvToObjects("Email, Join Date ,Manager code\nA@x.com,2026-04-01,E1\n");
    expect(headers).toEqual(["email", "join_date", "manager_code"]);
    expect(rows).toEqual([{ email: "A@x.com", join_date: "2026-04-01", manager_code: "E1" }]);
  });
});

describe("formula neutralisation", () => {
  it.each([
    ['=HYPERLINK("http://evil")', '\'=HYPERLINK("http://evil")'],
    ["+91 98765", "'+91 98765"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tcmd", "'\tcmd"],
    ["Asha Rao", "Asha Rao"],
    ["", ""],
  ])("%j → %j", (input, expected) => {
    expect(neutralise(input)).toBe(expected);
  });

  it("neutralises and quotes on export", () => {
    expect(
      toCsv([
        ["name", "note"],
        ["=1+1", 'a,"b"'],
      ]),
    ).toBe('name,note\r\n\'=1+1,"a,""b"""\r\n');
  });
});
