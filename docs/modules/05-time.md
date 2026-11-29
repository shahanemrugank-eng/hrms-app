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
- [ ] Midnight split and daily limit.
- [ ] Approved week cannot be edited, including through a direct database call as that user.
- [ ] Self-approval and other-team approval are refused.
- [ ] Missing timesheet produces a reminder and no absence.
- [ ] Holiday and half-day leave change expected hours.

## Prompt
> Read CLAUDE.md and docs/modules/05-time.md. Review modules 03 and 04, then plan this module only.
> Sketch the weekly grid for desktop and phone before coding. Wait for my approval.
