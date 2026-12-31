# Module 08: Joining and onboarding

**Goal:** take a new joiner from accepted offer to fully set-up employee with every required document,
declaration and letter in place, and show at a glance what is still missing.
**Depends on:** 01, 02. Module 09 (assets) adds "issue laptop" style tasks once it exists.
**Status:** built 30 Dec 2026 with the proposed defaults (see "Status" below). Indian rules behind it:
`research-08-11-india.md`.

## Why (Indian context)
- **Appointment letter is now a legal duty.** OSH Code 2020, s.6(1)(f), in force from 21 Nov 2025: every
  employee gets an appointment letter on joining; staff already employed then had three months to get one.
  The prescribed format comes from the central/state OSH rules (confirm the fields before go-live).
- **Statutory forms at joining:** EPF Form 11 (declaration: previous UAN/member id, KYC), Form 2 (PF/EPS
  nomination), Form F (gratuity nomination, collected at joining even though gratuity vests later),
  ESIC family declaration where ESI applies (wages up to ₹21,000), and PT where the state levies it.
- **Aadhaar:** keep only a **masked** copy (first 8 digits hidden, last 4 visible). Never store the full number
  in the database. Storing Aadhaar numbers digitally can pull in UIDAI's Aadhaar Data Vault rules, so we store
  only `aadhaar_last4`.
- **DPDP Act 2023 / Rules 2025:** consent, notice and erasure duties apply in full from 13 May 2027.
  Employment is a lawful ground for processing, but background checks and optional data should still be
  covered by a clear notice and a recorded acknowledgement. Design for it now.

## Tables
| Table | Columns |
| --- | --- |
| employees (add) | employment_type (permanent, probation, fixed_term, intern, consultant), probation_end, contract_end, notice_days, grade, skill_category |
| employee_private (add) | aadhaar_last4, personal_email, phone_alt, blood_group, address_current, address_permanent, previous_uan, previous_pf_member_id, international_worker |
| emergency_contacts | employee_id, name, relationship, phone |
| nominees | employee_id, scheme (pf, eps, gratuity, esi, insurance), name, relationship, date_of_birth, share_percent, guardian_name (minor) |
| employment_history | employee_id, employer, designation, from_date, to_date, last_ctc (optional), reason_for_leaving |
| onboarding_templates | name, active |
| onboarding_template_items | template_id, title, kind (document, form, task, acknowledgement, letter), document_type, owner (joiner, admin, manager, it), required, due_offset_days (from join date; negative = before joining), sort |
| onboarding_cases | employee_id (unique while open), template_id, status (pre_joining, in_progress, completed, cancelled), started_by, completed_at |
| onboarding_tasks | case_id, copied item fields, status (pending, submitted, verified, rejected, waived), document_id, reject_reason, verified_by, verified_at, waive_reason |
| profile_submissions | employee_id, section (personal, bank, nominees, history, emergency), payload jsonb (PII encrypted as today), status (submitted, approved, rejected), decided_by, note |
| letter_templates | kind (offer, appointment, confirmation, relieving, experience), title, body (placeholders), active |
| issued_letters | employee_id, kind, template_id, document_id (the PDF), issued_by, issued_at, acknowledged_at |
| policy_acknowledgements | employee_id, policy (e.g. data_privacy_notice, code_of_conduct, posh_policy), version, acknowledged_at |

`documents.type` gains: pan_card, aadhaar_masked, photo, bank_proof, previous_relieving_letter,
previous_payslips, previous_form16, pf_form_11, pf_form_2, gratuity_form_f, esic_declaration, bgv_report,
signed_appointment_letter.

## Rules
- A case starts from a template when an employee is added (or by hand). Tasks are copies, so editing a
  template never changes running cases.
- **Pre-joining access:** the joiner is invited before the join date and sees only their onboarding
  checklist and their own profile forms. Leave, time, directory and payroll stay hidden until the join date.
- **Joiner data goes through review.** What the joiner submits lands in `profile_submissions`; an admin approves
  it into `employee_private` / `nominees` (existing rule kept: employees cannot edit their own record directly).
  PAN and bank stay encrypted end to end, last 4 shown.
- **Aadhaar:** the upload is labelled "masked Aadhaar"; the admin must tick "first 8 digits are masked" to
  verify it, otherwise reject. The app never accepts a 12-digit Aadhaar number in any field.
- Nominee shares per scheme add up to 100%. A minor nominee needs a guardian.
- A required task can be waived by an admin only with a reason (audited). The case completes when every
  required task is verified or waived.
- **Appointment letter:** generated as a PDF from the template with name, designation, grade, skill category,
  wages, join date, employment type, probation/contract end and notice period; stored as a document;
  the joiner acknowledges it in the app (time-stamped). A report lists active employees with no
  appointment letter.
- Offer letters are optional (many companies send them outside the app); appointment letters are not.
- **Background verification** is a task, usually done by an outside vendor: the app records consent,
  status and the report (admins only). It never stores criminal-record details in fields, only the report file.
- Documents and private details: the joiner and admins only, as module 02 (managers and support never).
- Rejected candidates (case cancelled before joining): their uploads are archived and flagged for erasure
  after the retention period (module 11 defines the erasure job).
- Reminders: the joiner and task owners get `notify()` for tasks due in 2 days and overdue tasks.

## Screens
Joiner: welcome page, checklist, forms (personal, bank, nominees, emergency, previous employment), uploads,
letters to acknowledge.
Admin: onboarding board (joining this week, overdue, by status), case detail (verify/reject/waive),
templates, letter templates, "employees without appointment letter" report.

## Decisions to confirm (proposed defaults)
1. One default template seeded with the Indian joining kit (PAN, masked Aadhaar, photo, bank proof, education,
   previous relieving letter and payslips, Form 11, Form 2, Form F, ESIC declaration if covered, appointment
   letter, data-privacy notice, code of conduct, POSH policy).
2. Joiners get access from the moment they're invited (default 7 days before joining).
3. Statutory forms: the joiner fills the data in the app and uploads the signed PDF; we do **not** generate the
   official EPFO/ESIC forms in phase 1 (formats change; EPFO is moving to online declarations).
4. Background verification stays outside the app (vendor); we track status and the report only.
5. Probation confirmation (letter + status change) is part of this module.

## Tests that must pass
- [x] A joiner before the join date can see their checklist and nothing else (pgTAP `08_onboarding`; e2e
      `onboarding.spec.ts` written, not yet run against a full Supabase stack).
- [x] A joiner cannot write `employee_private` directly; an approved submission writes it; a rejected one does not.
- [x] Manager, other members and support cannot read another person's submissions, nominees or documents.
- [x] A 12-digit Aadhaar number is refused in every text field (database check), only `aadhaar_last4` stored.
- [x] Nominee shares not totalling 100% per scheme are refused; minor without guardian refused.
- [x] Case cannot complete with an open required task; waive needs a reason and is audited.
- [x] Editing a template does not change tasks in an open case.
- [x] Appointment letter fields: required ones are checked before issuing and filled from the record
      (`letters.test.ts`); the "without appointment letter" list is on the board. The PDF itself is not
      text-checked by a test.
- [x] Company B cannot see company A's cases, templates or letters (fixture row + `01_tenant_isolation`).

## Status (30 Dec 2026)
Built with the defaults: invitation 7 days before joining (0–7, per company), probation confirmation letter
included, no offer letters, company registration details (legal name, registered address, CIN/LLPIN,
signatory) kept in `onboarding_settings`. Differences from the text above:
- Case statuses are `open / completed / cancelled`; "pre-joining" is the membership status `pre_joining`
  (set automatically when someone accepts before their join date, cleared on the join date by the daily job).
- Several items combine a form and a file (e.g. PAN: number + copy); such a task is "submitted" once both
  are in. Background-check consent is a policy (`bgv_consent`) the joiner acknowledges.
- Policies live in `company_policies` (versioned, draft until published); `policy_acknowledgements` points
  at a version. Four sample policies are seeded as drafts: replace the text before publishing.
- Invitations for people joining later than the window are sent by the daily job `/api/jobs/daily`
  (Vercel Cron). It only sends a FIRST invitation: an expired or revoked invitation is never re-sent
  automatically.
- Letter wording is a starting template; have it checked against the state's OSH and Shops and
  Establishments rules before use.

## Prompt
> Read CLAUDE.md, docs/modules/08-onboarding.md and docs/modules/research-08-11-india.md. Plan this module only.
> First show me the default template and the appointment letter fields for approval. Wait for approval.
