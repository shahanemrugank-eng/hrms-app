# Module 08: Onboarding — plan (approved)

Status: approved with the defaults and built on 30 Dec 2026. What was built differently from this plan is listed
under "Status" in `08-onboarding.md` (e.g. combined form + file tasks, case statuses open/completed/cancelled).

## A. Default joining template (for approval)

Seeded per company as "Standard joining (India)". Admins can copy and edit it. **Day** is measured from the join date:
D-7 means 7 days before joining.

| # | Item | Kind | Owner | Required | Due | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Personal details (DOB, addresses, blood group, personal email) | form | joiner | yes | D-3 | Admin reviews before saving |
| 2 | Emergency contact (at least 1) | form | joiner | yes | D-3 | |
| 3 | PAN card | document + form | joiner | yes | D-3 | Number encrypted, last 4 shown |
| 4 | Aadhaar, masked copy | document | joiner | yes | D-3 | Admin must confirm "first 8 digits masked"; only last 4 kept |
| 5 | Passport-size photo | document | joiner | yes | D-3 | Also becomes the profile photo |
| 6 | Bank details + cancelled cheque or passbook page | document + form | joiner | yes | D-3 | Account encrypted, IFSC checked |
| 7 | Education certificates (highest qualification) | document | joiner | yes | D+7 | |
| 8 | Previous employment: relieving letter and last 3 payslips | document | joiner | no | D+7 | Waive for freshers |
| 9 | Previous employment history | form | joiner | no | D+7 | Feeds Form 11 |
| 10 | PF declaration (Form 11): previous UAN/PF number, international worker | form + signed upload | joiner | yes | D+3 | If PF applies |
| 11 | PF / EPS nomination (Form 2) | form + signed upload | joiner | yes | D+30 | Shares total 100% |
| 12 | Gratuity nomination (Form F) | form + signed upload | joiner | yes | D+30 | Shares total 100% |
| 13 | ESIC family declaration | form + signed upload | joiner | conditional | D+10 | Only if ESI applies (ESIC registration is due within 10 days) |
| 14 | Background verification consent | acknowledgement | joiner | yes | D-5 | Text set by the company |
| 15 | Background verification report | document | admin | no | D+30 | Vendor report, admins only |
| 16 | Appointment letter issued | letter | admin | yes | D0 | Section B |
| 17 | Appointment letter acknowledged | acknowledgement | joiner | yes | D+3 | |
| 18 | Data privacy notice | acknowledgement | joiner | yes | D-3 | Versioned |
| 19 | Code of conduct | acknowledgement | joiner | yes | D+3 | Versioned |
| 20 | POSH policy | acknowledgement | joiner | yes | D+3 | Versioned |
| 21 | Salary structure set up | task | admin | yes | D0 | Links to payroll |
| 22 | UAN generated or linked, ESIC number entered | task | admin | yes | D+10 | |
| 23 | Laptop and accessories issued | task | it | no | D0 | Becomes an automatic asset task in module 09 |
| 24 | Email and system accounts | task | it | no | D0 | |
| 25 | Manager welcome / first-week plan | task | manager | no | D0 | |
| 26 | Probation review | task | manager | yes if on probation | probation end − 14 days | Leads to the confirmation letter |

## B. Appointment letter fields (for approval)

The letter is generated as a PDF using `pdf-lib`, which payslips already use. Each company edits the text as a
template with placeholders. The fields below are filled from the employee record. A letter cannot be issued
while any field marked "must" is empty.

| Field | Source | Must |
| --- | --- | --- |
| Company name, address, registration (CIN/LLPIN), letter date, reference number | company settings + issue date | yes |
| Employee name, code, address | profile, employee_private | yes |
| Designation, department, grade | employees | yes (department optional) |
| Skill category (unskilled, semi-skilled, skilled, highly skilled) | employees.skill_category (new) | yes |
| Employment type and, for fixed term, contract end | employees (new columns) | yes |
| Date of joining, place of work (state) | employees | yes |
| Wages: monthly gross and the structure lines (basic, DA, HRA, …), CTC optional | salary structure in force | yes |
| Probation period and end date | employees.probation_end (new) | if on probation |
| Notice period (days) | employees.notice_days (new) | yes |
| Working hours, weekly offs | work week | yes |
| Leave entitlement (types and days a year) | leave types | yes |
| PF, ESI, gratuity coverage (applicable / not) | salary structure flags | yes |
| Signatory name and designation | company settings | yes |

The OSH Code requires an appointment letter, and the format is set by central and state rules. Have counsel compare
this field list with the prescribed form before go-live. The fields are data, so adding one later is a template
change.

## C. Corrections to the spec found while planning

1. **Pre-joining access needs a membership state.** Today `my_role()` counts every *active* membership. A joiner
   who accepts early would therefore see the directory, leave, time and announcements before day one.
   - **Proposal:** add a membership status `pre_joining`. `my_role()` keeps returning null for it, so every
     existing policy refuses with no change.
   - Onboarding tables get a separate helper `private.my_onboarding_employee_id(company)`, which reads active or
     pre_joining memberships.
   - `accept_invitation` gives `pre_joining` when the join date is in the future (company time zone).
   - A daily job (pg_cron, 00:30 IST) moves pre_joining to active on the join date.
   - Enforcement is in the database, not the menu.
2. **Invitations expire after 7 days** (module 01 rule). For a joiner added weeks ahead, the invitation goes out
   automatically 7 days before the join date (setting) rather than when they are added. An admin can still send
   it at once.
3. **The joiner edits nothing directly** (module 02 rule kept). Joiner forms create `profile_submissions`. An
   approved submission is written by a SECURITY DEFINER function that checks the caller is admin. PAN and bank
   are encrypted in the server action before submission, as `savePrivateDetails` does today.
4. **Statutory forms:** the app collects the data and the signed upload. It does not produce EPFO/ESIC's own
   forms (spec decision 3).
5. **"Tasks owned by IT"** has no role behind it. In phase 1, owner `it` or `admin` means any company admin,
   unless a specific person is assigned to the task. A role for IT can come later.

## D. Build plan

**Migration `2026123010xxxx_onboarding.sql`** (new; no earlier migration edited):
- enum value `pre_joining`; replaced `accept_invitation`, `my_companies` (lists pre_joining with a flag)
- `private.my_onboarding_employee_id`
- employees and employee_private columns, plus checks:
  - no 12-digit run anywhere in free text for Aadhaar (`!~ '\d{12}'`)
  - `aadhaar_last4 ~ '^\d{4}$'`
- new tables, each with `company_id`, RLS, grants, the audit trigger, `no_delete` where records must stay, and
  `updated_at`:
  - `emergency_contacts`, `nominees`, `employment_history`
  - `onboarding_templates` / `_items`, `onboarding_cases` / `_tasks`, `profile_submissions`
  - `letter_templates`, `issued_letters`, `policy_acknowledgements`
- `documents.type` check widened with the new types
- SQL functions:
  - `start_onboarding(employee, template)`: copies items, computes due dates
  - `submit_onboarding_task`, `verify_onboarding_task` (verify, reject or waive with a reason)
  - `decide_profile_submission`, `acknowledge(kind, id)`
  - `complete_onboarding`: refuses while a required task is open
- nominee share check as a deferred constraint trigger (100% per scheme, guardian for minors)
- cron jobs: activate joiners on their join date; send invitations 7 days ahead; due and overdue reminders through
  the notifications table
- seed of section A per company, run for existing companies and on company creation; fixture rows for company B

**TypeScript:**
- `features/onboarding/` with `schemas.ts`, `actions.ts`, `queries.ts`, `letters.ts` (PDF), `template-seed.ts`
- capabilities:
  - `onboarding.self` for all roles, including pre-joining
  - `onboarding.manage` for admins
- `requireCompanyPage` learns the pre-joining state: such a user is sent to `/welcome` from every other page
- nav: "Onboarding" for admins, "Welcome" for pre-joiners
- Pages:
  - `/welcome` for the joiner: checklist, forms, uploads, letters
  - `/onboarding`: board showing joining this week, overdue, by status
  - `/onboarding/[caseId]`: verify, reject, waive
  - `/settings/onboarding`: templates, letter templates, policies
  - report: "Active employees without an appointment letter"
- uploads through `uploadFile` (type checked by first bytes). Links are short-lived.

**Tests** (the spec's list plus these):
- pgTAP `08_onboarding`:
  - a pre-joiner sees no other table
  - submissions, nominees and the Aadhaar check
  - completing a case, waiving a task, template copy independence
  - cron activation is idempotent
  - insert-and-return under RLS
- Vitest: letter field resolution with missing "must" fields refused; template due-date maths; schemas
- Playwright `onboarding.spec`: an admin adds a joiner with a future date, then:
  - the joiner accepts and sees only Welcome
  - the joiner submits PAN, masked Aadhaar, bank and nominees
  - the admin verifies, issues the letter and the joiner acknowledges
  - on the join date (simulated) the full app appears
- `actions-guard` and `01_tenant_isolation` must still pass. Re-run `tests/perf/load.psql`.

**Order of work:** DB tests first (pre-joining gate, submissions), then the migration, the actions, the joiner
pages, the admin board, letters and e2e. Apply to HRMS Mumbai after the checks pass. Roughly one working session.

## E. Questions (defaults are used unless you say otherwise)

1. Invitation 7 days before joining: yes (default) or as soon as the employee is added?
2. Probation confirmation letter in this module: yes (default).
3. Offer letters in the app: no (default). Most companies send them before the person is in the system.
4. Company registration details on the letter (CIN/LLPIN, registered address): a new set of company setting fields.
   Yes (default).
