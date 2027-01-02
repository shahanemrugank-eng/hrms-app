# Module 09: Asset management

**Goal:** know every company asset, who has it, since when, in what condition, and get it back at exit.
**Depends on:** 02. Feeds 08 (issue on joining) and 11 (return on exit).
**Status:** built 31 Dec 2026 with the proposed defaults (see "Status" below). Indian rules behind it:
`research-08-11-india.md`.

## Why (Indian context)
- **Exit clearance** needs a reliable "all assets returned" check (module 11).
- **Recovery is restricted by law.** Code on Wages 2019 s.18(2)(c) and s.21: a deduction for loss or damage is
  allowed only for goods **expressly entrusted** to the employee, must not exceed the actual loss, and the
  employee must first get a chance to explain. Total deductions in a wage period are capped at 50% of wages.
  So the app needs a signed hand-over record, a condition record at return, and a recovery step with the
  employee's response.
- **Tax:** a laptop/computer given for work is not a taxable perquisite; other movable assets used personally
  have a prescribed perquisite value (10% a year of cost under the old Rule 3(7)(vii); the Income-tax Act 2025
  and Rules 2026 apply from 1 April 2026, so confirm the current rule). The app flags such assets for the
  accountant; it does not compute tax.
- **Data security (DPDP):** a returned laptop or phone should be wiped before reissue.

## Tables
| Table | Columns |
| --- | --- |
| asset_categories | name, code, needs_serial, returnable, wipe_on_return, perquisite_flag (none, review) , active |
| assets | tag (unique per company), category_id, name, make, model, serial_no, purchase_date, cost numeric(14,2), vendor, invoice_document_id, warranty_until, location, status (in_stock, assigned, in_repair, lost, retired), condition (new, good, fair, damaged), notes, retired_at, retired_reason |
| asset_assignments | asset_id, employee_id, assigned_on, assigned_by, expected_return, acknowledged_at, returned_on, received_by, return_condition, wiped (bool), return_notes |
| asset_events | asset_id, kind (purchased, assigned, returned, repair_out, repair_in, damaged, lost, found, retired), at, by, note, cost |
| asset_requests | employee_id, category_id, reason, status (pending, approved, rejected, fulfilled, cancelled), approver_id, decided_at, asset_id |
| asset_recoveries | assignment_id, kind (damage, loss, not_returned), amount, basis (cost less depreciation, repair quote), notice_sent_at, employee_response, response_at, decision (recover, waive), decided_by, payroll_adjustment_id / fnf_line_id |

## Rules
- An asset has at most one open assignment (partial unique index). Status follows the events; never edited by hand.
- Assigning sets status `assigned`; the employee acknowledges receipt in the app (time-stamped). An
  unacknowledged assignment is shown as pending, and recovery is refused until it is acknowledged
  (proof that it was "expressly entrusted").
- Return records date, receiver, condition and, for `wipe_on_return` categories, the wipe confirmation.
  A laptop cannot go back to `in_stock` without `wiped = true`.
- Assets are never deleted: retired with a reason (sold, scrapped, donated, lost). Retired and lost assets keep history.
- **Recovery:** admin proposes an amount with a basis; the employee is notified and can respond within
  7 days (configurable); the admin then decides. A recovery becomes a payroll adjustment (deduction) or an F&F
  line, never above the stated loss. The 50% cap is checked where the deduction lands (payroll / F&F).
- Employees see their own assets and requests; managers see their team's assigned assets (no cost);
  admins see everything. Cost and invoice are admin-only.
- Requests go to `approver_for(employee)`, then an admin fulfils by assigning a specific asset.
- Warranty: notify admins 30 days before `warranty_until`.
- CSV import of the asset register (same importer rules as module 02: preview, row errors, all-or-nothing,
  formulas neutralised) and CSV export.

## Screens
My assets (acknowledge, report a problem), request an asset, approvals (reuses the generic inbox).
Admin: asset register (filters by category, status, location, holder), asset detail with full history,
assign / return / repair / lost / retire, categories, recoveries, import/export, warranty report.

## Decisions to confirm (proposed defaults)
1. Seed categories: laptop, desktop, monitor, mobile phone, SIM card, data card, ID/access card, headset,
   furniture (for work-from-home), vehicle, other. Laptop, desktop and mobile: wipe on return.
2. No depreciation engine: recovery amount is entered with a basis (e.g. written-down value from accounts).
3. Recovery response window 7 days.
4. QR/barcode labels: phase 2 (the tag field is ready for it).
5. Consumables (stationery) are out of scope.

## Tests that must pass
- [x] Two open assignments for one asset are impossible, including two concurrent assign calls (partial unique
  index `asset_assignments_one_open`, plus `assign_asset` locks the asset row; pgTAP `09_assets`).
- [x] Return without wipe for a wipe-on-return category cannot put the asset in stock (it goes to `in_repair`,
  and `repair_in` is refused until a `wiped` event).
- [x] Recovery is refused for an unacknowledged assignment and for an amount above the stated loss.
- [x] Recovery cannot be decided before the response window ends unless the employee has responded.
- [x] Members see only their own assets; managers see team assets without cost; support is read-only.
- [x] Assets cannot be deleted; retired assets keep their events.
- [x] A bad row in the asset CSV imports nothing.
- [x] Company B cannot see company A's assets (fixture row + `01_tenant_isolation`).

## Status (31 Dec 2026)
Built with the defaults: the 11 seeded categories (laptop, desktop and mobile wipe on return; mobile, furniture
and vehicle flagged for perquisite review), no depreciation engine, a 7-day response window (1–30, per company),
warranty notice 30 days ahead, QR labels and consumables left out. Differences from the text above:
- Purchase date, cost, vendor and invoice are in their own table, `asset_financials`, readable by admins only,
  so a manager reading `assets` can never see cost. The invoice is an `invoice_no`, not an uploaded file
  (`documents` rows belong to an employee).
- An `asset_settings` row per company holds the response window and the warranty notice.
- Events add `wiped`. Status is set only by the SQL functions (`assign_asset`, `return_asset`,
  `record_asset_event`); users have no grant on `assets.status`.
- A recovery decided "recover" either adds a payroll deduction for a chosen month (`add_payroll_adjustment`)
  or is left for the final settlement (`settle_in = 'final_settlement'`, read by module 11).
- The 50% cap (Code on Wages s.18(3)) is checked where the deduction lands: `approve_payroll_run` now refuses
  a run in which any payslip's deductions exceed half of its wages.
- "Report a problem" on My assets is a note to tell HR or IT, who record it as an event; there is no separate
  problem ticket.
- The register filters by status and searches tag, name and serial; the warranty report is the warranty
  column (highlighted within 30 days) plus the daily notice to admins (pg_cron `hrms-assets-daily`).

## Prompt
> Read CLAUDE.md, docs/modules/09-assets.md and docs/modules/research-08-11-india.md. Plan this module only.
> Start with the assignment and recovery tests. Wait for approval.
