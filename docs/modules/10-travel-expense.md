# Module 10: Travel and expense

**Goal:** employees request trips, claim business expenses with receipts, get them approved against the
company's policy and reimbursed, with records the accountant can use for tax and GST.
**Depends on:** 02, 04 (projects, optional), 06 (reimbursement through payroll).
**Status:** built (1 Jan 2027), with the proposed defaults; see Status below. Indian rules behind it: `research-08-11-india.md`.

## Why (Indian context)
- **Tax:** reimbursement of actual official travel, daily allowance on tour and local conveyance for duty is
  not taxable salary when supported by bills (allowed under both regimes); reimbursement of personal expenses
  is a taxable perquisite. The Income-tax Act 2025 and Rules 2026 apply from 1 April 2026 and renumber these
  sections, so the app stores a per-category "taxable" flag that the accountant confirms; it does not decide tax.
- **GST input credit:** the company can claim GST on business expenses only if the tax invoice is in the
  **company's name and GSTIN** (often a state-specific GSTIN for hotels), and the expense is not blocked
  (e.g. food and beverages under s.17(5) CGST Act). The claim must therefore capture the vendor GSTIN,
  invoice number, GST amount and whether the bill carries the company GSTIN.
- **Policy is the company's own:** no law sets private-sector per diem or mileage. Common practice: limits by
  grade and city tier, mileage around ₹4–5/km two-wheeler and ₹8–12/km car, hotel caps by grade.

## Tables
| Table | Columns |
| --- | --- |
| expense_settings | claim_window_days, receipt_required_above, require_finance_check, mileage_rates jsonb (two_wheeler, car_petrol, car_diesel, ev), company_gstins jsonb (state → GSTIN) |
| city_tiers | city, state, tier (1, 2, 3) |
| expense_categories | name, code (air, rail, bus, cab, own_vehicle, hotel, meals, per_diem, local_conveyance, phone_internet, client_meeting, visa_fees, other), requires_receipt, per_diem (bool), taxable (bool, accountant confirms), itc_eligible (bool, accountant confirms), active |
| expense_limits | category_id, grade (null = all), city_tier (null = all), amount, per (day, night, claim, km, month) |
| travel_requests | employee_id, purpose, from_city, to_city, depart_on, return_on, mode, estimated_cost, advance_requested, project_id, status (draft, submitted, approved, rejected, cancelled, completed), approver_id, decided_at, decision_note |
| advances | employee_id, travel_request_id, amount, issued_on, issued_by, settled_amount, status (open, settled, recovered) |
| expense_claims | employee_id, travel_request_id, title, status (draft, submitted, approved, finance_checked, rejected, reimbursed, cancelled), total, approved_total, approver_id, finance_by, decision_note, reimbursed_via (payroll, bank), payroll_adjustment_id, reimbursed_on |
| expense_lines | claim_id, spent_on, category_id, description, city, city_tier, amount, km, vehicle, receipt_document_id, vendor_name, vendor_gstin, invoice_no, gst_amount, company_gstin_on_bill (bool), over_limit (computed), justification, approved_amount, project_id |

`employees.grade` comes from module 08.

## Rules
- Money is `numeric(14,2)` and `Decimal`; INR only in phase 1.
- **Limits are checked in SQL** when a line is saved: the limit for the employee's grade and the city tier
  (most specific wins). An over-limit line needs a justification; the approver may approve less than claimed.
- Mileage lines: amount = km × company rate for the vehicle type (no free amount).
- Per diem lines are fixed per day by tier and grade and need no receipt.
- Receipt required for receipt categories and for any line above `receipt_required_above`. Receipts go
  through `uploadFile` (type checked by first bytes; PDF, JPG, PNG). A receipt file (by hash) or the same
  vendor GSTIN + invoice number cannot be claimed twice in the company.
- Lines older than `claim_window_days` (default 60) are refused unless an admin reopens with a reason.
- Approval: `approver_for(employee)`; then, if `require_finance_check`, an admin "finance check". No one
  approves their own claim. Uses the generic approvals inbox.
- **Advances** are settled against claims of the same trip: reimbursable = approved total − open advance.
  An unsettled advance is reported at exit (module 11).
- **Reimbursement:** either (a) a payroll adjustment of side `earning`, `counts_as_wage = false`, kind
  `reimbursement`, shown separately on the payslip, respecting the payroll month lock; or (b) marked paid by
  bank transfer outside the app with a reference. The app never moves money.
- **Visibility:** employees see their own claims; approvers see claims they must decide; admins see all.
  Receipts follow the documents rule (owner and admins; the approver while deciding).
- Exports (admin, audited, neutralised): claims register for accounting, GST register (lines with company
  GSTIN on bill), project cost report.

## Screens
Employee: new trip request, my trips, new claim (add lines, upload receipts, see limit per line), my claims,
my advances.
Approver: inbox with policy warnings, line-by-line approve/reduce/reject.
Admin: settings, categories, limits by grade and tier, city tiers, advances, reimbursement batch to payroll,
registers and exports.

## Decisions to confirm (proposed defaults)
1. Trip pre-approval optional: needed only when an advance is requested or the trip is outstation (setting).
2. Tier 1 = the 8 HRA metros (Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad),
   tier 2 = other state capitals and listed cities, tier 3 = rest. Editable.
3. Default mileage rates: two-wheeler ₹5/km, car ₹12/km (company can change).
4. Claim window 60 days; receipt required above ₹500 for non-receipt categories.
5. Reimbursement through payroll by default.
6. Foreign travel and currency conversion: phase 2.
7. Card feeds, OCR of receipts and GST portal (GSTR-2B) matching: phase 2.

## Tests that must pass
- [x] Limit lookup picks the most specific limit; worked examples across grade × tier × category (to the rupee).
- [x] Over-limit line without justification is refused; approved amount ≤ claimed.
- [x] Mileage amount always equals km × rate; per diem equals the table value.
- [x] Same receipt hash or same vendor GSTIN + invoice number cannot be claimed twice (incl. concurrent).
- [x] Self-approval refused; finance check by the approver of the same claim refused when separation is on.
- [x] Advance settlement: net reimbursable correct for over- and under-spent advances.
- [x] Reimbursement adjustment is non-wage, appears on the payslip, and is refused in a locked month.
- [x] Members cannot read others' claims or receipts; approvers see only what they decide.
- [x] Company B cannot see company A's claims (fixture row + `01_tenant_isolation`).

## Status (1 Jan 2027)
Built with the proposed defaults (trip approval optional, the 8 metros as tier 1, ₹5 / ₹12 per km, 60-day
window, receipts above ₹500, reimbursement through payroll; foreign travel, card feeds, OCR and GSTR-2B
matching left for phase 2). Tests: `supabase/tests/database/10_travel_expense.test.sql` (63) and the
reimbursement case in `features/payroll/calc.test.ts`. Differences from the text above:
- **Reimbursement is its own payroll side**, `reimbursement` (on `payroll_adjustments.side` and
  `payroll_line_side`), rather than an `earning` with a kind. The calculation keeps it out of gross, wages, PF,
  ESI and PT, keeps it to the paisa, and adds it to net pay; the payslip and the run screen show it as its own
  section. It can never count as wages (a check constraint).
- An advance larger than the approved claim is recovered as a payroll deduction, "Travel advance recovery"
  (subject to the 50% check on approval), or marked recovered when paid back by bank.
- Receipts live on the line (`receipt_path`, `receipt_hash`, `receipt_type`) in a private `expense-receipts`
  bucket, not in `documents` (which belongs to an employee's file). Access is checked by reading the line as
  the user, then a 60-second link is signed.
- Mileage has no `km` limit period: the amount is always km × rate. Limits are per day, night, claim or month;
  a monthly limit counts what was already claimed that month.
- `expense_settings.trip_approval_required` (off by default): when on, travel categories need an approved trip.
  Advances need an approved trip either way. Travel requests start `submitted` (there is no draft).
- Lines are written only by the SQL functions (`save_expense_line` etc.); users have no write grant on
  `expense_lines` or `expense_claims`. Rejecting a claim frees its receipts and invoices for a corrected claim.
- The project cost report is not built yet: the claims register carries the data (module 07's reports can add it).

## Prompt
> Read CLAUDE.md, docs/modules/10-travel-expense.md and docs/modules/research-08-11-india.md. Plan this module only.
> First give me 10 worked claim examples (limits, mileage, per diem, advance) to check. Wait for approval.
