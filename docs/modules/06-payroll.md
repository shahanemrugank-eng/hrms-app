# Module 06: Salary and payroll

**Goal:** a correct, repeatable monthly payroll with payslips. Not a tax engine and not a payment system.
**Depends on:** 02, 03, 05, and 05b where a company uses punches.

## Tables
| Table | Columns |
| --- | --- |
| payroll_settings | proration_basis (calendar_days default, working_days, fixed_30), require_second_approver (default false), pf_on_full_wages, registrations |
| salary_components | name, code, type (earning, deduction), counts_as_wage, prorated, active |
| salary_structures | employee_id, effective_from, pf_applicable, eps_eligible, esi_applicable, monthly_tds |
| structure_lines | structure_id, component_id, monthly_amount |
| statutory_rules | company_id (null = platform default), type (wage_rule, pf, esi, pt), state, effective_from, values jsonb, verified_by, verified_on |
| payroll_runs | month, kind (regular, off_cycle), status, computed_by, approved_by, paid_on |
| payroll_items | run_id, employee_id, paid_days, lop_days, gross, wages, deductions, employer_cost, net, snapshot jsonb |
| payroll_lines | item_id, code, label, side (earning, deduction, employer), amount |
| adjustments | employee_id, month, label, side, amount, reason, created_by |

Platform default rules are written by the super admin; companies read them.

## States
`draft -> computed -> reviewed -> approved -> paid -> locked`.
Recompute is allowed from computed or reviewed. After approval nothing changes.
Reopening an approved, unpaid run needs an admin reason and is audited.
With second approval on, the approver differs from the person who computed.

## Calculation order
1. Pick the structure in force; split the month if it changes mid-month.
2. Eligible days from join and exit dates. LOP = unpaid leave days + absences.
3. Prorate each prorated earning by paid days / basis days.
4. Wages = components that count as wage. If excluded components exceed 50% of total
   remuneration, add the excess to wages.
5. PF, if applicable: PF wage = min(wages, ceiling) unless on full wages. Employee 12%.
   Employer 12%, split into EPS (8.33% of wages up to the ceiling, if eps_eligible) and EPF (the rest).
   Add EDLI 0.5% (on wages up to the ceiling) and admin charges 0.5% (company minimum applies).
6. ESI, if covered: employee 0.75%, employer 3.25%, each rounded up to the next rupee.
   Coverage is decided at the start of each contribution period (April-September,
   October-March) and kept to its end.
7. Professional tax from the state slab; TDS = the entered monthly amount.
8. Adjustments, then net = earnings - employee deductions. Negative net blocks approval.

## Seed values to verify (as of November 2026)
PF ceiling 25,000 from 17 September 2026 (15,000 before). ESI ceiling 21,000.
Rates as above. Have an accountant confirm every value, the 8.33% split, what counts in
total remuneration, and all rounding. Record this in `verified_by` and `verified_on`;
block approval while any rule in use is unverified.

## Worked examples (expected values, to be confirmed by your accountant)
30-day month, PF and ESI applicable, EPS eligible, PF and EPS rounded to nearest rupee,
EPF = employer 12% minus EPS. PT, TDS, EDLI and admin charges left out.

| # | Case | Basic | HRA | Special | LOP | Gross | Wages | PF employee | EPS | EPF employer | ESI employee | ESI employer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Normal | 15000 | 6000 | 9000 | 0 | 30000 | 15000 | 1800 | 1250 | 550 | 113 | 488 |
| 2 | 50% add-back, PF capped | 18000 | 17000 | 25000 | 0 | 60000 | 30000 | 3000 | 2083 | 917 | 0 | 0 |
| 3 | Case 1 with loss of pay | 15000 | 6000 | 9000 | 2 | 28000 | 14000 | 1680 | 1166 | 514 | 105 | 455 |

HRA and special are excluded from wages. Basic, HRA, Special columns show the full monthly structure.
Note case 1: ESI applies because it is tested on wages, not gross. Confirm this with your accountant.

## Rules
- Calculation is pure functions: inputs in, lines out, no database or clock.
- Each item stores inputs and rule versions in `snapshot`, so it can be reproduced.
- Blockers before compute: unapproved leave or time in the month, missing structure or bank details,
  and unreviewed attendance exceptions for companies using punches.
- Only admins see others' salaries. Employees see their own payslip after the run is paid.
- Bank CSV and registers are downloaded by an admin, logged, and protected from formula injection.
- The app never moves money.
- This module adds the month lock named in modules 03 and 05: once a run is approved, the database
  refuses changes to that month's leave, absences and time entries. Add tests for it.
- Corrections after lock go into the next month as adjustments.
- Full and final settlement and the income tax engine are out of scope; handle them outside the app.
  (Full and final settlement is planned in module 11, `11-exit.md`; the income tax engine stays out.)

## Screens
Statutory and payroll settings, components, employee salary history, run wizard
(blockers, compute, variance from last month, approve, export, mark paid, lock),
payslip PDF, my payslips, register and PF/ESI summaries.

## Tests that must pass
- [x] All worked examples to the rupee. (`src/features/payroll/calc.test.ts`: all 23 cases)
- [x] Joiner, leaver, mid-month revision, full month of LOP. (cases 4-7; `build.test.ts` for how the inputs become them)
- [x] Wages at, one rupee below and one above each ceiling. (cases 8-13; `calc.test.ts` ESI coverage)
- [x] ESI kept after a raise inside a contribution period. (case 6, `build.test.ts`, `06_payroll`)
- [x] Recompute gives identical results; a locked run cannot change. (`calc.test.ts`, `06_payroll`)
- [x] Manager and member cannot read others' salary through screens, API or exports. (`06_payroll`, e2e `payroll.spec`)

## Status (29 Nov 2026)
Built with the worked cases treated as approved by the owner, pending the accountant's confirmation (see
`06-payroll-plan.md` and the review doc). The seeded statutory rules are unverified: payroll can be computed,
reviewed and exported, but approval is refused until each rule used has a recorded verification (who checked it
and when), as this spec requires.

## Prompt
> Read CLAUDE.md and docs/modules/06-payroll.md. Plan this module only. Before any code, give me
> at least 15 worked cases including the three in the spec, showing each step, so my accountant
> can check them. Point out anything in the spec you think is wrong or unverified. Wait for approval.
