import { describe, expect, it } from "vitest";

import { FNF_CASES } from "./cases";
import { calculateFnf, serviceOf } from "./fnf";

describe("full and final settlement: worked cases (to the rupee)", () => {
  it.each(FNF_CASES.map((c) => [c.id, c.title, c] as const))("case %i: %s", (_id, _title, c) => {
    const r = calculateFnf(c.input);
    const gratuity = r.lines.find((l) => l.code === "GRATUITY")?.amount.toNumber() ?? 0;
    expect({
      gross: r.grossEarnings.toNumber(),
      deductions: r.totalDeductions.toNumber(),
      net: r.net.toNumber(),
      ...(c.expected.reimbursements !== undefined ? { reimbursements: r.reimbursements.toNumber() } : {}),
      ...(c.expected.separately !== undefined ? { separately: r.recoverSeparately.toNumber() } : {}),
      ...(c.expected.gratuity !== undefined ? { gratuity } : {}),
      ...(c.expected.negativeNet !== undefined ? { negativeNet: r.negativeNet } : {}),
    }).toEqual(c.expected);
  });
});

describe("rules around the cases", () => {
  it("counts service with both the join date and the last day", () => {
    expect(serviceOf("2021-07-01", "2026-06-30")).toEqual({ years: 5, months: 0, days: 0 });
    expect(serviceOf("2021-07-01", "2025-12-31")).toEqual({ years: 4, months: 6, days: 0 });
    expect(serviceOf("2024-01-15", "2024-03-20")).toEqual({ years: 0, months: 2, days: 6 });
  });

  it("debits the whole encashable balance, including days used for the shortfall", () => {
    const r = calculateFnf(FNF_CASES.find((c) => c.id === 4)!.input);
    expect(r.encashed.map((e) => e.days.toNumber())).toEqual([10]);
  });

  it("without the half-year rounding, 4 years 6 months is not eligible", () => {
    const c = FNF_CASES.find((x) => x.id === 6)!;
    const r = calculateFnf({ ...c.input, settings: { ...c.input.settings, gratuityRoundHalfYear: false } });
    expect(r.service.eligible).toBe(false);
    expect(r.net.toNumber()).toBe(0);
  });

  it("is deterministic", () => {
    for (const c of FNF_CASES)
      expect(JSON.stringify(calculateFnf(c.input))).toBe(JSON.stringify(calculateFnf(c.input)));
  });
});
