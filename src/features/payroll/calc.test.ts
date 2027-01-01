import { describe, expect, it } from "vitest";

import { calculate, esiCoverage, lineAmount } from "./calc";
import { RULES, structure, WORKED_CASES } from "./cases";

describe("worked cases (to the rupee)", () => {
  it.each(WORKED_CASES.map((c) => [c.id, c.title, c] as const))("case %i: %s", (_id, _title, c) => {
    const r = calculate(c.input, c.rules ?? RULES);
    const got = {
      gross: r.gross.toNumber(),
      wages: r.wages.toNumber(),
      pfEe: lineAmount(r, "PF_EE").toNumber(),
      eps: lineAmount(r, "EPS").toNumber(),
      epfEr: lineAmount(r, "EPF_ER").toNumber(),
      esiEe: lineAmount(r, "ESI_EE").toNumber(),
      esiEr: lineAmount(r, "ESI_ER").toNumber(),
      net: r.net.toNumber(),
      ...(c.expected.pt !== undefined ? { pt: lineAmount(r, "PT").toNumber() } : {}),
      ...(c.expected.employerCost !== undefined ? { employerCost: r.employerCost.toNumber() } : {}),
    };
    expect(got).toEqual(c.expected);
  });
});

describe("rules around the cases", () => {
  it("recomputing gives identical results", () => {
    for (const c of WORKED_CASES) {
      expect(JSON.stringify(calculate(c.input, c.rules ?? RULES))).toBe(
        JSON.stringify(calculate(c.input, c.rules ?? RULES)),
      );
    }
  });

  it("ESI coverage is judged on the monthly rate: at 21,000 covered, 1 above not", () => {
    expect(esiCoverage(structure(21000, 8400, 12600), RULES).covered).toBe(true);
    expect(esiCoverage(structure(20999, 8400, 12599), RULES).covered).toBe(true);
    expect(esiCoverage(structure(21001, 8400, 12601), RULES).covered).toBe(false);
    // The 50% rule applies before the test: 18,000 basic of 60,000 is 30,000 of wages.
    expect(esiCoverage(structure(18000, 17000, 25000), RULES)).toMatchObject({ covered: false });
  });

  it("no PF and no ESI when the structure says so", () => {
    const r = calculate({ ...WORKED_CASES[0]!.input, pfApplicable: false, esiApplicable: false }, RULES);
    expect(r.lines.map((l) => l.code)).toEqual(["BASIC", "HRA", "SPECIAL"]);
    expect(r.net.toNumber()).toBe(30000);
  });

  it("women's professional tax slab in Maharashtra", () => {
    const r = calculate({ ...WORKED_CASES[14]!.input, ptCategory: "women" }, RULES);
    expect(lineAmount(r, "PT").toNumber()).toBe(200); // gross 30,000 is above 25,000
    const low = calculate({ ...WORKED_CASES[3]!.input, ptCategory: "women" }, RULES);
    expect(lineAmount(low, "PT").toNumber()).toBe(0); // gross 15,000
  });

  it("rejects a zero basis", () => {
    expect(() => calculate({ ...WORKED_CASES[0]!.input, basisDays: 0 }, RULES)).toThrow();
  });
});

describe("expense reimbursements (module 10)", () => {
  it("are paid with net pay, to the paisa, without touching gross, wages, PF, ESI or PT", () => {
    for (const c of WORKED_CASES) {
      const base = calculate(c.input, c.rules ?? RULES);
      const withClaim = calculate(
        {
          ...c.input,
          adjustments: [
            ...c.input.adjustments,
            { label: "Reimbursement: Pune audit", side: "reimbursement", amount: "16797.50", countsAsWage: false },
          ],
        },
        c.rules ?? RULES,
      );
      expect(withClaim.gross.toString()).toBe(base.gross.toString());
      expect(withClaim.wages.toString()).toBe(base.wages.toString());
      expect(withClaim.deductions.toString()).toBe(base.deductions.toString());
      expect(withClaim.employerCost.toString()).toBe(base.employerCost.toString());
      expect(withClaim.net.minus(base.net).toFixed(2)).toBe("16797.50");
      expect(withClaim.reimbursements.toFixed(2)).toBe("16797.50");
      expect(withClaim.lines.filter((l) => l.side === "reimbursement").map((l) => l.label)).toEqual([
        "Reimbursement: Pune audit",
      ]);
    }
  });
});
