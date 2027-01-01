# HRMS for admins

Everything in the [manager guide](manager.md), for the whole company, plus the following. Admins must use two-step
sign-in.

**Home → Company** shows headcount, joiners and leavers this month, the current payroll and its blockers, and
requests nobody has decided for more than three days.

## People

- Add people one by one or import a CSV (People → Import). Each person gets an invitation email.
- Private details (PAN, bank, documents) are encrypted and visible to admins only.
- People leave by deactivation (Settings → Users), never deletion; you choose who takes over their reports.
- **Export personal data** on a person's page answers a privacy request (see `docs/operations/privacy.md`).

## Calendar and leave

- Settings: work weeks (including alternate Saturdays), holidays (company and state), leave types and balances.
  Credits and year-end carry-forward run nightly.

## Time and attendance

- Record or revoke absences (Time → Team). Absences reduce pay as loss of pay.
- Attendance (Settings → Attendance settings → punches): register devices, map device pins to people, import device
  files, and review exceptions before payroll.

## Payroll

1. Set each person's salary (Payroll → Salaries); bank details must be on their profile.
2. Payroll → Start payroll for the month; clear the blockers it lists.
3. Compute, check each payslip and the change against last month, mark reviewed.
4. Approve. Approval needs the statutory rules verified by an accountant (Payroll settings), a second admin if
   required, and no negative pay. Approving locks the month for leave, time and attendance.
5. Download the bank file and pay through your bank; mark paid (employees then see payslips); lock.
6. Corrections after approval go in as adjustments in a later month.

## Assets

- **Assets** is the register. Add equipment one by one or import your existing list (**Import CSV**, download the
  template first). Purchase cost, vendor and invoice number are visible to admins only.
- Open an asset to hand it over. The employee is notified and asked to confirm receipt; until they do, no
  recovery is possible for it. On return, record the condition and, for laptops, desktops and phones, whether
  the data was wiped: an unwiped device stays out of stock until you record the wipe.
- For damage or loss caused by the employee, propose a recovery on the asset page with the amount and how it
  was worked out (never more than the loss). They have 7 days to respond (change it in **Settings → Asset
  settings**). Then, in **Assets → Recoveries**, recover it through a payroll month, leave it for the final
  settlement, or waive it. Payroll approval refuses a month where deductions exceed half of someone's wages.

## Travel and expenses

- **Settings → Expense policy** holds the claim window, the receipt threshold, mileage rates, company GSTINs and
  limits by category, grade and city tier (the most specific limit applies). Ask your accountant to confirm each
  category's "taxable" and "GST credit" flags, then press **Save as confirmed**.
- **Expense claims** lists open claims. With the finance check on, an admin other than the approver checks each
  approved claim. **Reimburse** adds it to a payroll month as a reimbursement (in net pay, not salary) or records a
  bank transfer. A trip's advance is set off first; if the advance was larger, the difference is recovered.
- Pay requested advances there too. Download the claims register and the GST register for your accountant.

## Exits

**Exits** lists every open exit. Record terminations, retirement, end of contract, death or absconding there;
resignations arrive in Approvals (you can accept any but your own). On an exit:

1. Work through the clearance checklist. Assets, expenses and leave tasks close themselves; press "Check
   automatic tasks" after something changes.
2. Hold the exit interview (only admins see it).
3. Settlement: enter TDS if any, **Calculate**, check the lines, **Mark as reviewed**, then **Approve** (a second
   admin when there are two). Approval freezes the person's final month, debits encashed leave and settles their
   claims, advances and asset recoveries. Pay wages within two working days of the last day ("Wages paid"), the
   rest after clearance ("Settlement paid").
4. Issue the relieving and experience letters, then **Close** with the EPF exit reason.

The day after the last day the person's access is removed and their reports move to the replacement you chose.
**Exit settings** holds the notice default, the encashment and gratuity options, encashable leave types and the
checklist. **Retention and erasure** (from Exits) lets you erase optional personal data once its time has passed;
payroll and statutory records are kept. Export leavers for the EPFO portal from Exits.

## Reports and audit

- Reports covers time, estimates, attendance, leave balances and the payroll register. Every CSV download is
  recorded in the audit log (Settings → Audit log).
