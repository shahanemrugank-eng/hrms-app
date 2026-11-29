# Module 05b: Attendance (file import and biometric devices)

**Goal:** collect in/out punches from a file or a device, through one pipeline.
**Depends on:** 02, 03, 05. Optional per company.
**Estimate:** about 1 week for stage A, 1-2 weeks plus device testing for stage B.

## Device independence
Companies will use different devices, so nothing may assume a make or model.
- Import works for any device that can export CSV or Excel, using a mapping template saved per company.
- A generic ingestion API accepts punches (device pin, time, direction) with a per-device secret that
  an admin can revoke. Relays and vendor software use it. Same duplicate and validation rules.
- Vendor adapters are optional additions on top. Each device records which adapter it uses.
- A device with no adapter still works through import or the API.

## Modes (company setting `attendance_mode`)
- `timesheet_only` (default): this module is hidden.
- `punches`: attendance from file import, device push, or both.

Timesheets still record time per task. Attendance records presence. Show the gap between them; never copy one into the other.

## Design
    file import ----\
    device push -----+--> attendance_punches --> attendance_days --> review --> absences (module 05)
    manual fix -----/
Every source writes the same raw punch. Nothing downstream depends on the source.

## Tables
| Table | Columns |
| --- | --- |
| attendance_devices | name, serial_number (unique), location, timezone, vendor, model, status (pending, active, disabled), last_seen_at |
| device_user_map | device_id (null = all devices), device_pin, employee_id, valid_from, valid_to |
| import_templates | name, file_type, column_mapping jsonb, date_format |
| punch_imports | file_name, file_hash, uploaded_by, rows_total, rows_added, rows_duplicate, rows_failed, status |
| attendance_punches | device_pin, employee_id (null until mapped), punched_at, direction (in, out, unknown), source (import, device, manual), device_id, import_id, raw jsonb, voided_at, void_reason |
| attendance_days | employee_id, date, first_in, last_out, worked_minutes, status (present, half_day, short, missing_punch, no_punch, leave, holiday, weekly_off) |
| attendance_settings | day_start_time, full_day_minutes, half_day_minutes, grace_minutes |

## Rules
- Punches are never edited or deleted. A correction voids a punch or adds a manual one, with a reason.
- The same pin, time and device is stored once, however often it arrives.
- Unknown pins are kept and listed for mapping. Mapping them recalculates the affected days.
- `attendance_days` is derived and can be rebuilt: first in, last out. `day_start_time` handles night work.
- **No punch never creates an absence or a pay cut.** An admin reviews and confirms.
- Days in an approved payroll month are frozen.
- **Never store fingerprint or face templates or photos.** Discard them if a device sends them.

## Stage A: CSV and Excel import (build first)
- Accept .csv and .xlsx with a size and row limit; use a maintained parsing library.
- Admin maps columns once and saves a template per device format.
- Support one row per punch, and one row per day with in and out columns.
- Preview with row errors and unknown pins before committing.
- Re-uploading an overlapping file adds only new punches.

## Stage B: direct device integration
Build the generic ingestion API and a simulator first; they need no hardware.
Add a vendor adapter only when a real company needs it and a device is available to test.
- Put each protocol behind an adapter: `src/modules/attendance/adapters/<vendor>`.
- ZKTeco/eSSL-style push (ADMS/iClock): the device calls `/iclock/cdata` and `/iclock/getrequest`.
  Verify the protocol against the vendor's document and captured traffic from the real device.
- Accept only registered, admin-approved serial numbers. A serial number is weak proof of identity,
  so also rate-limit, log, alert on odd volumes and restrict source IP where possible.
- The device must resend until acknowledged; acknowledge only after the punches are saved.
- If the device cannot use HTTPS, run a small relay that receives its traffic on the office
  network and forwards it over HTTPS with its own secret. Do not open plain HTTP to the app.
- If the device cannot push, the same relay may pull from it on the local network (separate project).
- Show last-seen time and alert when a device is silent on a working day.

## Access
Admin: everything. Manager: own team's days. Member: own days and punches, and may request a correction.

## Screens
Devices, pin mapping, import wizard and history, daily attendance, exceptions
(missing punch, no punch, unknown pin), monthly register, my attendance.

## Tests that must pass
- [x] Importing the same file twice adds nothing. (`05b_attendance`, e2e `attendance.spec`)
- [x] Single punch, many punches, punches across midnight, date format DD/MM against MM/DD.
      (`05b_attendance`; date formats in `src/features/attendance/parse.test.ts`)
- [x] Unknown pin mapped later updates the days. (`05b_attendance`, e2e `attendance.spec`)
- [x] Unregistered device is rejected; one company's device cannot write to another. (`05b_attendance`, e2e `attendance.spec`)
- [x] No punch on a working day creates no absence. (`05b_attendance`, e2e `attendance.spec`)

## Built (29 Nov 2026)
Stage A in full, and from stage B the parts that need no hardware: the generic ingestion API
(`POST /api/attendance/v1/punches`) and a simulator (`pnpm attendance:simulate`). No vendor adapter
(ZKTeco/eSSL ADMS) yet: add one when a company has a device to test against.

## Decisions (defaults, not in the spec)
1. Settings: day starts 04:00, full day 480 min, half day 240 min, grace 15 min. A day is "present" at
   full day less grace (reduced by approved half-day leave), "half day" at half day less grace, else "short".
2. Worked time is first in to last out (breaks included), as the spec says. Punches with direction "unknown"
   count as either. A day with only ins or only outs is "missing punch".
3. Exceptions that need a review before payroll: no punch, missing punch, short, half day. Reviewing can
   confirm a half or full-day absence (module 05) in the same step. A review is kept while the day is unchanged.
4. Days are rebuilt when punches arrive, a pin is mapped, a punch is voided or added, settings change
   (this and last month), by an admin ("Recalculate last 31 days"), and nightly for the last 7 days
   (`hrms-attendance-nightly`, 00:15 UTC), which also alerts admins about a device silent on a working day.
5. File limits: 5 MB, 10,000 punches; .csv and .xlsx (first sheet, via `read-excel-file`). Columns are
   matched by header name. Date formats: DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD (ISO is always accepted).
6. Devices authenticate with serial + secret (`Authorization: Bearer`); only the secret's SHA-256 is stored,
   in the private schema. 60 calls a minute and 1,000 punches a call; optional IP allow-list per device.
   Devices registered by an admin are active at once ("pending" is kept for future adapters that announce
   themselves).
7. Members request a missed punch; an admin adds it (as a manual punch) or declines with a reason.
8. A pin mapping applies to all devices unless a device is chosen; device-specific mappings win. Mappings
   are ended, never deleted; any mapping change re-resolves that pin's punches outside frozen months.

## Test data
Build import tests from made-up files in several layouts. When onboarding a company, collect a sample
export (names replaced) and, for a direct connection, the device make, model and firmware.

## Prompts
Stage A:
> Read CLAUDE.md and docs/modules/05b-attendance.md. Plan stage A only. No particular device is
> assumed; make column mapping and date formats configurable. Test with made-up files. Wait for approval.

Stage B, in a new session:
> Plan stage B: the generic ingestion API, adapter interface and simulator. No vendor adapter yet.
> Wait for approval.
