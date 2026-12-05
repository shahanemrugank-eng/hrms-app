# Module 07: Reports, hardening and pilot

**Goal:** make it useful to managers and safe enough for real data.
**Depends on:** 01 to 06.

## Dashboards
- Member: today's hours, timer, my tasks, leave balance, announcements.
- Manager: pending approvals, who is off, missing timesheets, overdue tasks.
- Admin: headcount, payroll status and blockers, old approvals.

## Reports (filter and CSV export)
Time by project and person, estimate against actual, attendance and absences,
leave balances, payroll register. Each respects the same access rules as its screens.

## Hardening
- Review every table's policies and every server action for a capability check.
- Rate limits on sign-in and invitations; security headers; upload checks.
- Dependency audit; confirm no sensitive data in logs or error reports.
- Indexes for `company_id` and common filters; test with 500 employees and a year of data.
- Daily backups, and one rehearsed restore.
- Privacy notice, data export and erasure process, retention settings, breach checklist
  (India's DPDP duties are due from 13 May 2027; have a lawyer review).
- Separate production project with its own keys.

## Pilot
1. One team uses time and leave for two weeks.
2. Payroll runs alongside your current method for at least two months.
3. Switch only after both months match. Do not make April the first live payroll.

## Done when
- [ ] No open critical or high findings. (Own review and `pnpm audit` clean; the attacker-style review in a separate
      session has not run yet: `docs/operations/security.md`.)
- [ ] Restore has been tried successfully. (Rehearsed locally and documented; a real staging/production restore is
      the owner's step: `docs/operations/backup-restore.md`.)
- [ ] Someone other than you has reviewed security. (Not yet.)
- [x] A short user guide exists for each role. (`docs/guides/member.md`, `manager.md`, `admin.md`)

## Built (29 Nov 2026)
- Dashboards on Home for members, managers and admins; Reports with CSV export (audited) for time by project and
  person, estimate against actual, attendance and absences, leave balances, and the payroll register. Each report is
  a database function applying the same rule as its screens (`07_reports` tests that).
- Hardening: see `docs/operations/security.md` (rate limits, headers, upload content checks, log hygiene, server
  action guard test, dependency audit) and `docs/operations/performance.md` (load test with 500 employees and a year
  of data; policies rewritten to scale).
- Privacy: personal-data export, notice draft, retention proposal, breach checklist (`docs/operations/privacy.md`,
  lawyer review needed). Production and pilot checklist: `docs/operations/production-and-pilot.md`.

## Prompts
> Read CLAUDE.md and docs/modules/07-reports-hardening.md. Plan dashboards and reports only.

In a new session:

> Act as an attacker with a member login, then a manager login. Try to read another employee's
> salary or another company's data, approve your own requests, and change locked records.
> Report findings with steps to reproduce. Use only local or staging data. Do not fix anything yet.
