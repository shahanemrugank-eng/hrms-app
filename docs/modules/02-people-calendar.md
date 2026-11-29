# Module 02: People and calendar

**Goal:** employee records, reporting lines and the working calendar that leave, time and payroll share.
**Depends on:** 01.

## Tables
| Table | Columns |
| --- | --- |
| departments | name |
| employees | membership_id (unique), code (unique per company), department_id, designation, manager_id (employee), work_state, join_date, exit_date |
| employee_private | employee_id, date_of_birth, pan, bank_account, ifsc, uan, esi_number |
| documents | employee_id, type, title, storage_path, uploaded_by |
| announcements | title, body, published_at |
| work_weeks | name, weekly_offs (including alternate Saturdays), hours_per_day, is_default |
| holidays | date, name, state (null = whole company) |

## Shared building blocks
- `my_employee_id(company_id)` and `manages(employee_id)` (direct reports).
- `approver_for(employee_id)`: the active manager; otherwise another active admin; otherwise
  `companies.fallback_approver_id`. Never the requester.
  Returns a membership id; every `approver_id` column stores a membership id.
- `working_days(employee_id, from, to)`: applies work week, holidays, join and exit dates. One implementation only.

## Rules
- No reporting loops, and nobody reports to themselves.
- `employee_private`: readable by that employee and admins only. Managers get nothing.
- Encrypt PAN and bank account in the application (AES-256-GCM, key in a server secret). Show last 4 characters.
- Employees edit their phone and photo only. Other changes go through an admin.
- Documents live in a private bucket and are served by short-lived links.
- CSV import: template download, preview, row-level errors, all-or-nothing commit, formula characters neutralised.
- Deactivating a manager with reports asks for a replacement.

## Screens
Directory, employee profile (job, private, documents), add and edit, CSV import,
departments, work weeks, holiday calendar, announcements.

## Tests that must pass
- [x] Manager and member cannot read another person's private record or documents. (`02_privacy`, e2e `people.spec`)
- [x] Reporting loop is rejected. (`02_people_rules`, `02_import`)
- [x] `working_days` handles alternate Saturdays, state holidays, mid-range joining and exit. (`02_working_days`)
- [x] `approver_for` never returns the requester, including the single-admin case. (`02_approver_for`)
- [x] A bad row in a CSV imports nothing. (`02_import`, e2e `people.spec`)

## Prompt
> Read CLAUDE.md and docs/modules/02-people-calendar.md. Review what module 01 built, then plan
> this module only. Start with tests for working_days and approver_for. Wait for approval.
