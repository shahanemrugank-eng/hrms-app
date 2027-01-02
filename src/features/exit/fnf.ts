/**
 * Full and final settlement: a pure calculation. Inputs in, lines out; no database, no clock, Decimal only.
 * The worked cases are in `cases.ts` (checked in `fnf.test.ts`); keep them and this comment in step.
 *
 * 1. Salary for the final month comes in already calculated by the payroll calculation (PF, ESI, PT as usual),
 *    or not at all when a regular payroll run already paid it.
 * 2. Rates come from the structure in force on the last day (full monthly amounts):
 *    - wage components (basic + DA + retaining allowance) = the components that count as wages;
 *    - gratuity wages = those, with the 50% add-back (as payroll's wagesAfterRule);
 *    - notice rate per day = basic (or gross, by setting) ÷ 30.
 * 3. Leave encashment = encashable days × wage components ÷ 26 (or ÷ 30), to the rupee. With the notice shortfall
 *    "adjusted against leave", shortfall days are first taken from the encashable days.
 * 4. Gratuity = gratuity wages × 15 / 26 × years, to the rupee, at most the ceiling (₹20,00,000).
 *    Years: completed years, plus one if the part-year is 6 months or more (setting; confirm with counsel).
 *    Eligible after 5 years (after that rounding); fixed-term employees after 1 completed year, pro rata
 *    (years + completed months ÷ 12, no rounding); on death, with no minimum.
 * 5. Notice: a termination pays the unserved notice (notice pay in lieu); a resignation or absconding recovers it
 *    when the action is "recover"; "waive" neither. Retirement, end of contract, death and mutual: nothing.
 * 6. Unpaid approved reimbursements are added to the paisa, outside gross. Admin items: earnings and deductions.
 * 7. Recoveries (notice shortfall, advances, asset recoveries, other deductions, in that order) are limited so that
 *    all deductions stay within half of the wages in the settlement (final month wages + leave encashment +
 *    notice pay). Statutory deductions (PF, ESI, PT, TDS) are always made; what does not fit is shown as
 *    "recover separately".
 * 8. Net = earnings + reimbursements − statutory deductions − recoveries made − TDS. A negative net blocks approval.
 */
import { Decimal, money, roundRupee, sum, type MoneyInput } from "@/lib/money";

import { wagesAfterRule, type ComponentLine, type Rules } from "../payroll/calc";

export type SeparationType =
  "resignation" | "termination" | "retirement" | "end_of_contract" | "death" | "absconding" | "mutual";

export interface SalaryPart {
  gross: MoneyInput;
  wages: MoneyInput;
  /** Employee deductions of the final month (PF, ESI, PT, payroll adjustments). */
  deductions: MoneyInput;
  lines: { code: string; label: string; side: "earning" | "deduction" | "reimbursement"; amount: MoneyInput }[];
}

export interface Ref {
  ref: string;
  label: string;
  amount: MoneyInput;
}

export interface FnfInput {
  type: SeparationType;
  employmentType: string;
  joinDate: string;
  lastDay: string;
  noticeDays: number;
  shortfallDays: number;
  shortfallAction: "recover" | "waive" | "adjust_leave" | null;
  /** Monthly amounts of the structure in force on the last day. */
  structure: ComponentLine[];
  rules: Rules;
  settings: {
    shortfallBasis: "basic" | "gross";
    encashmentDivisor: 26 | 30;
    gratuityRoundHalfYear: boolean;
    gratuityCeiling?: MoneyInput;
  };
  salary: SalaryPart | null;
  leave: { ref: string; code: string; name: string; days: MoneyInput }[];
  reimbursements: Ref[];
  advances: Ref[];
  assetRecoveries: Ref[];
  items: (Ref & { side: "earning" | "deduction"; reason: string })[];
  tds: MoneyInput;
}

export type FnfSide = "earning" | "deduction" | "reimbursement" | "recover_separately";

export interface FnfLine {
  code: string;
  label: string;
  side: FnfSide;
  amount: Decimal;
  basis?: string;
}

export interface FnfResult {
  lines: FnfLine[];
  service: { years: number; months: number; days: number; gratuityYears: Decimal; eligible: boolean };
  encashed: { ref: string; days: Decimal }[];
  grossEarnings: Decimal;
  reimbursements: Decimal;
  statutoryDeductions: Decimal;
  recoveries: Decimal;
  totalDeductions: Decimal;
  recoverSeparately: Decimal;
  capBase: Decimal;
  net: Decimal;
  salaryIncluded: boolean;
  negativeNet: boolean;
}

export const GRATUITY_CEILING = 2000000;
const ZERO = new Decimal(0);

function parts(d: string): [number, number, number] {
  const [y, m, day] = d.split("-").map(Number);
  return [y!, m!, day!];
}

/** Completed years, months and days of service from the join date to the last day, both counted. */
export function serviceOf(joinDate: string, lastDay: string): { years: number; months: number; days: number } {
  const [jy, jm, jd] = parts(joinDate);
  const [ly, lm, ld] = parts(lastDay);
  const end = new Date(Date.UTC(ly, lm - 1, ld + 1)); // the day after the last day
  let years = end.getUTCFullYear() - jy;
  let months = end.getUTCMonth() + 1 - jm;
  let days = end.getUTCDate() - jd;
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

const fmt = (v: Decimal) => v.toFixed(2);

export function calculateFnf(input: FnfInput): FnfResult {
  const lines: FnfLine[] = [];
  const earnings = input.structure.filter((l) => l.type === "earning");
  const total = sum(earnings.map((l) => l.amount));
  const wageComponents = sum(earnings.filter((l) => l.countsAsWage).map((l) => l.amount));
  const gratuityWages = wagesAfterRule(total, wageComponents, input.rules);
  const basic = earnings.find((l) => l.code === "BASIC");
  const noticeMonthly =
    input.settings.shortfallBasis === "gross" ? total : basic ? money(basic.amount) : wageComponents;
  const noticeRate = noticeMonthly.dividedBy(30);

  // 1. Salary for the final month.
  let salaryWages = ZERO;
  let statutory = ZERO;
  let reimbursements = ZERO;
  if (input.salary) {
    salaryWages = money(input.salary.wages);
    statutory = money(input.salary.deductions);
    for (const l of input.salary.lines) {
      lines.push({ code: `SAL_${l.code}`.slice(0, 40), label: l.label, side: l.side, amount: money(l.amount) });
      if (l.side === "reimbursement") reimbursements = reimbursements.plus(money(l.amount));
    }
  }
  const salaryGross = input.salary ? money(input.salary.gross) : ZERO;

  // 3. Leave encashment (after any shortfall adjusted against leave).
  const noticeSide =
    input.type === "termination"
      ? "pay"
      : (input.type === "resignation" || input.type === "absconding") && input.shortfallAction !== "waive"
        ? "recover"
        : "none";
  let shortfall = new Decimal(input.shortfallDays);
  const encashRate = wageComponents.dividedBy(input.settings.encashmentDivisor);
  const encashed: { ref: string; days: Decimal }[] = [];
  let adjusted = ZERO;
  let encashment = ZERO;
  for (const l of input.leave) {
    let days = Decimal.max(money(l.days), 0);
    if (noticeSide === "recover" && input.shortfallAction === "adjust_leave" && shortfall.greaterThan(0)) {
      const take = Decimal.min(days, shortfall);
      days = days.minus(take);
      shortfall = shortfall.minus(take);
      adjusted = adjusted.plus(take);
    }
    // The ledger debit covers the days taken for the shortfall too: they are used up either way.
    encashed.push({ ref: l.ref, days: Decimal.max(money(l.days), 0) });
    if (days.greaterThan(0)) {
      const amount = roundRupee(days.times(encashRate));
      encashment = encashment.plus(amount);
      lines.push({
        code: `LEAVE_${l.code}`
          .toUpperCase()
          .replace(/[^A-Z0-9_]/g, "")
          .slice(0, 40),
        label: `Leave encashment: ${l.name}`,
        side: "earning",
        amount,
        basis: `${days.toString()} days × ${fmt(wageComponents)} ÷ ${input.settings.encashmentDivisor}`,
      });
    }
  }
  if (adjusted.greaterThan(0)) {
    lines.push({
      code: "NOTICE_ADJUSTED",
      label: "Notice shortfall set off against leave",
      side: "deduction",
      amount: ZERO,
      basis: `${adjusted.toString()} day(s) of leave used for the notice shortfall`,
    });
  }

  // 4. Gratuity.
  const service = serviceOf(input.joinDate, input.lastDay);
  const fixedTerm = input.employmentType === "fixed_term";
  const rounded = service.years + (input.settings.gratuityRoundHalfYear && service.months >= 6 ? 1 : 0);
  const gratuityYears = fixedTerm
    ? new Decimal(service.years).plus(new Decimal(service.months).dividedBy(12))
    : new Decimal(rounded);
  const eligible = input.type === "death" ? rounded > 0 || fixedTerm : fixedTerm ? service.years >= 1 : rounded >= 5;
  let gratuity = ZERO;
  if (eligible && gratuityYears.greaterThan(0)) {
    const exact = gratuityWages.times(15).dividedBy(26).times(gratuityYears);
    gratuity = Decimal.min(roundRupee(exact), money(input.settings.gratuityCeiling ?? GRATUITY_CEILING));
    lines.push({
      code: "GRATUITY",
      label: "Gratuity",
      side: "earning",
      amount: gratuity,
      basis: `${fmt(gratuityWages)} × 15 ÷ 26 × ${fixedTerm ? `${service.years} + ${service.months}/12` : rounded} year(s)${
        gratuity.lessThan(roundRupee(exact)) ? " (capped)" : ""
      }`,
    });
  }

  // 5. Notice.
  let noticePay = ZERO;
  let noticeRecovery = ZERO;
  if (shortfall.greaterThan(0) && noticeSide === "pay") {
    noticePay = roundRupee(shortfall.times(noticeRate));
    lines.push({
      code: "NOTICE_PAY",
      label: "Notice pay in lieu",
      side: "earning",
      amount: noticePay,
      basis: `${shortfall.toString()} day(s) × ${fmt(noticeMonthly)} ÷ 30`,
    });
  } else if (shortfall.greaterThan(0) && noticeSide === "recover") {
    noticeRecovery = roundRupee(shortfall.times(noticeRate));
  }

  // 6. Reimbursements and admin earnings.
  for (const r of input.reimbursements) {
    const amount = money(r.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    reimbursements = reimbursements.plus(amount);
    lines.push({ code: "REIMBURSEMENT", label: r.label, side: "reimbursement", amount });
  }
  let otherEarnings = ZERO;
  for (const i of input.items.filter((x) => x.side === "earning")) {
    const amount = roundRupee(money(i.amount));
    otherEarnings = otherEarnings.plus(amount);
    lines.push({ code: "OTHER_EARNING", label: i.label, side: "earning", amount, basis: i.reason });
  }

  // 7. Recoveries within half of the wages.
  const tds = roundRupee(money(input.tds));
  const capBase = salaryWages.plus(encashment).plus(noticePay);
  let room = Decimal.max(capBase.dividedBy(2).minus(statutory).minus(tds), 0);
  const wanted: { code: string; label: string; amount: Decimal; basis?: string }[] = [];
  if (noticeRecovery.greaterThan(0)) {
    wanted.push({
      code: "NOTICE_RECOVERY",
      label: "Notice shortfall recovery",
      amount: noticeRecovery,
      basis: `${shortfall.toString()} day(s) × ${fmt(noticeMonthly)} ÷ 30`,
    });
  }
  for (const a of input.advances) wanted.push({ code: "ADVANCE", label: a.label, amount: money(a.amount) });
  for (const a of input.assetRecoveries)
    wanted.push({ code: "ASSET_RECOVERY", label: a.label, amount: money(a.amount) });
  for (const i of input.items.filter((x) => x.side === "deduction")) {
    wanted.push({ code: "OTHER_RECOVERY", label: i.label, amount: roundRupee(money(i.amount)), basis: i.reason });
  }
  let recoveries = ZERO;
  let separately = ZERO;
  for (const w of wanted) {
    const made = Decimal.min(w.amount, room);
    room = room.minus(made);
    recoveries = recoveries.plus(made);
    if (made.greaterThan(0))
      lines.push({ code: w.code, label: w.label, side: "deduction", amount: made, basis: w.basis });
    const left = w.amount.minus(made);
    if (left.greaterThan(0)) {
      separately = separately.plus(left);
      lines.push({
        code: `${w.code}_LATER`.slice(0, 40),
        label: `${w.label}: recover separately`,
        side: "recover_separately",
        amount: left,
        basis: "Beyond half of the wages in the settlement",
      });
    }
  }
  if (tds.greaterThan(0)) lines.push({ code: "TDS", label: "Income tax (TDS)", side: "deduction", amount: tds });

  const grossEarnings = salaryGross.plus(encashment).plus(gratuity).plus(noticePay).plus(otherEarnings);
  const totalDeductions = statutory.plus(recoveries).plus(tds);
  const net = grossEarnings.plus(reimbursements).minus(totalDeductions);
  return {
    lines,
    service: { ...service, gratuityYears, eligible },
    encashed,
    grossEarnings,
    reimbursements,
    statutoryDeductions: statutory.plus(tds),
    recoveries,
    totalDeductions,
    recoverSeparately: separately,
    capBase,
    net,
    salaryIncluded: input.salary !== null,
    negativeNet: net.isNegative(),
  };
}
