/**
 * Worked cases for the full and final settlement (module 11), to the rupee. Each comment shows every step so an
 * accountant can check it. Change a value here only together with the calculation notes in `fnf.ts`.
 *
 * Unless a case says otherwise: structure Basic 30,000 (counts as wages) + HRA 12,000 + Special 18,000 = 60,000 a
 * month; wage components 30,000; gratuity wages 30,000 (excluded 30,000 is not above half of 60,000, so no
 * add-back); notice rate basic ÷ 30 = 1,000 a day; leave encashment 30,000 ÷ 26 = 1,153.846 a day.
 * Gratuity per year: 30,000 × 15 ÷ 26 = 17,307.692.
 * A "full month" salary is gross 60,000, wages 30,000, deductions 2,000 (PF 1,800 + PT 200).
 */
import { RULES, structure } from "../payroll/cases";

import type { FnfInput, SalaryPart } from "./fnf";

const fullMonth: SalaryPart = {
  gross: 60000,
  wages: 30000,
  deductions: 2000,
  lines: [
    { code: "BASIC", label: "Basic", side: "earning", amount: 30000 },
    { code: "HRA", label: "HRA", side: "earning", amount: 12000 },
    { code: "SPECIAL", label: "Special allowance", side: "earning", amount: 18000 },
    { code: "PF_EE", label: "Provident fund", side: "deduction", amount: 1800 },
    { code: "PT", label: "Professional tax", side: "deduction", amount: 200 },
  ],
};
const halfMonth = (gross: number, wages: number, deductions: number): SalaryPart => ({
  gross,
  wages,
  deductions,
  lines: [
    { code: "EARNINGS", label: "Salary for the days worked", side: "earning", amount: gross },
    { code: "DEDUCTIONS", label: "PF, ESI and PT", side: "deduction", amount: deductions },
  ],
});
const EL = (days: number) => [{ ref: "el", code: "EL", name: "Earned leave", days }];

const base = (o: Partial<FnfInput>): FnfInput => ({
  type: "resignation",
  employmentType: "permanent",
  joinDate: "2022-01-01",
  lastDay: "2025-12-31",
  noticeDays: 30,
  shortfallDays: 0,
  shortfallAction: null,
  structure: structure(30000, 12000, 18000),
  rules: RULES,
  settings: { shortfallBasis: "basic", encashmentDivisor: 26, gratuityRoundHalfYear: true },
  salary: null,
  leave: [],
  reimbursements: [],
  advances: [],
  assetRecoveries: [],
  items: [],
  tds: 0,
  ...o,
});

export interface FnfExpected {
  gross: number;
  deductions: number;
  reimbursements?: number;
  separately?: number;
  gratuity?: number;
  net: number;
  negativeNet?: boolean;
}

export const FNF_CASES: { id: number; title: string; input: FnfInput; expected: FnfExpected }[] = [
  {
    id: 1,
    title: "Resignation with full notice, 4 years (no gratuity), 10 days EL",
    // Encashment 10 × 1,153.846 = 11,538.46 → 11,538. Gratuity: 4y 0m < 5 years → none.
    // Net = 60,000 + 11,538 − 2,000 = 69,538.
    input: base({ salary: fullMonth, leave: EL(10) }),
    expected: { gross: 71538, deductions: 2000, gratuity: 0, net: 69538 },
  },
  {
    id: 2,
    title: "Resignation with a 10-day notice shortfall, recovered",
    // Recovery 10 × 1,000 = 10,000. Cap: half of (30,000 wages + 11,538 encashment) = 20,769 − 2,000 statutory
    // = 18,769 room, so all 10,000 is recovered. Net = 71,538 − 2,000 − 10,000 = 59,538.
    input: base({ salary: fullMonth, leave: EL(10), shortfallDays: 10, shortfallAction: "recover" }),
    expected: { gross: 71538, deductions: 12000, net: 59538 },
  },
  {
    id: 3,
    title: "Resignation with the shortfall waived",
    input: base({ salary: fullMonth, leave: EL(10), shortfallDays: 10, shortfallAction: "waive" }),
    expected: { gross: 71538, deductions: 2000, net: 69538 },
  },
  {
    id: 4,
    title: "Shortfall of 15 days adjusted against 10 days of leave",
    // 10 leave days cover 10 shortfall days: no encashment. The other 5 days: 5 × 1,000 = 5,000 recovered
    // (room: half of 30,000 − 2,000 = 13,000). Net = 60,000 − 2,000 − 5,000 = 53,000.
    input: base({ salary: fullMonth, leave: EL(10), shortfallDays: 15, shortfallAction: "adjust_leave" }),
    expected: { gross: 60000, deductions: 7000, net: 53000 },
  },
  {
    id: 5,
    title: "Termination with notice pay in lieu (30 days not served)",
    // Half-month salary: gross 30,000, wages 15,000, deductions 2,000. Notice pay 30 × 1,000 = 30,000.
    // Net = 30,000 + 30,000 − 2,000 = 58,000.
    input: base({ type: "termination", salary: halfMonth(30000, 15000, 2000), shortfallDays: 30 }),
    expected: { gross: 60000, deductions: 2000, net: 58000 },
  },
  {
    id: 6,
    title: "Gratuity at 4 years 6 months (rounds up to 5)",
    // 1 Jul 2021 – 31 Dec 2025 = 4y 6m; 6 months or more counts as a year → 5 years.
    // 17,307.692 × 5 = 86,538.46 → 86,538. Salary already paid by payroll.
    input: base({ joinDate: "2021-07-01" }),
    expected: { gross: 86538, deductions: 0, gratuity: 86538, net: 86538 },
  },
  {
    id: 7,
    title: "No gratuity at 4 years 5 months; 5 days EL",
    // 1 Aug 2021 – 31 Dec 2025 = 4y 5m → 4 years: not eligible. Encashment 5 × 1,153.846 = 5,769.23 → 5,769.
    input: base({ joinDate: "2021-08-01", leave: EL(5) }),
    expected: { gross: 5769, deductions: 0, gratuity: 0, net: 5769 },
  },
  {
    id: 8,
    title: "Fixed-term employee, 1 year 7 months, pro rata gratuity",
    // 1 Jun 2024 – 31 Dec 2025 = 1y 7m → 1 + 7/12 = 1.5833 years (no rounding for fixed term).
    // 17,307.692 × 19 ÷ 12 = 27,403.85 → 27,404.
    input: base({ type: "end_of_contract", employmentType: "fixed_term", joinDate: "2024-06-01" }),
    expected: { gross: 27404, deductions: 0, gratuity: 27404, net: 27404 },
  },
  {
    id: 9,
    title: "Gratuity capped at ₹20,00,000",
    // Basic 3,00,000: 3,00,000 × 15 ÷ 26 × 20 years = 34,61,538 → capped at 20,00,000.
    input: base({
      type: "retirement",
      joinDate: "2005-01-01",
      lastDay: "2024-12-31",
      structure: structure(300000, 0, 0),
    }),
    expected: { gross: 2000000, deductions: 0, gratuity: 2000000, net: 2000000 },
  },
  {
    id: 10,
    title: "Death in service at 2 years 3 months",
    // No 5-year minimum on death. 1 Oct 2023 – 31 Dec 2025 = 2y 3m → 2 years: 17,307.692 × 2 = 34,615.38 → 34,615.
    // Salary gross 30,000, deductions 2,000. Net = 30,000 + 34,615 − 2,000 = 62,615.
    input: base({ type: "death", joinDate: "2023-10-01", salary: halfMonth(30000, 15000, 2000) }),
    expected: { gross: 64615, deductions: 2000, gratuity: 34615, net: 62615 },
  },
  {
    id: 11,
    title: "Leave encashment at ÷ 30 with a half day",
    // 24.5 × 30,000 ÷ 30 = 24,500.
    input: base({
      leave: EL(24.5),
      settings: { shortfallBasis: "basic", encashmentDivisor: 30, gratuityRoundHalfYear: true },
    }),
    expected: { gross: 24500, deductions: 0, net: 24500 },
  },
  {
    id: 12,
    title: "Advance and asset recovery hitting the 50% cap",
    // Salary gross 20,000, wages 10,000, deductions 1,400. Room: half of 10,000 − 1,400 = 3,600.
    // Advance 8,000: 3,600 recovered, 4,400 later; asset 5,000: all later. Net = 20,000 − 1,400 − 3,600 = 15,000.
    input: base({
      salary: halfMonth(20000, 10000, 1400),
      advances: [{ ref: "adv", label: "Travel advance: Pune", amount: 8000 }],
      assetRecoveries: [{ ref: "rec", label: "Asset recovery: laptop", amount: 5000 }],
    }),
    expected: { gross: 20000, deductions: 5000, separately: 9400, net: 15000 },
  },
  {
    id: 13,
    title: "Negative net is blocked",
    // Encashment 2 × 1,153.846 = 2,307.69 → 2,308; TDS 5,000. Net = 2,308 − 5,000 = −2,692.
    input: base({ leave: EL(2), tds: 5000 }),
    expected: { gross: 2308, deductions: 5000, net: -2692, negativeNet: true },
  },
  {
    id: 14,
    title: "Unpaid expense claim and an open advance",
    // Reimbursement 6,500.50 (to the paisa, not salary). Advance 5,000 recovered (room 13,000).
    // Net = 60,000 + 6,500.50 − 2,000 − 5,000 = 59,500.50.
    input: base({
      salary: fullMonth,
      reimbursements: [{ ref: "clm", label: "Expense claim: Pune visit", amount: "6500.50" }],
      advances: [{ ref: "adv", label: "Travel advance: Pune", amount: 5000 }],
    }),
    expected: { gross: 60000, deductions: 7000, reimbursements: 6500.5, net: 59500.5 },
  },
  {
    id: 15,
    title: "Gratuity wages include the 50% add-back",
    // Basic 20,000 + HRA 10,000 + Special 30,000 = 60,000. Excluded 40,000 is 10,000 above half (30,000), so
    // gratuity wages = 20,000 + 10,000 = 30,000. 10 years: 30,000 × 15 ÷ 26 × 10 = 1,73,076.92 → 1,73,077.
    input: base({ type: "retirement", joinDate: "2016-01-01", structure: structure(20000, 10000, 30000) }),
    expected: { gross: 173077, deductions: 0, gratuity: 173077, net: 173077 },
  },
];
