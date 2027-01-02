/**
 * Payroll calculation: pure functions. Inputs in, lines out; no database, no clock, Decimal only.
 * The order and every rate and rounding follow the worked cases in docs/modules/06-payroll-plan.md
 * (and the "Payroll worked cases for accountant review" doc). Keep the two in step.
 *
 * 1. Prorated earnings: monthly amount x paid days / basis days per structure segment, summed, rounded to the rupee.
 * 2. Gross = earnings + earning adjustments.
 * 3. Wages = wage components; if excluded components exceed 50% of gross, the excess is added.
 * 4. PF: wage capped at the ceiling unless on full wages; employee and employer 12% (nearest rupee);
 *    EPS 8.33% of the PF wage up to the EPS ceiling (0 if not eligible); EPF employer = employer 12% - EPS;
 *    EDLI on the PF wage up to its ceiling; admin on the PF wage (company minimum is checked on the run total).
 * 5. ESI if covered (decided per contribution period, outside this function): 0.75% / 3.25% rounded UP.
 * 6. Professional tax from the state slab on gross; TDS as entered.
 * 7. Net = gross - employee deductions + reimbursements; employer cost = gross + employer contributions.
 *
 * Reimbursements (module 10 expense claims) are not salary: they stay out of gross, wages, PF, ESI and PT, are
 * kept to the paisa, and are added to net pay as their own payslip section.
 */
import { Decimal, money, roundRupee, sum, type MoneyInput } from "@/lib/money";

export type Side = "earning" | "deduction" | "employer" | "reimbursement";

export interface ComponentLine {
  code: string;
  label: string;
  type: "earning" | "deduction";
  countsAsWage: boolean;
  prorated: boolean;
  /** Monthly amount in the structure. */
  amount: MoneyInput;
}

export interface Segment {
  /** Paid days in this segment (eligible days in it minus loss of pay); may be fractional (half days). */
  paidDays: MoneyInput;
  lines: ComponentLine[];
}

export interface Adjustment {
  label: string;
  side: "earning" | "deduction" | "reimbursement";
  amount: MoneyInput;
  countsAsWage: boolean;
}

export interface PtSlab {
  /** Upper bound of gross for this slab (inclusive); null = no upper bound. */
  upTo: number | null;
  amount: number;
  /** Amount in February, if different (e.g. Maharashtra 300). */
  february?: number;
}

export interface Rules {
  wage: { maxExcludedShare: MoneyInput };
  pf: {
    employeeRate: MoneyInput;
    employerRate: MoneyInput;
    epsRate: MoneyInput;
    ceiling: MoneyInput;
    epsCeiling: MoneyInput;
    edliRate: MoneyInput;
    edliCeiling: MoneyInput;
    adminRate: MoneyInput;
  };
  esi: { employeeRate: MoneyInput; employerRate: MoneyInput; threshold: MoneyInput };
  /** Professional tax slabs by category for the employee's state; null = no PT in that state. */
  pt: { standard: PtSlab[]; women?: PtSlab[] } | null;
}

export interface CalcInput {
  basisDays: MoneyInput;
  segments: Segment[];
  pfApplicable: boolean;
  pfFullWages: boolean;
  epsEligible: boolean;
  esiApplicable: boolean;
  /** Coverage for this contribution period, decided when the period started (see esiCoverage). */
  esiCovered: boolean;
  ptCategory: "standard" | "women" | "exempt";
  isFebruary: boolean;
  tds: MoneyInput;
  adjustments: Adjustment[];
}

export interface Line {
  code: string;
  label: string;
  side: Side;
  amount: Decimal;
}

export interface CalcResult {
  lines: Line[];
  gross: Decimal;
  wages: Decimal;
  pfWage: Decimal;
  deductions: Decimal;
  employerCost: Decimal;
  /** Expense reimbursements paid with this payslip (part of net, not of gross). */
  reimbursements: Decimal;
  net: Decimal;
}

const ZERO = new Decimal(0);
const ceilRupee = (v: Decimal) => v.toDecimalPlaces(0, Decimal.ROUND_CEIL);

/** Wages after the 50% rule, from total remuneration and the part that counts as wages. */
export function wagesAfterRule(totalRemuneration: Decimal, wageComponents: Decimal, rules: Rules): Decimal {
  const excluded = totalRemuneration.minus(wageComponents);
  const allowed = totalRemuneration.times(money(rules.wage.maxExcludedShare));
  return excluded.greaterThan(allowed) ? wageComponents.plus(roundRupee(excluded.minus(allowed))) : wageComponents;
}

/**
 * ESI coverage for a contribution period, judged on the monthly rate of wages (full month, no proration)
 * of the structure in force when the period starts (or when the person joins).
 */
export function esiCoverage(lines: ComponentLine[], rules: Rules): { covered: boolean; wages: Decimal } {
  const earnings = lines.filter((l) => l.type === "earning");
  const total = sum(earnings.map((l) => l.amount));
  const wage = sum(earnings.filter((l) => l.countsAsWage).map((l) => l.amount));
  const wages = wagesAfterRule(total, wage, rules);
  return { covered: wages.lessThanOrEqualTo(money(rules.esi.threshold)), wages };
}

export function professionalTax(gross: Decimal, category: CalcInput["ptCategory"], isFebruary: boolean, rules: Rules) {
  if (!rules.pt || category === "exempt") return ZERO;
  const slabs = category === "women" && rules.pt.women ? rules.pt.women : rules.pt.standard;
  const slab = slabs.find((s) => s.upTo === null || gross.lessThanOrEqualTo(s.upTo));
  if (!slab) return ZERO;
  return money(isFebruary && slab.february !== undefined ? slab.february : slab.amount);
}

export function calculate(input: CalcInput, rules: Rules): CalcResult {
  const basis = money(input.basisDays);
  if (basis.lessThanOrEqualTo(0)) throw new RangeError("Basis days must be positive");

  // 1. Earnings and fixed deductions per component, summed over segments, then rounded.
  const order: string[] = [];
  const byCode = new Map<string, { line: ComponentLine; exact: Decimal }>();
  for (const seg of input.segments) {
    const paid = money(seg.paidDays);
    for (const l of seg.lines) {
      const part = l.prorated ? money(l.amount).times(paid).dividedBy(basis) : money(l.amount);
      const cur = byCode.get(l.code);
      if (cur) cur.exact = l.prorated ? cur.exact.plus(part) : part;
      else {
        byCode.set(l.code, { line: l, exact: part });
        order.push(l.code);
      }
    }
  }
  const lines: Line[] = [];
  let earnings = ZERO;
  let wageComponents = ZERO;
  let fixedDeductions = ZERO;
  for (const code of order) {
    const { line, exact } = byCode.get(code)!;
    const amount = roundRupee(exact);
    if (line.type === "earning") {
      earnings = earnings.plus(amount);
      if (line.countsAsWage) wageComponents = wageComponents.plus(amount);
      lines.push({ code, label: line.label, side: "earning", amount });
    } else {
      fixedDeductions = fixedDeductions.plus(amount);
      lines.push({ code, label: line.label, side: "deduction", amount });
    }
  }

  // 2. Adjustments.
  let adjEarnings = ZERO;
  let adjDeductions = ZERO;
  let reimbursements = ZERO;
  input.adjustments.forEach((a, i) => {
    if (a.side === "reimbursement") {
      const exact = money(a.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      reimbursements = reimbursements.plus(exact);
      lines.push({ code: `RMB${i + 1}`, label: a.label, side: "reimbursement", amount: exact });
      return;
    }
    const amount = roundRupee(money(a.amount));
    if (a.side === "earning") {
      adjEarnings = adjEarnings.plus(amount);
      if (a.countsAsWage) wageComponents = wageComponents.plus(amount);
      lines.push({ code: `ADJ${i + 1}`, label: a.label, side: "earning", amount });
    } else {
      adjDeductions = adjDeductions.plus(amount);
      lines.push({ code: `ADJ${i + 1}`, label: a.label, side: "deduction", amount });
    }
  });
  const gross = earnings.plus(adjEarnings);

  // 3. Wages.
  const wages = wagesAfterRule(gross, wageComponents, rules);

  // 4. PF.
  let pfWage = ZERO;
  let pfEe = ZERO;
  let employerPf = ZERO;
  let edli = ZERO;
  let admin = ZERO;
  if (input.pfApplicable) {
    const pf = rules.pf;
    pfWage = input.pfFullWages ? wages : Decimal.min(wages, money(pf.ceiling));
    pfEe = roundRupee(pfWage.times(money(pf.employeeRate)));
    const er = roundRupee(pfWage.times(money(pf.employerRate)));
    const eps = input.epsEligible
      ? roundRupee(Decimal.min(pfWage, money(pf.epsCeiling)).times(money(pf.epsRate)))
      : ZERO;
    const epf = er.minus(eps);
    edli = roundRupee(Decimal.min(pfWage, money(pf.edliCeiling)).times(money(pf.edliRate)));
    admin = roundRupee(pfWage.times(money(pf.adminRate)));
    employerPf = er;
    lines.push({ code: "PF_EE", label: "Provident fund", side: "deduction", amount: pfEe });
    lines.push({ code: "EPS", label: "Pension (EPS)", side: "employer", amount: eps });
    lines.push({ code: "EPF_ER", label: "Provident fund (employer)", side: "employer", amount: epf });
    lines.push({ code: "EDLI", label: "EDLI", side: "employer", amount: edli });
    lines.push({ code: "PF_ADMIN", label: "PF admin charges", side: "employer", amount: admin });
  }

  // 5. ESI.
  let esiEe = ZERO;
  let esiEr = ZERO;
  if (input.esiApplicable && input.esiCovered) {
    esiEe = ceilRupee(wages.times(money(rules.esi.employeeRate)));
    esiEr = ceilRupee(wages.times(money(rules.esi.employerRate)));
    lines.push({ code: "ESI_EE", label: "ESI", side: "deduction", amount: esiEe });
    lines.push({ code: "ESI_ER", label: "ESI (employer)", side: "employer", amount: esiEr });
  }

  // 6. PT and TDS.
  const pt = professionalTax(gross, input.ptCategory, input.isFebruary, rules);
  if (!pt.isZero()) lines.push({ code: "PT", label: "Professional tax", side: "deduction", amount: pt });
  const tds = roundRupee(money(input.tds));
  if (!tds.isZero()) lines.push({ code: "TDS", label: "Income tax (TDS)", side: "deduction", amount: tds });

  // 7. Totals.
  const deductions = pfEe.plus(esiEe).plus(pt).plus(tds).plus(fixedDeductions).plus(adjDeductions);
  const employerCost = gross.plus(employerPf).plus(edli).plus(admin).plus(esiEr);
  return {
    lines,
    gross,
    wages,
    pfWage,
    deductions,
    employerCost,
    reimbursements,
    net: gross.minus(deductions).plus(reimbursements),
  };
}

/** Amount of a line by code (0 if absent). */
export function lineAmount(result: CalcResult, code: string): Decimal {
  return result.lines.find((l) => l.code === code)?.amount ?? ZERO;
}
