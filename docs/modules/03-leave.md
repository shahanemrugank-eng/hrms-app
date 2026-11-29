# Module 03: Leave

**Goal:** apply, approve and track leave with balances that can always be explained.
**Depends on:** 02.

## Tables
| Table | Columns |
| --- | --- |
| leave_types | name, code, paid (bool), annual_quota, accrual (yearly, monthly), carry_forward_max, allow_half_day, allow_negative, count_non_working_days (sandwich), active |
| leave_requests | employee_id, leave_type_id, from_date, to_date, from_half, to_half, days numeric(5,1), reason, status, approver_id, decided_at, decision_note |
| leave_request_days | request_id, date, fraction (0.5 or 1) |
| leave_ledger | employee_id, leave_type_id, leave_year, delta numeric(5,1), kind (opening, accrual, debit, reversal, carry_forward, lapse, adjustment), request_id, note |

## Rules
- Balance = sum of ledger rows. Never stored as an editable number.
- Available = balance minus days in submitted requests.
- Leave year is a company setting; default January to December.
- Days come from `working_days`, unless the type counts non-working days.
- No overlapping submitted or approved days for one employee (database constraint).
- A debit is written at approval, in the same transaction as the status change.
- Members cancel pending requests, or approved future ones. Past approved leave needs an admin. Cancelling writes a reversal.
- Mid-year joiners get a pro-rated quota, rounded to the nearest 0.5.
- Accrual and year-end jobs are idempotent: running twice changes nothing.
- Unpaid leave never needs a balance. It feeds payroll as loss of pay.
- Once a month's payroll is approved, leave in that month cannot change; use a payroll adjustment.

## Screens
My balances with ledger history, apply (shows days counted, balance, teammates off),
my requests, team calendar, approvals inbox (build it generic; module 05 reuses it),
leave type settings, admin balance adjustment with a required note.

## Decisions (agreed defaults, 29 Nov 2026)
- A request reaching into a leave year with no credit yet is refused until that year's credit exists.
- Mid-year joiners: yearly quota × days left in the leave year ÷ days in the year; monthly types accrue from the joining month.
- Rounding to the nearest 0.5; exact quarters round up.
- A negative balance carries forward into the next year.
- Accrual and year end run nightly (pg_cron, 00:30 IST) and can be run on demand from Leave balances.

## Tests that must pass
- [x] Half days; holiday and weekly off inside a range; range across two leave years. (`03_balance_examples`)
- [x] Two simultaneous requests cannot overspend a balance. (e2e `leave.spec`, real concurrent API calls)
- [x] Double approval writes one debit. (`03_leave_rules`, e2e `leave.spec` concurrent)
- [x] Cancel after approval restores the balance. (`03_balance_examples` ex 8, e2e `leave.spec`)
- [x] Self-approval and approving another team are refused. (`03_leave_rules`)
- [x] Accrual run twice gives the same balance. (`03_leave_rules`, `03_balance_examples` ex 10)

## Prompt
> Read CLAUDE.md and docs/modules/03-leave.md. Plan this module only. First give me 10 worked
> balance examples to check by hand. After I confirm them, turn them into tests. Wait for approval.
