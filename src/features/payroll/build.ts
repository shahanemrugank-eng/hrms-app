/**
 * From the database's payroll_inputs document to one CalcInput per employee. Pure: no database, no clock.
 *
 * Days
 * - Eligible days run from max(month start, join) to min(month end, exit).
 * - Each day is paid by the salary structure in force that day; consecutive days with the same structure are
 *   one segment (a mid-month revision gives two).
 * - Loss of pay = approved unpaid leave + confirmed absences (half days count 0.5), capped at 1 a day.
 * - calendar_days: basis = days in the month; paid = eligible days - LOP.
 *   working_days: basis = the month's working days for the person; paid = eligible working days - LOP on
 *   working days.
 *   fixed_30: basis = 30; a whole month is 30 days whatever its length (segments scaled); a part month counts
 *   its calendar days (at most 30).
 * - ESI coverage: kept for the contribution period once decided; otherwise decided now on the monthly rate of
 *   the structure in force when the period started (or the person joined).
 */
import { Decimal, money } from "@/lib/money";

import {
  calculate,
  esiCoverage,
  type CalcInput,
  type CalcResult,
  type ComponentLine,
  type Rules,
  type Segment,
} from "./calc";
import { toRules } from "./rules";

export interface RuleRow {
  id: string;
  type: "wage_rule" | "pf" | "esi" | "pt";
  state: string | null;
  effective_from: string;
  values: unknown;
}

export interface StructureRow {
  id: string;
  effective_from: string;
  pf_applicable: boolean;
  eps_eligible: boolean;
  esi_applicable: boolean;
  pf_full_wages: boolean;
  pt_category: "standard" | "women" | "exempt";
  monthly_tds: string | number;
  lines: {
    code: string;
    label: string;
    type: "earning" | "deduction";
    counts_as_wage: boolean;
    prorated: boolean;
    amount: string | number;
  }[];
}

export interface EmployeeInput {
  employee_id: string;
  code: string;
  name: string;
  join_date: string;
  exit_date: string | null;
  work_state: string | null;
  eligible_from: string;
  eligible_to: string;
  structures: StructureRow[];
  month_working_days: string[];
  lop: { date: string; fraction: string | number }[];
  adjustments: {
    id: string;
    label: string;
    side: "earning" | "deduction" | "reimbursement";
    amount: string | number;
    counts_as_wage: boolean;
  }[];
  esi_covered: boolean | null;
}

export interface PayrollInputs {
  run: { id: string; month: string; kind: "regular" | "off_cycle" };
  month_start: string;
  month_end: string;
  days_in_month: number;
  esi_period_start: string;
  settings: { proration_basis: "calendar_days" | "working_days" | "fixed_30" };
  rules: RuleRow[];
  employees: EmployeeInput[];
}

export interface BuiltItem {
  employeeId: string;
  code: string;
  name: string;
  input: CalcInput;
  rules: Rules;
  ruleIds: string[];
  structureIds: string[];
  adjustmentIds: string[];
  paidDays: Decimal;
  lopDays: Decimal;
  basisDays: Decimal;
  esiDecision: { period_start: string; covered: boolean; wages: string } | null;
}

const addDay = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
function* days(from: string, to: string) {
  for (let d = from; d <= to; d = addDay(d)) yield d;
}

const toLines = (s: StructureRow): ComponentLine[] =>
  s.lines.map((l) => ({
    code: l.code,
    label: l.label,
    type: l.type,
    countsAsWage: l.counts_as_wage,
    prorated: l.prorated,
    amount: String(l.amount),
  }));

/** The structure in force on a day: the latest that started on or before it. */
function inForce(structures: StructureRow[], day: string): StructureRow | undefined {
  let found: StructureRow | undefined;
  for (const s of structures) if (s.effective_from <= day) found = s;
  return found;
}

export class BuildError extends Error {}

export function buildItem(emp: EmployeeInput, inputs: PayrollInputs): BuiltItem {
  const ruleOf = (type: RuleRow["type"], state?: string | null) =>
    inputs.rules.find((r) => r.type === type && (type !== "pt" || r.state === state));
  const wage = ruleOf("wage_rule");
  const pf = ruleOf("pf");
  const esi = ruleOf("esi");
  if (!wage || !pf || !esi) throw new BuildError("Statutory rules for this month are missing");
  const pt = emp.work_state ? ruleOf("pt", emp.work_state) : undefined;
  const rules = toRules({ wage_rule: wage.values, pf: pf.values, esi: esi.values, pt: pt?.values ?? null });

  const structures = [...emp.structures].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  const current = inForce(structures, emp.eligible_to) ?? structures[structures.length - 1];
  const offCycle = inputs.run.kind === "off_cycle";
  if (!current && !offCycle) throw new BuildError(`${emp.name} has no salary structure`);

  const basisKind = inputs.settings.proration_basis;
  const working = new Set(emp.month_working_days);
  const lop = new Map(emp.lop.map((l) => [l.date, Decimal.min(money(String(l.fraction)), 1)]));
  const wholeMonth = emp.eligible_from === inputs.month_start && emp.eligible_to === inputs.month_end;

  // Segments: consecutive eligible days paid by the same structure.
  const segs: { structure: StructureRow; days: number; lop: Decimal }[] = [];
  let lopDays = new Decimal(0);
  if (!offCycle) {
    for (const d of days(emp.eligible_from, emp.eligible_to)) {
      const s = inForce(structures, d);
      if (!s) continue; // no structure yet on that day: nothing is paid for it
      const counts = basisKind !== "working_days" || working.has(d);
      if (!counts) continue;
      const l = lop.get(d) ?? new Decimal(0);
      lopDays = lopDays.plus(l);
      const last = segs[segs.length - 1];
      if (last && last.structure.id === s.id) {
        last.days += 1;
        last.lop = last.lop.plus(l);
      } else segs.push({ structure: s, days: 1, lop: l });
    }
  }

  const basisDays = new Decimal(
    offCycle
      ? 1
      : basisKind === "calendar_days"
        ? inputs.days_in_month
        : basisKind === "working_days"
          ? working.size
          : 30,
  );
  let remaining = new Decimal(30);
  const segments: Segment[] = segs.map((s) => {
    let dayCount = new Decimal(s.days);
    if (basisKind === "fixed_30") {
      dayCount = wholeMonth ? dayCount.times(30).dividedBy(inputs.days_in_month) : Decimal.min(dayCount, remaining);
      remaining = remaining.minus(dayCount);
    }
    return { paidDays: Decimal.max(dayCount.minus(s.lop), 0), lines: toLines(s.structure) };
  });
  const paidDays = segments.reduce((a, s) => a.plus(money(s.paidDays as Decimal)), new Decimal(0));

  // ESI coverage for the contribution period.
  let esiCovered = emp.esi_covered ?? false;
  let esiDecision: BuiltItem["esiDecision"] = null;
  const flags = current ?? {
    pf_applicable: true,
    eps_eligible: true,
    esi_applicable: true,
    pf_full_wages: false,
    pt_category: "exempt" as const,
    monthly_tds: 0,
  };
  if (emp.esi_covered === null && flags.esi_applicable && structures.length) {
    const startDay = emp.join_date > inputs.esi_period_start ? emp.join_date : inputs.esi_period_start;
    const at = inForce(structures, startDay) ?? structures[0]!;
    const c = esiCoverage(toLines(at), rules);
    esiCovered = c.covered;
    esiDecision = { period_start: inputs.esi_period_start, covered: c.covered, wages: c.wages.toFixed(2) };
  }

  const input: CalcInput = {
    basisDays,
    segments,
    pfApplicable: flags.pf_applicable,
    pfFullWages: flags.pf_full_wages,
    epsEligible: flags.eps_eligible,
    esiApplicable: flags.esi_applicable,
    esiCovered,
    ptCategory: offCycle ? "exempt" : flags.pt_category,
    isFebruary: inputs.month_start.slice(5, 7) === "02",
    tds: offCycle ? 0 : String(flags.monthly_tds),
    adjustments: emp.adjustments.map((a) => ({
      label: a.label,
      side: a.side,
      amount: String(a.amount),
      countsAsWage: a.counts_as_wage,
    })),
  };
  const ruleIds = [wage.id, pf.id, esi.id, ...(pt && input.ptCategory !== "exempt" ? [pt.id] : [])];
  return {
    employeeId: emp.employee_id,
    code: emp.code,
    name: emp.name,
    input,
    rules,
    ruleIds,
    structureIds: [...new Set(segs.map((s) => s.structure.id))],
    adjustmentIds: emp.adjustments.map((a) => a.id),
    paidDays,
    lopDays,
    basisDays,
    esiDecision,
  };
}

/** The row the database stores for an employee: totals, lines and a snapshot to reproduce it. */
export function toItem(built: BuiltItem, result: CalcResult, inputs: PayrollInputs) {
  const emp = inputs.employees.find((e) => e.employee_id === built.employeeId)!;
  return {
    employee_id: built.employeeId,
    paid_days: built.paidDays.toFixed(2),
    lop_days: built.lopDays.toFixed(2),
    basis_days: built.basisDays.toFixed(2),
    gross: result.gross.toFixed(2),
    wages: result.wages.toFixed(2),
    pf_wage: result.pfWage.toFixed(2),
    deductions: result.deductions.toFixed(2),
    employer_cost: result.employerCost.toFixed(2),
    net: result.net.toFixed(2),
    lines: result.lines.map((l) => ({ code: l.code, label: l.label, side: l.side, amount: l.amount.toFixed(2) })),
    esi: built.esiDecision,
    snapshot: {
      calc_version: 1,
      month: inputs.month_start,
      basis: inputs.settings.proration_basis,
      employee: emp,
      rules: inputs.rules.filter((r) => built.ruleIds.includes(r.id)),
      rule_ids: built.ruleIds,
      structure_ids: built.structureIds,
      adjustment_ids: built.adjustmentIds,
      esi_covered: built.input.esiCovered,
    },
  };
}

/** Compute every employee of a run. */
export function computeRun(inputs: PayrollInputs) {
  return inputs.employees.map((emp) => {
    const built = buildItem(emp, inputs);
    return { built, result: calculate(built.input, built.rules) };
  });
}
