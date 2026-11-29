/**
 * The worked cases agreed for payroll (docs/modules/06-payroll-plan.md and the accountant's review doc).
 * Expected values are in rupees. Change a value here only together with that doc.
 * Status: treated as approved on 29 Nov 2026 by the owner, pending the accountant's confirmation.
 */
import type { CalcInput, ComponentLine, Rules } from "./calc";
import { DEFAULT_RULE_VALUES, toRules } from "./rules";

const comp = (code: string, amount: number, countsAsWage = false): ComponentLine => ({
  code,
  label: code === "BASIC" ? "Basic" : code === "HRA" ? "HRA" : "Special allowance",
  type: "earning",
  countsAsWage,
  prorated: true,
  amount,
});
export const structure = (basic: number, hra: number, special: number): ComponentLine[] => [
  comp("BASIC", basic, true),
  comp("HRA", hra),
  comp("SPECIAL", special),
];

const S1 = structure(15000, 6000, 9000);

export const RULES: Rules = toRules({
  wage_rule: DEFAULT_RULE_VALUES.wage_rule,
  pf: DEFAULT_RULE_VALUES.pf,
  esi: DEFAULT_RULE_VALUES.esi,
  pt: DEFAULT_RULE_VALUES.pt_mh,
});
export const RULES_15K: Rules = {
  ...RULES,
  pf: toRules({ ...DEFAULT_RULE_VALUES, pf: DEFAULT_RULE_VALUES.pf_before, pt: null }).pf,
};

export interface Expected {
  gross: number;
  wages: number;
  pfEe: number;
  eps: number;
  epfEr: number;
  esiEe: number;
  esiEr: number;
  net: number;
  pt?: number;
  employerCost?: number;
}

export interface WorkedCase {
  id: number;
  title: string;
  input: CalcInput;
  rules?: Rules;
  expected: Expected;
}

const base = (o: Partial<CalcInput> & Pick<CalcInput, "segments" | "basisDays">): CalcInput => ({
  pfApplicable: true,
  pfFullWages: false,
  epsEligible: true,
  esiApplicable: true,
  esiCovered: true,
  ptCategory: "exempt", // the spec's examples leave PT out
  isFebruary: false,
  tds: 0,
  adjustments: [],
  ...o,
});
const full = (lines: ComponentLine[], days = 30, o: Partial<CalcInput> = {}) =>
  base({ basisDays: days, segments: [{ paidDays: days, lines }], ...o });
const paid = (lines: ComponentLine[], paidDays: number, basisDays: number, o: Partial<CalcInput> = {}) =>
  base({ basisDays, segments: [{ paidDays, lines }], ...o });
const e = (
  gross: number,
  wages: number,
  pfEe: number,
  eps: number,
  epfEr: number,
  esiEe: number,
  esiEr: number,
  net: number,
  extra: Partial<Expected> = {},
): Expected => ({ gross, wages, pfEe, eps, epfEr, esiEe, esiEr, net, ...extra });

export const WORKED_CASES: WorkedCase[] = [
  {
    id: 1,
    title: "Spec case 1: normal month",
    input: full(S1),
    expected: e(30000, 15000, 1800, 1250, 550, 113, 488, 28087),
  },
  {
    id: 2,
    title: "Spec case 2: 50% add-back, PF capped",
    input: full(structure(18000, 17000, 25000), 30, { esiCovered: false }),
    expected: e(60000, 30000, 3000, 2083, 917, 0, 0, 57000),
  },
  {
    id: 3,
    title: "Spec case 3: 2 days loss of pay",
    input: paid(S1, 28, 30),
    expected: e(28000, 14000, 1680, 1166, 514, 105, 455, 26215),
  },
  {
    id: 4,
    title: "Joiner mid-month",
    input: paid(S1, 15, 30),
    expected: e(15000, 7500, 900, 625, 275, 57, 244, 14043),
  },
  { id: 5, title: "Leaver mid-month", input: paid(S1, 10, 31), expected: e(9677, 4839, 581, 403, 178, 37, 158, 9059) },
  {
    id: 6,
    title: "Mid-month revision, ESI kept inside the period",
    input: base({
      basisDays: 30,
      segments: [
        { paidDays: 15, lines: S1 },
        { paidDays: 15, lines: structure(20000, 8000, 12000) },
      ],
    }),
    expected: e(35000, 17500, 2100, 1458, 642, 132, 569, 32768),
  },
  { id: 7, title: "Full month of loss of pay", input: paid(S1, 0, 30), expected: e(0, 0, 0, 0, 0, 0, 0, 0) },
  {
    id: 8,
    title: "PF wage at the ceiling",
    input: full(structure(25000, 12500, 12500), 30, { esiCovered: false }),
    expected: e(50000, 25000, 3000, 2083, 917, 0, 0, 47000),
  },
  {
    id: 9,
    title: "PF wage 1 below the ceiling",
    input: full(structure(24999, 12000, 12999), 30, { esiCovered: false }),
    expected: e(49998, 24999, 3000, 2082, 918, 0, 0, 46998),
  },
  {
    id: 10,
    title: "PF wage 1 above the ceiling",
    input: full(structure(25001, 12000, 13001), 30, { esiCovered: false }),
    expected: e(50002, 25001, 3000, 2083, 917, 0, 0, 47002),
  },
  {
    id: 11,
    title: "ESI wages at 21,000",
    input: full(structure(21000, 8400, 12600)),
    expected: e(42000, 21000, 2520, 1749, 771, 158, 683, 39322),
  },
  {
    id: 12,
    title: "ESI wages 1 below 21,000",
    input: full(structure(20999, 8400, 12599)),
    expected: e(41998, 20999, 2520, 1749, 771, 158, 683, 39320),
  },
  {
    id: 13,
    title: "ESI wages 1 above 21,000",
    input: full(structure(21001, 8400, 12601), 30, { esiCovered: false }),
    expected: e(42002, 21001, 2520, 1749, 771, 0, 0, 39482),
  },
  {
    id: 14,
    title: "PF on full wages, not EPS-eligible",
    input: full(structure(40000, 16000, 24000), 30, { pfFullWages: true, epsEligible: false, esiCovered: false }),
    expected: e(80000, 40000, 4800, 0, 4800, 0, 0, 75200),
  },
  {
    id: 15,
    title: "Full payslip: PT, TDS, EDLI, admin (Maharashtra, November)",
    input: full(S1, 30, { ptCategory: "standard", tds: 1500 }),
    expected: e(30000, 15000, 1800, 1250, 550, 113, 488, 26387, { pt: 200, employerCost: 32438 }),
  },
  {
    id: 16,
    title: "Same in February: PT 300",
    input: full(S1, 28, { ptCategory: "standard", tds: 1500, isFebruary: true }),
    expected: e(30000, 15000, 1800, 1250, 550, 113, 488, 26287, { pt: 300, employerCost: 32438 }),
  },
  {
    id: 17,
    title: "Negative net blocks approval",
    input: paid(S1, 5, 30, {
      adjustments: [{ label: "Recovery of salary advance", side: "deduction", amount: 5000, countsAsWage: false }],
    }),
    expected: e(5000, 2500, 300, 208, 92, 19, 82, -319),
  },
  {
    id: 18,
    title: "Arrears after a locked month",
    input: full(S1, 30, {
      adjustments: [{ label: "Arrears: October basic", side: "earning", amount: 1000, countsAsWage: true }],
    }),
    expected: e(31000, 16000, 1920, 1333, 587, 120, 520, 28960),
  },
  {
    id: 19,
    title: "September 2026 under the 15,000 rule",
    input: full(structure(20000, 8000, 12000)),
    rules: RULES_15K,
    expected: e(40000, 20000, 1800, 1250, 550, 150, 650, 38050),
  },
  {
    id: 20,
    title: "October 2026 under the 25,000 rule",
    input: full(structure(20000, 8000, 12000), 31),
    expected: e(40000, 20000, 2400, 1666, 734, 150, 650, 37450),
  },
  {
    id: 21,
    title: "Basis: calendar days",
    input: paid(S1, 29, 31),
    expected: e(28064, 14032, 1684, 1169, 515, 106, 457, 26274),
  },
  {
    id: 22,
    title: "Basis: working days",
    input: paid(S1, 21, 23),
    expected: e(27391, 13696, 1644, 1141, 503, 103, 446, 25644),
  },
  {
    id: 23,
    title: "Basis: fixed 30",
    input: paid(S1, 28, 30),
    expected: e(28000, 14000, 1680, 1166, 514, 105, 455, 26215),
  },
];
