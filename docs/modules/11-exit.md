# Module 11: Exit and separation

**Goal:** run every exit the same way: resignation or termination, notice, clearance checklist,
full and final settlement on time, letters, and access removed, with nothing forgotten.
**Depends on:** 02, 03 (leave balances), 06 (payroll), 08 (letters, employment terms), 09 (assets), 10 (claims, advances).
**Status:** built (1 Jan 2027), with the proposed defaults; see Status below. Indian rules behind it: `research-08-11-india.md`.
This module replaces the line in module 06 that kept full and final settlement out of the app.

## Why (Indian context)
- **Two working days.** Code on Wages 2019 s.17(2), in force from 21 Nov 2025: wages due to an employee who is
  removed, dismissed, retrenched, **resigns**, or loses employment through closure are paid within two working days.
  Lawyers read this as covering wages (not necessarily every settlement item, such as gratuity, which has its own
  30-day rule). States may set different limits. The app tracks the due date and warns.
- **Gratuity** (Code on Social Security 2020, for exits from 21 Nov 2025): 15 days' wages per completed year of
  service, month taken as 26 days, after 5 years' continuous service (1 year for fixed-term employees, pro rata;
  no minimum on death or disablement). Ceiling ₹20 lakh. "Wages" follow the Codes' definition (basic + DA +
  retaining allowance, with the 50% add-back already in payroll). Rounding of the last part-year (6 months or more
  counts as a year) must be confirmed against the final rules.
- **Leave encashment:** OSH Code s.32 lets workers carry forward up to 30 days and encash the rest; unused
  encashable leave is normally paid in the F&F. Tax: on resignation it is taxable salary; the ₹25 lakh exemption
  applies only on retirement (confirm under the 2025 Act).
- **Recoveries** (notice shortfall, advances, assets) are allowed only as the Code on Wages permits:
  authorised deductions, not above the actual loss for damage/loss, total within 50% of wages in a wage period.
- **EPFO:** the employer records the date of exit and reason (C cessation, S superannuation, R retirement,
  D death in service, P permanent disablement) on the EPFO portal; PF transfer and withdrawal are the
  employee's claim on the EPFO portal. The app gives the admin the data; it does not file with EPFO.
- **Letters:** relieving and experience letters are not required by statute but expected by the next employer.
- **DPDP Act:** once the purpose ends and legal retention is over, personal data must be erased (in full force
  13 May 2027).

## Tables
| Table | Columns |
| --- | --- |
| separations | employee_id (one open per employee), type (resignation, termination, retirement, end_of_contract, death, absconding, mutual), initiated_by, submitted_on, reason_category, reason_text, notice_days (from employment terms), requested_last_day, approved_last_day, notice_shortfall_days, shortfall_action (recover, waive, adjust_leave), status (submitted, accepted, withdrawn, in_clearance, settlement, closed), approver_id, decided_at, rehire_eligible, epf_exit_reason (C, S, R, D, P) |
| exit_templates / exit_template_items | name; title, owner (manager, it, admin, finance, hr), required, due_offset_days (from last day), auto (assets, advances, claims) |
| exit_tasks | separation_id, copied fields, status (pending, done, not_applicable), done_by, done_at, note |
| exit_interviews | separation_id, answers jsonb, conducted_by, conducted_on (admins only, confidential) |
| fnf_statements | separation_id, status (draft, computed, reviewed, approved, paid), wages_due_date, other_due_date, inputs_hash, snapshot jsonb, approved_by, paid_on, payment_reference |
| fnf_lines | statement_id, code, label, side (earning, deduction), amount, basis text |
| retention_holds | employee_id, erase_after date, reason; erasure_log (what was erased, when, by whom) |

## Rules
- **Start:** the employee submits a resignation (reason, requested last day) or an admin records any type.
  The manager (`approver_for`) or an admin accepts and fixes `approved_last_day`. A resignation can be withdrawn
  until accepted; after that only an admin can cancel.
- **Notice:** shortfall = notice_days − days between submission and approved last day (or as the admin waives).
  Shortfall recovery uses the company setting (default basic ÷ 30 per day) and can be waived with a reason.
- **Checklist** starts on acceptance from the template. `auto` tasks close themselves: assets (all assignments
  returned or a recovery decided, module 09), advances settled and claims decided (module 10), leave applied
  after the last day cancelled (module 03). Manager handover, IT access removal, ID card, exit interview are
  manual tasks.
- **F&F calculation is pure TypeScript** next to payroll (`features/exit/fnf.ts`), with worked cases like `cases.ts`:
  1. Salary for days worked in the final month, through the existing payroll calculation (PF, ESI, PT as usual).
  2. Leave encashment: closing balance of encashable leave types (`leave_types.encash_on_exit`, new) × daily
     rate (setting: (basic + DA) ÷ 26 or ÷ 30).
  3. Gratuity when eligible, capped at ₹20,00,000.
  4. Notice pay in lieu (paid by the company) or notice shortfall recovery.
  5. Reimbursements approved but unpaid (module 10); bonus or other dues as admin lines with a reason.
  6. Deductions: advances not settled, asset recoveries decided (module 09), other recoveries with a reason.
  7. TDS: entered by the admin (no tax engine, as in module 06).
  The 50% cap on deductions is checked on the wage part; anything beyond is shown as "recover separately".
  Negative net blocks approval.
- **Deadlines:** `wages_due_date` = 2 working days after the last day (`working_days`); `other_due_date` =
  30 days (gratuity). Admins are notified from the last day; overdue statements show red on the board.
  The admin may pay wages first and the rest after clearance (two payments on one statement).
- **Approval and lock:** same states and second-approver option as payroll runs; approval writes the final
  month into `payroll_month_locks` for that employee; leave and time in it can no longer change; the leave
  ledger gets an `encashment` debit.
- **Exit day job:** on `approved_last_day` set `employees.exit_date`, deactivate the membership with
  `deactivate_member` (manager replacement asked earlier, at acceptance), revoke open invitations, end support
  for that user's items. Nothing is deleted.
- **Letters:** relieving and experience letters from module 08 templates, issued by an admin after clearance;
  stored as documents. Withholding a relieving letter for unpaid recovery is the company's policy setting
  (default: do not withhold).
- **After exit:** the former employee can no longer sign in; letters and final payslip are sent as short-lived
  links by email when issued (link only, as `notify()` does).
- **Retention:** on close, a `retention_hold` is set (default: 8 years after exit for wage, PF, tax and
  payroll records); a monthly job lists records past `erase_after` for an admin to confirm erasure of
  optional personal data (photos, emergency contacts, nominees, personal email, uploads not needed by law).
  Payroll and statutory registers are kept.
- Visibility: the leaver sees their separation, tasks assigned to them and their F&F once approved; managers
  see their reports' separations (no salary figures); F&F, exit interviews and recoveries are admin-only.

## Screens
Employee: resign (reason, last day, preview of notice), my exit (status, tasks, documents to download).
Manager: accept/negotiate last day, handover task. Admin: exit board (by last day, overdue F&F, open tasks),
separation detail, checklist, exit interview, F&F wizard (inputs, compute, review, approve, mark paid, PDF),
letters, EPFO exit data export, retention and erasure screen.

## Decisions to confirm (proposed defaults)
1. Default notice: from employment terms; 30 days if missing. Shortfall rate basic ÷ 30 per day.
2. Leave encashment rate (basic + DA) ÷ 26 per day (as gratuity), configurable to ÷ 30.
3. Earned/privilege leave encashable on exit; casual and sick not (per leave type flag).
4. Part year of 6 months or more counts as a full year for gratuity: confirm with counsel before go-live.
5. Wages paid within 2 working days even if clearance is open; remaining items after clearance.
6. Relieving letter not withheld for recoveries.
7. Retention 8 years after exit for statutory records; optional data erased after 1 year (admin confirms).
8. Absconding: separation recorded by admin after the company's notice process, last day = last day present.

## Tests that must pass
- [x] F&F worked cases to the rupee (at least 12: resignation with full notice, with shortfall, waived,
      termination with notice pay, gratuity at 4y 6m, 4y 5m, fixed-term 1y 7m, ceiling, death in service,
      leave encashment, advance and asset recovery hitting the 50% cap, negative net blocked).
- [x] `wages_due_date` skips weekly offs and holidays (uses `working_days`).
- [x] One open separation per employee, including concurrent submissions.
- [x] Withdrawal allowed before acceptance only; acceptance by self refused.
- [x] Checklist cannot close with an open asset assignment, unsettled advance or undecided claim.
- [x] Approved F&F locks the final month for that employee and writes the leave encashment debit once.
- [x] Exit-day job sets exit date and deactivates the user; running it twice changes nothing.
- [x] Manager cannot read F&F amounts or exit interviews; leaver sees F&F only after approval.
- [x] Erasure removes only optional data and keeps payroll and statutory records; it is logged.
- [x] Company B cannot see company A's separations (fixture row + `01_tenant_isolation`).

## Status (1 Jan 2027)
Built with the proposed defaults above. Tests: `supabase/tests/database/11_exit.test.sql` (71), the worked cases in
`features/exit/cases.ts` (15, checked in `fnf.test.ts`, to the rupee, every step in the comments: agreed as the
default, pending the accountant's review) and `build.test.ts` (inputs → calculation). Differences from the text above:
- **The final month is frozen per person**, not in `payroll_month_locks` (that table freezes a whole company month).
  `employee_payroll_locks` holds the person's "locked through" date; a trigger refuses leave, time entries,
  absences and payroll adjustments up to it (hint `payroll_locked`).
- **Payroll and the settlement share one input routine.** `payroll_inputs(run)` now calls
  `private.payroll_inputs_core(...)`, which the settlement also calls for one person up to the last day. A regular
  run leaves out anyone whose approved settlement includes that month's salary, and adjustments settled in it. The
  settlement includes the final month's salary only when no approved regular run already paid it.
- **`employees.exit_date` is set by the exit-day job** the day after the last day, not at acceptance: the
  employees guard lets only admins change it, and until then leave, time and payroll treat the person as active.
  The job also moves their reports (to the replacement chosen at acceptance, else the leaver's manager),
  deactivates the membership (it notifies admins instead if the leaver is the last admin) and revokes invitations.
  It runs daily from pg_cron (`hrms-exit-daily`) and is idempotent.
- **Encashment is written once** because approval happens once (the status check), not through a unique index: an
  index cannot use the new `encashment` ledger kind in the migration that adds it. Days set off against a notice
  shortfall are debited with the encashed days (they are used up either way).
- **50% limit:** recoveries (notice shortfall, advances, asset recoveries, other recoveries, in that order) fill the
  room left by statutory deductions and TDS within half of the wages in the settlement (final-month wages + leave
  encashment + notice pay). Gratuity is not in the base. Statutory deductions and TDS are always made.
- **Erasure never deletes rows:** emergency contacts and nominees are overwritten ("Erased") and archived,
  optional documents archived and their files removed, personal fields cleared; the audit log masks them. It is
  one admin action per person on the retention screen once `optional_erase_after` has passed (no monthly job).
- **Letters after exit are not emailed:** the person can no longer sign in, so a link would not open. Relieving and
  experience letters are stored with their documents for HR to send. Letter references: `REL/...`, `EXP/...`;
  the `{{exit.last_day}}` placeholder is new.
- **EPFO export:** a CSV of leavers (code, name, UAN, date of exit, EPF exit reason), audited and neutralised. The
  EPF reason is chosen on closing (default C; D for death, R for retirement). There is no PDF statement yet: the
  settlement and its lines are on the exit page and the leaver's Resignation page.
- Managers accept resignations in Approvals and see their team's exits and handover tasks on the Resignation page.

## Prompt
> Read CLAUDE.md, docs/modules/11-exit.md and docs/modules/research-08-11-india.md. Plan this module only.
> Before any code, give me the F&F worked cases with every step shown, so my accountant can check them.
> Point out anything in the spec that looks wrong or unverified. Wait for approval.
