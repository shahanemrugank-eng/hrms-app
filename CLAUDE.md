# HRMS — working rules

Multi-company HR app: people, leave, work tracking, later payroll. Built module by module from `docs/modules/`.
Build one module at a time, in order. Each module's "Tests that must pass" list is its definition of done.

## Stack

Next.js (App Router, TypeScript strict) · Tailwind v4 · shadcn/ui (new-york, Radix) · Supabase (Postgres, Auth, Storage)
· Zod · decimal.js · Vitest · pgTAP · Playwright · pnpm · Vercel.

## Layout

```
src/
  app/                    routes only; keep logic out of page files
    (app)/                signed-in area, wrapped in the app shell
    api/health/           liveness check
  components/
    ui/                   shadcn primitives (generated style; edit sparingly)
    shell/                left menu, top bar, phone drawer, nav config
    shared/               data table, page header, empty/loading/error states, status badge, confirm dialog
  features/<module>/      a module's server actions and schemas (auth, invitations, users, company, platform…)
  lib/
    env/                  Zod-validated environment (client.ts, server.ts)
    supabase/             client.ts (browser), server.ts (user, RLS), admin.ts (service role, server only)
    auth/                 session (who, MFA, companies, active company), requireCapability, shell data
    capabilities.ts       role → capability map
    audit.ts, notify.ts, email.ts, action.ts (ActionResult + friendlyError)
    crypto/pii.ts         field encryption (PAN, bank account)
    storage.ts            private buckets, uploads, signed links
    csv.ts                CSV parse/write with formula neutralisation
    dates/                company time-zone helpers — the only place dates are converted
    money/                Decimal + INR formatting — never use JS numbers for money
supabase/
  migrations/             timestamped SQL; never edit a migration that has reached staging
  tests/database/         pgTAP tests, run by `pnpm test:db`
  tests/helpers/          shared pgTAP fixture (setup.psql: not run as a test itself)
  seed.sql                local demo data only
scripts/                  one-off server scripts (create-super-admin.ts)
tests/e2e/                Playwright
docs/modules/             module specs
```

## Rules

- **Security lives in the database.** Every `public` table has RLS (a test fails otherwise). Policies first, UI second.
  Never rely on hiding a button.
- `lib/supabase/admin.ts` bypasses RLS: only for scripts, jobs and flows that have already authorised the caller.
- Every table that belongs to a company has `company_id` and is filtered by it in its policies.
- IDs are `uuid default gen_random_uuid()`. Tables get `created_at`, and `updated_at` via `private.set_updated_at()`.
- Internal SQL helpers go in schema `private`; SQL functions use `set search_path = ''` and fully qualified names.
- Calendar dates are `date` / `"YYYY-MM-DD"` strings. Instants are `timestamptz`. Convert only with `lib/dates`
  using the company time zone (default `Asia/Kolkata`).
- Money is `numeric(14,2)` in SQL and `Decimal` in TS, half-up rounding, displayed with `formatINR`.
- Server actions validate input with Zod and return `{ ok: true, data } | { ok: false, error }`; never throw raw DB errors to users.
- No secrets in the repo. Only `.env.example` is committed. New variables go in `src/lib/env/schema.ts` and `.env.example`.
- Users are deactivated, never deleted. Business records are archived or reversed, not deleted.

## Access (module 01) — reuse, don't reinvent

- SQL helpers (public, `security definer`): `is_platform_admin()`, `my_role(company_id)`, `is_member(company_id)`,
  `is_company_admin(company_id)`, `has_support_access(company_id)`, `can_read_company(company_id)`.
  `my_role` only counts an ACTIVE membership in an ACTIVE company, and admin powers need two-step sign-in (aal2).
- New company table policy pattern: select `using (public.can_read_company(company_id))` (members + read-only support);
  writes `using/with check (public.is_member(company_id) ...)` — never `has_support_access` on a write.
- Privileges: `revoke all ... from anon, authenticated`, then grant `select` and only the columns users may write.
- Audit: attach `private.audit_row('<masked cols>')` as an AFTER trigger on every new table (same transaction).
  `audit()` in `src/lib/audit.ts` is only for events with no row change.
- `notify()` in `src/lib/notify.ts`: in-app + email; the email carries a link only.
- Server actions: `requireCapability(companyId, "<cap>")` first; add capabilities to `src/lib/capabilities.ts`.
  Pages: `requireCompanyPage("<cap>", path)`. Support mode (`company.supportMode`) is read-only: hide write controls.
- Database tests: include `\ir ../helpers/setup.psql` for the two-company fixture and `tests.login(...)`.
  Every new company-scoped table needs a company B row in the fixture, or `01_tenant_isolation` fails on purpose.
- After a migration: `pnpm db:types` to regenerate `src/lib/database.types.ts`.

## People and calendar (module 02) — reuse, don't reinvent

- `working_days(employee_id, from, to)` is THE working-day calculation (work week incl. alternate Saturdays,
  company + state holidays, join/exit). Never reimplement it in TypeScript; call the RPC.
- `approver_for(employee_id)` returns a membership id or null (null = refuse the request with a clear message).
- `my_employee_id(company_id)`, `manages(employee_id)`; `company_directory(company_id)` for names in lists.
- PAN and bank account: `encryptPii()` in `src/lib/crypto/pii.ts` (AES-256-GCM, key `PII_ENCRYPTION_KEY`);
  store `*_last4` for display; never send plaintext to the browser.
- Files: `src/lib/storage.ts`. Buckets are private with NO user storage policies: check access in the database
  first, then upload/sign with the service role. Links are short-lived (`signedUrl`).
- CSV: `src/lib/csv.ts` — `neutralise()` free text on import and every cell on export (formula injection).
- Forms: use `useFormAction` from `components/shared/form.tsx` when the user's input must survive an error.
- Do NOT add a route-level `loading.tsx` under `(app)`: it made refreshed pages after server actions hang.

## Leave (module 03) — reuse, don't reinvent

- Balance = sum of `leave_ledger` (append-only). Never store or edit a balance; write an `adjustment`.
- All leave changes go through SQL functions: `apply_leave`, `decide_leave`, `cancel_leave`, `adjust_leave_balance`,
  `run_leave_accrual`, `run_leave_year_end`. Users have no insert/update grants on requests or the ledger.
- `leave_days(...)` counts days (preview); `leave_balances(...)` gives balance/pending/available; `team_leave(...)` shows
  who is off without type or reason.
- Payroll (module 06) freezes a month by inserting into `payroll_month_locks`; leave functions refuse changes there.
  (Two comments in the 03 leave migration say "module 05"; it has reached staging, so it is not edited.)
- Approvals inbox: `components/shared/approvals-inbox.tsx` is generic — map new request kinds to `ApprovalItem`.
- Supabase's API refuses `DELETE`/`UPDATE` without `WHERE` (pg-safeupdate): use `where true` in SQL functions.
- Year-sensitive e2e tests: set the test company's leave year to start this month so dates stay in one leave year.

## Work (module 04) — reuse, don't reinvent

- `can_manage_project(project)` (admin or owner) and `can_see_project(project)` (plus members and support).
  Module 05 time entries should attach to tasks/projects using these, and refuse closed projects.
- Task field rules live in `private.tasks_guard` (owner/admin vs assignee); status rules (blocked reason,
  `completed_at`) too. Don't duplicate them in TypeScript.
- RLS gotcha: a policy that looks a row up through a function cannot see a row inserted by the same statement,
  so `INSERT ... RETURNING` fails. Judge such rows by their own columns (see `projects_select`), and test
  insert-and-return in pgTAP.
- PL/pgSQL: a trigger shared by several tables must read fields via `to_jsonb(new) ->> 'col'`, not `NEW.col`.

## Time (module 05) — reuse, don't reinvent

- `expected_minutes(employee, from, to)` is THE expected-hours calculation (work week hours on `working_days`, less
  approved leave). Payroll and reports call it; never recompute it in TypeScript.
- Entry rules (own time only, week locks, 7-day rule, closed projects, 24 h/day, payroll lock) live in
  `private.time_entries_guard`. `save_time_cells` is SECURITY INVOKER on purpose: RLS and the guard apply as for
  a direct write, and one call saves all cells or none.
- Absences are confirmed and revoked only through `confirm_absence` / `revoke_absence`; payroll reads
  `absences where revoked_at is null`.
- SQL gotcha: `least()`/`greatest()` ignore nulls (`least(null, 1)` is 1): `coalesce` first.
- UI: when an action's revalidation removes the form that ran it, toast in the action wrapper, not in an effect.

## Attendance (module 05b) — reuse, don't reinvent

- One pipeline: every punch (file, device, manual) goes through `private.process_punches`; never insert
  punches elsewhere. `attendance_days` is derived: call `private.rebuild_attendance(employee, from, to)`,
  never write days directly. Payroll's blocker is `attendance_days where is_exception and reviewed_at is null`.
- The module is hidden unless `attendance_settings.attendance_mode = 'punches'` (nav items with `feature`,
  pages via `requireAttendancePage`). Wall-clock punch times are converted in SQL (`private.punch_instant`)
  with the device's or company's time zone; the TypeScript parser (`features/attendance/parse.ts`) never converts.
- Device API: `/api/attendance/v1/*` is public (see `PUBLIC_PATHS` and the middleware matcher) and calls
  `ingest_device_punches` with the service role; the device's company is the only company it can write to.
- A Postgres FOR loop cannot run over a data-modifying WITH: collect the results into a variable first.

## Payroll (module 06) — reuse, don't reinvent

- The calculation is pure: `src/features/payroll/calc.ts` (`calculate`) and `build.ts` (inputs → CalcInput). The
  agreed worked cases are `cases.ts`; change a number there only together with the accountant's review doc.
- The database gathers inputs (`payroll_inputs` / `payroll_compute_inputs`, deterministic, hashed), checks
  `payroll_blockers`, stores results (`save_payroll_compute`) and owns the states. Approval re-checks the hash,
  unverified rules, negative nets and second approver, then writes `payroll_month_locks`.
- Only admins read salaries (structures, items, lines, adjustments); employees read their own items and lines once
  the run is paid (`private.run_released`). Exports and bank files are admin-only, audited and neutralised.
- `private.working_days_of(employee, from, to, clip)` is the one working-day routine (`working_days` calls it
  with clip on); payroll's month basis uses clip off.

## Reports and hardening (module 07) — reuse, don't reinvent

- **RLS that scales:** on tables that grow with time, write policies as `employee_id in (select private.x())` using
  the set helpers in `20261129090000_rls_performance.sql` (`time_visible_employee_ids`, `leave_visible_employee_ids`,
  `my_employee_ids`, `my_admin_company_ids`, ...). A function called with a row value runs once per row: with a year
  of data that turned 10 ms screens into minutes. Re-run `supabase/tests/perf/load.psql` after policy changes.
- Reports are SECURITY DEFINER functions (`report_*`) that filter with the same sets as the screens; `features/reports`
  shapes rows for the page and the CSV (exports audited).
- Every exported server action must check the caller (`src/features/actions-guard.test.ts`); never export a helper
  from a `"use server"` file. Rate limits: `src/lib/rate-limit.ts` (count failures, check with `limited`).
- Uploads go through `uploadFile`, which checks the file's first bytes against its type. Log error codes, never
  error objects. Security headers live in `next.config.ts`.

## Onboarding (module 08) — reuse, don't reinvent

- Membership status `pre_joining`: set by a trigger when an invited person is activated before their join date;
  `my_role()` ignores it. Pre-joiners only get `PRE_JOINING_ALLOWED` capabilities (`/welcome`); pages redirect there.
  Onboarding RLS uses `private.my_onboarding_employee_ids()` (active or pre-joining).
- Joiner data goes through `save_onboarding_form` → `profile_submissions` → `review_onboarding_task('verify')`, which
  calls `private.apply_submission`. Never write `employee_private`/`nominees` for a joiner directly.
- Uploads: `onboarding_upload_allowed` first, then `uploadFile`, then `attach_onboarding_document`.
- Aadhaar: only `aadhaar_last4` and a masked copy. `private.no_aadhaar()` checks free text; `hasAadhaarLike` mirrors it.
- Letters: facts (`features/onboarding/facts.ts`) → `letterFields` (missing list) → `renderLetter` → `renderLetterPdf`
  → `issue_letter`. Unknown `{{placeholders}}` are refused when a template is saved.
- Exit (module 11) should read `employees.notice_days`, `employment_type` and `contract_end`; assets (09) can add
  template items with owner `it`.
- Daily jobs that send email run from `/api/jobs/daily` (Vercel Cron, `CRON_SECRET`); database-only jobs use pg_cron.
- Zod 4 runs `.refine` even after a `.regex` failed: a refine must not throw on bad input.

## Assets (module 09) — reuse, don't reinvent

- Status changes only through `assign_asset`, `return_asset`, `record_asset_event`; one open assignment per asset
  (`asset_assignments_one_open`). Wipe-on-return devices go to `in_repair` until a `wiped` event.
- Cost, vendor and invoice are in `asset_financials` (admins only). The join shows as a list in the generated types.
- Recoveries: `propose_asset_recovery` → `respond_asset_recovery` → `decide_asset_recovery`. Exit (11) reads open
  `asset_assignments` and `asset_recoveries where decision = 'recover' and settle_in = 'final_settlement'`.
- Payroll approval refuses deductions above half of wages; anything that adds deductions relies on that check.

## Travel and expense (module 10) — reuse, don't reinvent

- Claims and lines change only through SQL functions (`save_expense_claim`, `save_expense_line`, `submit_expense_claim`,
  `decide_expense_claim`, `finance_check_claim`, `reimburse_expense_claim`, ...). Limits, mileage (km × rate), per diem,
  the claim window and duplicate receipts/invoices (`expense_lines_receipt_once`, `_invoice_once`) are checked there.
- `expense_limit_for(category, grade, tier)`: most specific wins. `private.city_tier_of(company, city)`: unknown = 3.
- Payroll side `reimbursement`: not wages, not gross, to the paisa, added to net (`calc.ts`). Anything else the company
  pays back (not salary) should use it.
- Exit (11) reads `advances where status = 'open'` and claims not yet `reimbursed`/`rejected`/`cancelled`.

## Exit (module 11) — reuse, don't reinvent

- Separations change only through SQL functions: `submit_resignation`, `record_separation`, `accept_separation`,
  `change_last_day`, `withdraw_separation`, `cancel_separation`, `update_exit_task`, `complete_clearance`,
  `close_separation`. One open separation per employee (`separations_one_open`).
- Settlement: the database gathers inputs (`fnf_inputs`, hashed by `fnf_compute_inputs`); `features/exit/build.ts`
  runs the final month through payroll's `buildItem`/`calculate` (TDS from the statement) and `fnf.ts` does the rest;
  `save_fnf_compute` stores it against the hash. Worked cases: `features/exit/cases.ts`.
- Payroll inputs come from `private.payroll_inputs_core` (shared with the settlement): it leaves out people whose
  approved settlement includes that month's salary. An approved settlement freezes that person's days up to
  `employee_payroll_locks.locked_through` (trigger `private.employee_lock_guard`).
- `employees.exit_date`, report moves and deactivation happen in `private.run_exit_jobs()` (pg_cron, daily), the
  day after the last day. Never deactivate a leaver elsewhere.
- Erasure (`erase_optional_data`) overwrites and archives; payroll and statutory records stay (retention holds).

## Commands

`pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm test:db` · `pnpm test:e2e` · `pnpm db:reset` · `pnpm db:new <name>` · `pnpm db:types` · `pnpm attendance:simulate`

Before pushing: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db`.
