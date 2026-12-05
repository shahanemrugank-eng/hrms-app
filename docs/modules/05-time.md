# Module 05: Time management

**Goal:** time per task for every working day, approved weekly. Logging a day takes under a minute.
**Depends on:** 02, 03, 04. Punch attendance is separate, in module 05b.

## Tables
| Table | Columns |
| --- | --- |
| time_categories | name (Meeting, Training, Admin ...), active |
| timesheets | employee_id, week_start (Monday), status, approver_id, submitted_at, decided_at, decision_note; unique (employee_id, week_start) |
| time_entries | timesheet_id, employee_id, work_date, task_id or category_id (exactly one), minutes, note |
| timers | employee_id (unique), task_id or category_id, started_at |
| correction_requests | employee_id, week_start, reason, status, approver_id |
| absences | employee_id, date, fraction (0.5 or 1), reason, confirmed_by, revoked_at |

## Rules
- 1 to 1440 minutes per entry; a day's total cannot exceed 1440. No future dates.
- Only tasks in projects the employee belongs to.
- One running timer. A timer crossing midnight is split by company time zone.
  A timer over 12 hours must be reviewed before saving.
- Expected hours come from the work week; holidays and full-day leave expect none, half-day leave half.
- Under expected hours is a warning, not a block.
- Approved weeks are locked. Entries older than 7 days need an approved correction request.
- A missing day creates a reminder next morning. **It never creates an absence by itself.**
- Only an admin confirms an absence, and it cannot overlap approved leave. Payroll reads
  `absences`; the employee is notified and can see it.
- Once a month's payroll is approved, its absences are frozen.

## Screens
Weekly grid (copy last week, running totals), timer in the top bar, mobile day view,
team timesheets in the approvals inbox, missing-days list, absence confirmation,
corrections.

## Tests that must pass
- [x] Midnight split and daily limit. (`05_time`, e2e `time.spec` for the top-bar timer)
- [x] Approved week cannot be edited, including through a direct database call as that user. (`05_time`, e2e `time.spec`)
- [x] Self-approval and other-team approval are refused. (`05_time`)
- [x] Missing timesheet produces a reminder and no absence. (`05_time`, e2e `time.spec`)
- [x] Holiday and half-day leave change expected hours. (`05_time`)

## Decisions (agreed defaults, 29 Nov 2026)
1. Weeks run Monday to Sunday; weekly offs and holidays expect 0 hours.
2. Timesheets go to the same approver as leave (`approver_for`); admins can also decide.
3. A submitted week can be withdrawn; a returned week is editable again and shows the approver's note.
4. An approved correction reopens that week (`correction_open`), including entries older than 7 days,
   until it is resubmitted.
5. Missing-day reminders are in-app only (09:00 India time, job `hrms-time-reminders`).
6. Time can be logged on any task in the employee's projects, done tasks included, but not in closed projects.

## Prompt
> Read CLAUDE.md and docs/modules/05-time.md. Review modules 03 and 04, then plan this module only.
> Sketch the weekly grid for desktop and phone before coding. Wait for my approval.
