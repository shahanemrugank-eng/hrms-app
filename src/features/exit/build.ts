/**
 * From the database's fnf_inputs document to the settlement calculation's input. Pure: no database, no clock.
 * The final month's salary goes through the payroll calculation (build.ts + calc.ts) exactly as a payroll run
 * would, except that TDS is the settlement's own figure, entered on the statement.
 */
import { money } from "@/lib/money";

import { calculate, type ComponentLine } from "../payroll/calc";
import { BuildError, buildItem, type PayrollInputs } from "../payroll/build";
import { toRules } from "../payroll/rules";

import { calculateFnf, type FnfInput, type FnfResult, type SalaryPart, type SeparationType } from "./fnf";

export interface FnfInputs {
  statement: { id: string; last_day: string; final_month: string; tds: string | number };
  separation: {
    id: string;
    type: SeparationType;
    submitted_on: string;
    notice_days: number;
    shortfall_days: number;
    shortfall_action: "recover" | "waive" | "adjust_leave" | null;
  };
  employee: { id: string; code: string; join_date: string; employment_type: string; contract_end: string | null };
  settings: {
    shortfall_basis: "basic" | "gross";
    encashment_divisor: number;
    gratuity_round_half_year: boolean;
  } | null;
  salary_paid: boolean;
  payroll: PayrollInputs;
  last_structure: {
    code: string;
    label: string;
    type: "earning" | "deduction";
    counts_as_wage: boolean;
    prorated: boolean;
    amount: string | number;
  }[];
  leave: { leave_type_id: string; code: string; name: string; days: string | number }[];
  reimbursements: { id: string; label: string; amount: string | number }[];
  advances: { id: string; label: string; amount: string | number }[];
  asset_recoveries: { id: string; label: string; amount: string | number }[];
  items: { id: string; label: string; side: "earning" | "deduction"; amount: string | number; reason: string }[];
}

function rulesOf(inputs: FnfInputs) {
  const find = (t: string) => inputs.payroll.rules.find((r) => r.type === t);
  const wage = find("wage_rule");
  const pf = find("pf");
  const esi = find("esi");
  if (!wage || !pf || !esi) throw new BuildError("Statutory rules for the final month are missing");
  return toRules({ wage_rule: wage.values, pf: pf.values, esi: esi.values, pt: null });
}

/** The final month's salary, or null when a regular payroll run already paid it (or there is nothing to pay). */
export function finalMonthSalary(inputs: FnfInputs): SalaryPart | null {
  if (inputs.salary_paid) return null;
  const emp = inputs.payroll.employees.find((e) => e.employee_id === inputs.employee.id);
  if (!emp) return null;
  const built = buildItem(emp, inputs.payroll);
  const r = calculate({ ...built.input, tds: 0 }, built.rules);
  return {
    gross: r.gross.toFixed(2),
    wages: r.wages.toFixed(2),
    deductions: r.deductions.toFixed(2),
    // Employer contributions are not paid to the leaver, so they are not lines of the settlement.
    lines: r.lines.flatMap((l) =>
      l.side === "employer" ? [] : [{ code: l.code, label: l.label, side: l.side, amount: l.amount.toFixed(2) }],
    ),
  };
}

export function toFnfInput(inputs: FnfInputs): FnfInput {
  if (!inputs.last_structure.length) throw new BuildError("This person has no salary structure on their last day");
  const structure: ComponentLine[] = inputs.last_structure.map((l) => ({
    code: l.code,
    label: l.label,
    type: l.type,
    countsAsWage: l.counts_as_wage,
    prorated: l.prorated,
    amount: String(l.amount),
  }));
  const s = inputs.settings;
  return {
    type: inputs.separation.type,
    employmentType: inputs.employee.employment_type,
    joinDate: inputs.employee.join_date,
    lastDay: inputs.statement.last_day,
    noticeDays: inputs.separation.notice_days,
    shortfallDays: inputs.separation.shortfall_days,
    shortfallAction: inputs.separation.shortfall_action,
    structure,
    rules: rulesOf(inputs),
    settings: {
      shortfallBasis: s?.shortfall_basis ?? "basic",
      encashmentDivisor: s?.encashment_divisor === 30 ? 30 : 26,
      gratuityRoundHalfYear: s?.gratuity_round_half_year ?? true,
    },
    salary: finalMonthSalary(inputs),
    leave: inputs.leave.map((l) => ({ ref: l.leave_type_id, code: l.code, name: l.name, days: String(l.days) })),
    reimbursements: inputs.reimbursements.map((r) => ({ ref: r.id, label: r.label, amount: String(r.amount) })),
    advances: inputs.advances.map((r) => ({ ref: r.id, label: r.label, amount: String(r.amount) })),
    assetRecoveries: inputs.asset_recoveries.map((r) => ({ ref: r.id, label: r.label, amount: String(r.amount) })),
    items: inputs.items.map((i) => ({
      ref: i.id,
      label: i.label,
      side: i.side,
      amount: String(i.amount),
      reason: i.reason,
    })),
    tds: String(inputs.statement.tds ?? 0),
  };
}

/** What save_fnf_compute stores: lines, totals and a snapshot (including the leave days to debit). */
export function toSaved(result: FnfResult, input: FnfInput) {
  return {
    // Stored codes are A–Z, 0–9 and _ (at most 40); labels at most 200 characters.
    lines: result.lines.map((l) => ({
      code: l.code
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, "_")
        .slice(0, 40),
      label: l.label.slice(0, 200),
      side: l.side,
      amount: l.amount.toFixed(2),
      basis: l.basis ?? null,
    })),
    totals: {
      gross_earnings: result.grossEarnings.toFixed(2),
      reimbursements: result.reimbursements.toFixed(2),
      total_deductions: result.totalDeductions.toFixed(2),
      recover_separately: result.recoverSeparately.toFixed(2),
      net: result.net.toFixed(2),
      salary_included: result.salaryIncluded,
    },
    snapshot: {
      calc_version: 1,
      service: {
        years: result.service.years,
        months: result.service.months,
        days: result.service.days,
        gratuity_years: result.service.gratuityYears.toFixed(4),
        eligible: result.service.eligible,
      },
      cap_base: result.capBase.toFixed(2),
      encashed: result.encashed
        .filter((e) => e.days.greaterThan(0))
        .map((e) => ({ leave_type_id: e.ref, days: e.days.toFixed(2) })),
      input: { ...input, rules: undefined },
    },
  };
}

export function computeFnf(inputs: FnfInputs) {
  const input = toFnfInput(inputs);
  const result = calculateFnf(input);
  return { input, result, saved: toSaved(result, input), negative: result.net.lessThan(money(0)) };
}
