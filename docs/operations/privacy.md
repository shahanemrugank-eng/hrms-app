# Privacy: notice, requests, retention, breaches

**Have a lawyer review this before the pilot.** India's Digital Personal Data Protection Act duties apply from
13 May 2027 (per the module 07 spec). This page is a working draft of the process, not legal advice.

## What the app holds about a person

Name, email, phone, employee code, department, designation, manager, joining and exit dates, work state; date of
birth, PAN and bank account (encrypted; last four shown), IFSC, UAN, ESI number; documents and photo; leave, time,
attendance punches and days, absences; salary structures, payslips; notifications; an audit log of changes.
No biometric templates or photos from attendance devices are stored (module 05b discards them).

## Privacy notice (draft for the company to adapt)

> We use your personal data to run employment: pay you, keep attendance and leave records, assign and track work,
> and meet legal duties (provident fund, ESI, professional tax, income tax). Only HR administrators see salary,
> PAN and bank details; your manager sees your leave, time and attendance; colleagues see your name, role and
> department. Data is stored in India-region servers [confirm the production region]. You can ask for a copy of your
> data, ask us to correct it, and ask us to erase it when we no longer need to keep it by law. Contact: [name, email].

## Requests

| Request       | How                                                                                                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access / copy | Admin: People → the person → **Export personal data** (JSON, everything the app holds, PAN and bank decrypted). The export is recorded in the audit log. Send it over a secure channel.                                                                                                                             |
| Correction    | Admin edits the profile or private details; the person can edit their own phone and photo. All changes are audited.                                                                                                                                                                                                 |
| Erasure       | People are deactivated, never deleted (payroll and tax records must be kept). After the retention period below, an admin asks the platform operator to anonymise the person: replace name, email and phone, clear private details and documents, keep amounts and dates. This is a manual, audited operation today. |

## Retention (proposal; confirm with the lawyer and accountant)

| Data                                     | Keep for                                    |
| ---------------------------------------- | ------------------------------------------- |
| Payroll, payslips, PF/ESI/PT records     | 8 years after the end of the financial year |
| Leave, time, attendance                  | 3 years after the year they relate to       |
| Documents (ID, address proof, contracts) | Until exit + 3 years                        |
| Audit log                                | 8 years                                     |
| Notifications                            | 1 year                                      |
| Rate-limit counters                      | 1 day (purged nightly)                      |

## Breach checklist

1. Contain: rotate the Supabase service role key and `PII_ENCRYPTION_KEY` if exposed; revoke support grants; disable
   affected accounts or devices.
2. Assess: what data, whose, since when (audit log, Supabase logs, device logs).
3. Notify as the law requires (the Data Protection Board and affected people, within the required time) — the
   lawyer confirms wording and deadlines.
4. Record what happened, what was done and what changes, here.
