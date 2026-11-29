import { describe, expect, it } from "vitest";

import { formatMinutes, parseDuration, weekStartOf } from "./duration";

describe("parseDuration", () => {
  it.each([
    ["2:30", 150],
    ["0:45", 45],
    ["2.5", 150],
    ["2,5", 150],
    ["0.25", 15],
    ["8", 480],
    ["150m", 150],
    ["90 min", 90],
    ["2h", 120],
    ["2h30m", 150],
    ["2h 30", 150],
    ["", 0],
    ["  ", 0],
  ])("%j → %i", (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  it.each(["abc", "2:75", "1h70m", "-1", "12:3", "100"])("rejects %j", (input) => {
    expect(parseDuration(input)).toBeNull();
  });
});

describe("formatMinutes", () => {
  it("formats hours and minutes", () => {
    expect(formatMinutes(150)).toBe("2:30");
    expect(formatMinutes(5)).toBe("0:05");
    expect(formatMinutes(1440)).toBe("24:00");
    expect(formatMinutes(0)).toBe("");
    expect(formatMinutes(-300)).toBe("−5:00");
  });
});

describe("weekStartOf", () => {
  it("finds Monday", () => {
    expect(weekStartOf("2026-11-29")).toBe("2026-11-23"); // Sunday
    expect(weekStartOf("2026-11-23")).toBe("2026-11-23"); // Monday
    expect(weekStartOf("2026-01-01")).toBe("2025-12-29"); // across years
  });
});
