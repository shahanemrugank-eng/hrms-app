import { describe, expect, it } from "vitest";

import { DEFAULT_RULE_VALUES } from "../payroll/rules";

import { computeFnf, type FnfInputs } from "./build";

// A leaver whose last day is 15 March 2027 (March: 31 days, calendar-day basis), Basic 30,000 + HRA 12,000 +
// Special 18,000, 10 days of EL, an approved claim and an open advance.
const inputs = (o: Partial<FnfInputs> = {}): FnfInputs => ({
  statement: { id: "f1", last_day: "2027-03-15", final_month: "2027-03-01", tds: 0 },
  separation: {
    id: "s1",
    type: "resignation",
    submitted_on: "2027-02-13",
    notice_days: 30,
    shortfall_days: 0,
    shortfall_action: null,
  },
  employee: { id: "e1", code: "E1", join_date: "2024-01-01", employment_type: "permanent", contract_end: null },
  settings: { shortfall_basis: "basic", encashment_divisor: 26, gratuity_round_half_year: true },
  salary_paid: false,
  payroll: {
    run: { id: "", month: "2027-03-01", kind: "regular" },
    month_start: "2027-03-01",
    month_end: "2027-03-31",
    days_in_month: 31,
    esi_period_start: "2026-10-01",
    settings: { proration_basis: "calendar_days" },
    rules: [
      { id: "w", type: "wage_rule", state: null, effective_from: "2000-01-01", values: DEFAULT_RULE_VALUES.wage_rule },
      { id: "pf", type: "pf", state: null, effective_from: "2026-09-17", values: DEFAULT_RULE_VALUES.pf },
      { id: "esi", type: "esi", state: null, effective_from: "2000-01-01", values: DEFAULT_RULE_VALUES.esi },
    ],
    employees: [
      {
        employee_id: "e1",
        code: "E1",
        name: "Asha",
        join_date: "2024-01-01",
        exit_date: "2027-03-15",
        work_state: null,
        eligible_from: "2027-03-01",
        eligible_to: "2027-03-15",
        structures: [
          {
            id: "st",
            effective_from: "2024-01-01",
            pf_applicable: true,
            eps_eligible: true,
            esi_applicable: false,
            pf_full_wages: false,
            pt_category: "exempt",
            monthly_tds: 5000,
            lines: [
              { code: "BASIC", label: "Basic", type: "earning", counts_as_wage: true, prorated: true, amount: 30000 },
              { code: "HRA", label: "HRA", type: "earning", counts_as_wage: false, prorated: true, amount: 12000 },
              {
                code: "SPECIAL",
                label: "Special",
                type: "earning",
                counts_as_wage: false,
                prorated: true,
                amount: 18000,
              },
            ],
          },
        ],
        month_working_days: [],
        lop: [],
        adjustments: [],
        esi_covered: false,
      },
    ],
  },
  last_structure: [
    { code: "BASIC", label: "Basic", type: "earning", counts_as_wage: true, prorated: true, amount: 30000 },
    { code: "HRA", label: "HRA", type: "earning", counts_as_wage: false, prorated: true, amount: 12000 },
    { code: "SPECIAL", label: "Special", type: "earning", counts_as_wage: false, prorated: true, amount: 18000 },
  ],
  leave: [{ leave_type_id: "lt-el", code: "EL", name: "Earned leave", days: "10.0" }],
  reimbursements: [{ id: "c1", label: "Expense claim: Pune", amount: "2500.00" }],
  advances: [{ id: "a1", label: "Travel advance: Pune", amount: "3000.00" }],
  asset_recoveries: [],
  items: [],
  ...o,
});

describe("settlement inputs → calculation", () => {
  it("runs the final month through payroll, without the structure's monthly TDS", () => {
    const { result, saved } = computeFnf(inputs());
    // 15 of 31 days: Basic 14,516, HRA 5,806, Special 8,710 = 29,032. PF 12% of 14,516 = 1,742.
    expect(result.salaryIncluded).toBe(true);
    expect(saved.lines.find((l) => l.code === "SAL_PF_EE")?.amount).toBe("1742.00");
    expect(saved.lines.some((l) => l.code === "SAL_TDS")).toBe(false);
    // Encashment 11,538; reimbursement 2,500; advance 3,000 (room: half of 14,516 + 11,538 − 1,742 = 11,285).
    expect(saved.totals.net).toBe((29032 + 11538 + 2500 - 1742 - 3000).toFixed(2));
    expect(saved.snapshot.encashed).toEqual([{ leave_type_id: "lt-el", days: "10.00" }]);
  });

  it("leaves the salary out when a payroll run already paid the month", () => {
    const { result, saved } = computeFnf(inputs({ salary_paid: true }));
    expect(result.salaryIncluded).toBe(false);
    expect(saved.totals.salary_included).toBe(false);
    expect(saved.totals.net).toBe((11538 + 2500 - 3000).toFixed(2));
  });

  it("refuses without a salary structure", () => {
    expect(() => computeFnf(inputs({ last_structure: [] }))).toThrow(/no salary structure/);
  });
});
