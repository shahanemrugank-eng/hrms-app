import { describe, expect, it } from "vitest";

import { lineAmount } from "./calc";
import { computeRun, type EmployeeInput, type PayrollInputs, type StructureRow } from "./build";
import { DEFAULT_RULE_VALUES } from "./rules";

const rules: PayrollInputs["rules"] = [
  { id: "w", type: "wage_rule", state: null, effective_from: "2000-01-01", values: DEFAULT_RULE_VALUES.wage_rule },
  { id: "pf", type: "pf", state: null, effective_from: "2026-09-17", values: DEFAULT_RULE_VALUES.pf },
  { id: "esi", type: "esi", state: null, effective_from: "2000-01-01", values: DEFAULT_RULE_VALUES.esi },
  { id: "pt", type: "pt", state: "MH", effective_from: "2000-01-01", values: DEFAULT_RULE_VALUES.pt_mh },
];

const structure = (
  id: string,
  from: string,
  basic: number,
  hra: number,
  special: number,
  extra: Partial<StructureRow> = {},
): StructureRow => ({
  id,
  effective_from: from,
  pf_applicable: true,
  eps_eligible: true,
  esi_applicable: true,
  pf_full_wages: false,
  pt_category: "exempt",
  monthly_tds: 0,
  lines: [
    { code: "BASIC", label: "Basic", type: "earning", counts_as_wage: true, prorated: true, amount: basic },
    { code: "HRA", label: "HRA", type: "earning", counts_as_wage: false, prorated: true, amount: hra },
    { code: "SPECIAL", label: "Special", type: "earning", counts_as_wage: false, prorated: true, amount: special },
  ],
  ...extra,
});

// November 2026: 30 days; Sat/Sun off = 21 working days (no holidays).
const novWorking = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`).filter(
  (d) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()),
);

const emp = (o: Partial<EmployeeInput> = {}): EmployeeInput => ({
  employee_id: "e1",
  code: "E1",
  name: "Asha",
  join_date: "2025-01-01",
  exit_date: null,
  work_state: "MH",
  eligible_from: "2026-11-01",
  eligible_to: "2026-11-30",
  structures: [structure("s1", "2025-01-01", 15000, 6000, 9000)],
  month_working_days: novWorking,
  lop: [],
  adjustments: [],
  esi_covered: true,
  ...o,
});

const inputs = (
  e: EmployeeInput[],
  basis: PayrollInputs["settings"]["proration_basis"] = "calendar_days",
): PayrollInputs => ({
  run: { id: "r", month: "2026-11-01", kind: "regular" },
  month_start: "2026-11-01",
  month_end: "2026-11-30",
  days_in_month: 30,
  esi_period_start: "2026-10-01",
  settings: { proration_basis: basis },
  rules,
  employees: e,
});

const one = (e: EmployeeInput, basis?: PayrollInputs["settings"]["proration_basis"]) =>
  computeRun(inputs([e], basis))[0]!;

describe("from inputs to payslip", () => {
  it("a normal month is spec case 1", () => {
    const { built, result } = one(emp());
    expect(built.paidDays.toNumber()).toBe(30);
    expect([
      result.gross.toNumber(),
      lineAmount(result, "PF_EE").toNumber(),
      lineAmount(result, "ESI_EE").toNumber(),
    ]).toEqual([30000, 1800, 113]);
    expect(built.ruleIds).toEqual(["w", "pf", "esi"]); // PT exempt: its rule is not used
  });

  it("loss of pay from unpaid leave and absences (half days count half)", () => {
    const { built, result } = one(
      emp({
        lop: [
          { date: "2026-11-10", fraction: 1 },
          { date: "2026-11-11", fraction: 0.5 },
          { date: "2026-11-12", fraction: 0.5 },
        ],
      }),
    );
    expect(built.lopDays.toNumber()).toBe(2);
    expect(result.gross.toNumber()).toBe(28000); // spec case 3
  });

  it("joiner: eligible from the joining day", () => {
    const { built, result } = one(
      emp({
        join_date: "2026-11-16",
        eligible_from: "2026-11-16",
        structures: [structure("s1", "2026-11-16", 15000, 6000, 9000)],
        esi_covered: null,
      }),
    );
    expect(built.paidDays.toNumber()).toBe(15);
    expect(result.gross.toNumber()).toBe(15000); // case 4
    expect(built.esiDecision).toEqual({ period_start: "2026-10-01", covered: true, wages: "15000.00" });
  });

  it("mid-month revision makes two segments (case 6) and keeps ESI decided in October", () => {
    const { built, result } = one(
      emp({
        structures: [
          structure("s1", "2025-01-01", 15000, 6000, 9000),
          structure("s2", "2026-11-16", 20000, 8000, 12000),
        ],
      }),
    );
    expect(built.input.segments.map((s) => Number(s.paidDays))).toEqual([15, 15]);
    expect(built.structureIds).toEqual(["s1", "s2"]);
    expect([result.gross.toNumber(), lineAmount(result, "ESI_EE").toNumber()]).toEqual([35000, 132]);
  });

  it("ESI is decided on the structure in force when the period started, not on a later raise", () => {
    const { built } = one(
      emp({
        esi_covered: null,
        structures: [
          structure("s1", "2025-01-01", 15000, 6000, 9000),
          structure("s2", "2026-11-01", 25000, 10000, 15000),
        ],
      }),
    );
    expect(built.esiDecision?.covered).toBe(true); // October structure: wages 15,000
  });

  it("working days basis: 21 working days in November, 2 LOP working days", () => {
    const { built, result } = one(
      emp({
        lop: [
          { date: "2026-11-10", fraction: 1 },
          { date: "2026-11-11", fraction: 1 },
          { date: "2026-11-14", fraction: 1 },
        ],
      }),
      "working_days",
    );
    expect(built.basisDays.toNumber()).toBe(21);
    expect(built.lopDays.toNumber()).toBe(2); // the 14th is a Saturday: not a working day
    expect(result.gross.toNumber()).toBe(
      Math.round((15000 * 19) / 21) + Math.round((6000 * 19) / 21) + Math.round((9000 * 19) / 21),
    );
  });

  it("fixed 30: a whole 31-day month is 30/30; a part month counts calendar days", () => {
    const dec = { ...inputs([], "fixed_30"), month_start: "2026-12-01", month_end: "2026-12-31", days_in_month: 31 };
    const whole = computeRun({
      ...dec,
      employees: [emp({ eligible_from: "2026-12-01", eligible_to: "2026-12-31" })],
    })[0]!;
    expect(whole.built.paidDays.toNumber()).toBe(30);
    expect(whole.result.gross.toNumber()).toBe(30000);
    const part = computeRun({
      ...dec,
      employees: [emp({ eligible_from: "2026-12-01", eligible_to: "2026-12-10", exit_date: "2026-12-10" })],
    })[0]!;
    expect(part.built.paidDays.toNumber()).toBe(10);
    expect(part.result.gross.toNumber()).toBe(10000);
  });

  it("PT by state and category; February rate", () => {
    const { result, built } = one(
      emp({
        structures: [structure("s1", "2025-01-01", 15000, 6000, 9000, { pt_category: "standard", monthly_tds: 1500 })],
      }),
    );
    expect([lineAmount(result, "PT").toNumber(), lineAmount(result, "TDS").toNumber(), result.net.toNumber()]).toEqual([
      200, 1500, 26387,
    ]);
    expect(built.ruleIds).toContain("pt");
  });

  it("an off-cycle run pays only adjustments", () => {
    const run = computeRun({
      ...inputs([
        emp({ adjustments: [{ id: "a1", label: "Bonus", side: "earning", amount: 5000, counts_as_wage: false }] }),
      ]),
      run: { id: "r2", month: "2026-11-01", kind: "off_cycle" },
    })[0]!;
    expect(run.result.gross.toNumber()).toBe(5000);
    expect(run.built.adjustmentIds).toEqual(["a1"]);
  });
});
