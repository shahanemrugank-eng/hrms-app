# Module 06: Payroll — plan (awaiting approval)

Status: built on 29 Nov 2026 with the cases treated as approved by the owner; the accountant's confirmation is still
outstanding. Statutory rules stay unverified until then, which blocks approving a payroll.

- Worked cases for the accountant (23 cases, 12 points to confirm): the "Payroll worked cases for accountant
  review" doc (claude.ai/artifact/4UYERn3BqxjdcYW53CDKCc). The spec's three examples are reproduced to the rupee.
- Once approved, the cases become the fixture `src/features/payroll/cases.ts` and the unit tests run every one.

## Points to confirm before building (details in the doc)

1. ESI wage base: wages after the 50% rule (spec) or gross (ESI Act); for coverage and contributions.
2. PF ceiling 25,000 from 17 Sep 2026: notification and date.
3. EPS ceiling: does it move to 25,000 (EPS 2,083) or stay 15,000 (EPS 1,250)?
4. Ceiling change mid-month: proposed rule in force on the 1st of the wage month.
5. PF on wages after the 50% add-back.
6. 50% rule: strictly "exceeds", on actual month earnings after proration.
7. ESI coverage for joiners/leavers judged on the monthly rate.
8. Rounding: lines to the rupee half-up; PF/EPS/EDLI/admin nearest; EPF = employer 12% − EPS; ESI up.
9. EDLI ceiling; admin minimum per establishment (company total, not payslip).
10. EPS eligibility set per employee.
11. Professional tax slabs per state (Maharashtra from memory; others needed).
12. Proration bases, LOP definition (unpaid leave + absences), arrears counted in the month paid.

## Design

**Pure calculation** — `src/features/payroll/calc.ts`: `calculate(inputs, rules) → { lines, totals, snapshot }`.
No database, no clock, `Decimal` only. Inputs: structure segments in force, eligible and LOP days, basis days,
coverage facts (ESI period start wage), adjustments, PT state/gender, TDS. Rules: a versioned set picked by date.

**Tables** (all company-scoped, RLS: admins only; employees read their own items only after the run is paid):
`payroll_settings`, `salary_components`, `salary_structures` + `structure_lines`, `statutory_rules`
(company_id null = platform default, written by the super admin; `verified_by`/`verified_on`),
`payroll_runs`, `payroll_items` (+ `snapshot` jsonb of inputs and rule versions), `payroll_lines`,
`adjustments`, `esi_coverage` (per employee per contribution period).

**Run states** `draft → computed → reviewed → approved → paid → locked`, enforced by SQL functions and a guard
trigger (as leave and time). Recompute only from computed/reviewed; reopening approved-unpaid needs an admin
reason (audited); second approver optional. Approval inserts `payroll_month_locks`, which modules 03, 05 and 05b
already honour. Approval is refused while: any rule used is unverified, any item has a negative net.

**Compute** — a server action gathers inputs from the database (structures, `working_days`, unpaid leave days,
confirmed absences, attendance exceptions), calls `calculate()` per employee, and writes items + lines in one
SQL call. Blockers before compute: unapproved leave or timesheets in the month, missing structure or bank
details, unreviewed attendance exceptions (companies using punches).

**Screens**: payroll and statutory settings (platform defaults read-only, company overrides), components,
salary history per employee, run wizard (blockers → compute → variance vs last month → review → approve →
bank CSV and registers → mark paid → lock), payslip PDF, My payslips, register and PF/ESI summaries.
Exports: admin only, audited, every cell neutralised (`toCsv`).

## Tests that must pass (spec) and where

| Test | Where |
| --- | --- |
| All worked examples to the rupee | unit: every approved case through `calculate()` |
| Joiner, leaver, mid-month revision, full month of LOP | unit cases 4-7, plus a database test of the inputs gathered |
| Wages at, 1 below and 1 above each ceiling | unit cases 8-13 |
| ESI kept after a raise inside a contribution period | unit case 6 + database test of `esi_coverage` |
| Recompute is identical; a locked run cannot change | database tests (guard, snapshot hash) |
| Manager and member cannot read others' salary (screens, API, exports) | pgTAP isolation + e2e |
| Month lock freezes leave, absences, time entries, punches | database tests across modules 03, 05, 05b |
