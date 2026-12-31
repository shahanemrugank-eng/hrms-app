-- Attendance: the five required tests (same file twice adds nothing; single, many and cross-midnight punches;
-- an unknown pin mapped later updates the days; unregistered and other-company devices are refused; no punch
-- creates no absence), plus access, corrections, review and the payroll lock. Date formats (DD/MM against
-- MM/DD) are parsed in TypeScript: see src/features/attendance/parse.test.ts.
begin;
\ir ../helpers/setup.psql
select plan(52);

-- The punches below are in November 2026, and a settings change rebuilds only this month and the last one.
-- Freeze the company calendar at 30 Nov 2026 so the test does not depend on the day it runs (rolled back below).
create or replace function private.company_today(p_company_id uuid)
returns date language sql stable set search_path = '' as $$ select date '2026-11-30' $$;

-- Company A, Asia/Kolkata, default week (Sat + Sun off). 16-20 Nov 2026 is Monday to Friday.
create function pg_temp.status(p_emp text, p_day date) returns text language sql security definer as $$
  select status::text from public.attendance_days where employee_id = tests.id(p_emp) and date = p_day;
$$;
create function pg_temp.worked(p_emp text, p_day date) returns int language sql security definer as $$
  select worked_minutes from public.attendance_days where employee_id = tests.id(p_emp) and date = p_day;
$$;
create function pg_temp.punches(p_company text) returns int language sql security definer as $$
  select count(*)::int from public.attendance_punches where company_id = tests.id(p_company);
$$;
create function pg_temp.import(p_rows jsonb, p_hash text default repeat('a', 64)) returns jsonb language sql as $$
  select public.commit_punch_import(tests.id('a'), null, null, 'export.csv', p_hash, p_rows, jsonb_array_length(p_rows), 0);
$$;

select is((select attendance_mode::text from public.attendance_settings where company_id = tests.id('a')), 'timesheet_only',
  'every company gets attendance settings, off by default');

select tests.login('a_admin');
update public.attendance_settings set attendance_mode = 'punches' where company_id = tests.id('a');
insert into public.device_user_map (company_id, device_pin, employee_id) values (tests.id('a'), '1003', tests.id('e_a_member'));

-------------------------------------------------------------------------------
-- 1. Importing the same file twice adds nothing.
-------------------------------------------------------------------------------
create temp table f1 as select $j$[
  {"row": 2, "pin": "1003", "time": "2026-11-18T09:00:00", "direction": "in"},
  {"row": 3, "pin": "1003", "time": "2026-11-18T13:00:00", "direction": "out"},
  {"row": 4, "pin": "1003", "time": "2026-11-18T14:00:00", "direction": "in"},
  {"row": 5, "pin": "1003", "time": "2026-11-18T18:30:00", "direction": "out"},
  {"row": 6, "pin": "1003", "time": "2026-11-19T09:10:00", "direction": "in"}
]$j$::jsonb as j;
grant select on f1 to authenticated;

select is((public.preview_punch_import(tests.id('a'), null, repeat('a', 64), (select j from f1)) ->> 'added')::int, 5,
  'preview counts 5 new punches');
select is(pg_temp.punches('a'), 0, 'preview writes nothing');
select is((pg_temp.import((select j from f1)) ->> 'added')::int, 5, 'first import adds 5 punches');
select is((pg_temp.import((select j from f1)) ->> 'added')::int, 0, 'the same file again adds nothing');
select is(pg_temp.punches('a'), 5, 'still 5 punches');
select is((select rows_duplicate from public.punch_imports where company_id = tests.id('a') order by created_at desc, rows_duplicate desc limit 1), 5,
  'the second import is recorded with 5 duplicates');
select isnt(public.preview_punch_import(tests.id('a'), null, repeat('a', 64), (select j from f1)) -> 'previous_import', 'null'::jsonb,
  'preview says the file was imported before');
select is((pg_temp.import($j$[
  {"row": 2, "pin": "1003", "time": "2026-11-18T18:30:00", "direction": "out"},
  {"row": 3, "pin": "1003", "time": "2026-11-17T09:00:00", "direction": "in"}
]$j$::jsonb, repeat('c', 64)) ->> 'added')::int, 1, 'an overlapping file adds only its new punch');

-------------------------------------------------------------------------------
-- 2. Single punch, many punches, punches across midnight; wall-clock time is the company's.
-------------------------------------------------------------------------------
select is((select min(punched_at) from public.attendance_punches where company_id = tests.id('a')
           and punched_at::date = '2026-11-18' and direction = 'in'), '2026-11-18 09:00+05:30'::timestamptz,
  '"2026-11-18T09:00:00" is read in the company time zone');
select is(pg_temp.status('e_a_member', '2026-11-18'), 'present', 'many punches: first in 09:00, last out 18:30 is present');
select is(pg_temp.worked('e_a_member', '2026-11-18'), 570, 'worked minutes are first in to last out (9 h 30)');
select is(pg_temp.status('e_a_member', '2026-11-19'), 'missing_punch', 'a single punch is a missing punch');
select is(pg_temp.status('e_a_member', '2026-11-17'), 'missing_punch', 'only an in punch is a missing punch');

select pg_temp.import($j$[
  {"row": 2, "pin": "1003", "time": "2026-11-20T20:00:00", "direction": "in"},
  {"row": 3, "pin": "1003", "time": "2026-11-21T02:00:00+05:30", "direction": "out"}
]$j$::jsonb, repeat('d', 64));
select is(pg_temp.worked('e_a_member', '2026-11-20'), 360, 'a 20:00-02:00 shift is one day (before the 04:00 day start)');
select is(pg_temp.status('e_a_member', '2026-11-20'), 'half_day', '6 hours is a half day (full day 8 h less 15 min grace)');
select is(pg_temp.status('e_a_member', '2026-11-21'), null, 'the 02:00 punch does not create a Saturday');

-- Night work: with the day starting at 12:00, 22:00 to 06:00 is one day. Changing settings rebuilds the days.
update public.attendance_settings set day_start_time = '12:00' where company_id = tests.id('a');
select pg_temp.import($j$[
  {"row": 2, "pin": "1003", "time": "2026-11-16T22:00:00", "direction": "in"},
  {"row": 3, "pin": "1003", "time": "2026-11-17T06:00:00", "direction": "out"}
]$j$::jsonb, repeat('e', 64));
select is(pg_temp.worked('e_a_member', '2026-11-16'), 480, 'day start 12:00: a 22:00-06:00 night shift is 8 hours on one day');
select is(pg_temp.status('e_a_member', '2026-11-16'), 'present', 'and it is present');
update public.attendance_settings set day_start_time = '04:00' where company_id = tests.id('a');
select is(pg_temp.status('e_a_member', '2026-11-16'), 'missing_punch', 'back to 04:00: the days are rebuilt');

select is((pg_temp.import($j$[
  {"row": 2, "pin": "1003", "time": "2026-11-31T09:00:00"},
  {"row": 3, "pin": "1003", "time": "yesterday"},
  {"row": 4, "pin": "", "time": "2026-11-18T09:00:00"},
  {"row": 5, "pin": "1003", "time": "2099-01-01T09:00:00"},
  {"row": 6, "pin": "1003", "time": "2026-11-18T10:00:00", "direction": "sideways"}
]$j$::jsonb, repeat('f', 64)) ->> 'failed')::int, 5, 'bad dates, missing pins, future times and bad directions fail per row');

-------------------------------------------------------------------------------
-- 3. An unknown pin is kept, listed, and mapping it later updates the days.
-------------------------------------------------------------------------------
select is(pg_temp.import($j$[
  {"row": 2, "pin": "7777", "time": "2026-11-18T09:00:00", "direction": "in"},
  {"row": 3, "pin": "7777", "time": "2026-11-18T17:50:00", "direction": "out"}
]$j$::jsonb, repeat('7', 64)) -> 'unknown_pins', '[{"pin": "7777", "punches": 2}]'::jsonb, 'unknown pins are listed');
select is((select count(*)::int from public.attendance_punches where device_pin = '7777' and employee_id is null), 2,
  'their punches are kept, not mapped');
select is(pg_temp.status('e_a_manager', '2026-11-18'), 'no_punch', 'before mapping, the person''s day has no punch');
insert into public.device_user_map (company_id, device_pin, employee_id, valid_from)
values (tests.id('a'), '7777', tests.id('e_a_manager'), '2026-01-01');
select is((select count(*)::int from public.attendance_punches where device_pin = '7777' and employee_id = tests.id('e_a_manager')), 2,
  'mapping the pin assigns its punches');
select is(pg_temp.status('e_a_manager', '2026-11-18'), 'present', 'and builds the day (09:00-17:50 is present)');
select throws_ok($$ insert into public.device_user_map (company_id, device_pin, employee_id)
                    values (tests.id('a'), '7777', tests.id('e_a_admin')) $$, '23505', null, 'overlapping mappings are refused');

-------------------------------------------------------------------------------
-- 4. Devices: unregistered, wrong secret and disabled devices are refused; a device writes only to its company.
-------------------------------------------------------------------------------
select lives_ok($$ select public.register_device(tests.id('a'), 'A gate', 'A-DEV-1', encode(sha256('a-secret'::bytea), 'hex')) $$,
  'an admin registers a device');
select throws_ok($$ select public.ingest_device_punches('A-DEV-1', encode(sha256('a-secret'::bytea), 'hex'), null, '[]') $$,
  '42501', null, 'a signed-in user cannot call the device API');
select tests.logout(); -- the API route runs with the service role
select throws_ok($$ select public.ingest_device_punches('NOPE-1', encode(sha256('a-secret'::bytea), 'hex'), null, '[]') $$,
  '28000', null, 'an unregistered serial number is refused');
select throws_ok($$ select public.ingest_device_punches('A-DEV-1', encode(sha256('guess'::bytea), 'hex'), null, '[]') $$,
  '28000', null, 'a wrong secret is refused');
select is((public.ingest_device_punches('A-DEV-1', encode(sha256('a-secret'::bytea), 'hex'), '10.0.0.5',
  '[{"pin": "1003", "time": "2026-11-19T18:05:00", "direction": "out", "fingerprint": "AAEC", "photo": "/9j/4AAQ"}]') ->> 'added')::int, 1,
  'a registered device adds a punch');
select is((select raw from public.attendance_punches where device_pin = '1003' and source = 'device'),
  '{"row": 1, "time": "2026-11-19T18:05:00", "direction": "out"}'::jsonb, 'fingerprint and photo fields are discarded');
select is(pg_temp.status('e_a_member', '2026-11-19'), 'present', 'the device punch completes the day');
select is((public.ingest_device_punches('A-DEV-1', encode(sha256('a-secret'::bytea), 'hex'), null,
  '[{"pin": "1003", "time": "2026-11-19T18:05:00", "direction": "out"}]') ->> 'duplicate')::int, 1, 'a resent punch is stored once');

-- Company B's device sends A's pin: it lands in B, unmapped, and A is untouched.
select is((public.ingest_device_punches('B-DEV-1', encode(sha256('b-secret'::bytea), 'hex'), null,
  '[{"pin": "1003", "time": "2026-11-20T09:00:00", "direction": "in"}]') ->> 'unknown_pins')::int, 1,
  'B''s device: pin 1003 is unknown in B');
select is((select company_id from public.attendance_punches where device_id = tests.id('dev_b') and device_pin = '1003'), tests.id('b'),
  'one company''s device can only write to its own company');
select is(pg_temp.worked('e_a_member', '2026-11-20'), 360, 'A''s day is unchanged');
update public.attendance_devices set status = 'disabled' where serial_number = 'A-DEV-1';
select throws_ok($$ select public.ingest_device_punches('A-DEV-1', encode(sha256('a-secret'::bytea), 'hex'), null, '[]') $$,
  '28000', null, 'a disabled device is refused');

-------------------------------------------------------------------------------
-- 5. No punch on a working day creates no absence; an admin reviews it.
-------------------------------------------------------------------------------
select tests.login('a_admin');
select public.rebuild_attendance(tests.id('a'), '2026-11-16', '2026-11-22');
select is(pg_temp.status('e_a_admin', '2026-11-16'), 'no_punch', 'a working day without punches is "no punch"');
select is(pg_temp.status('e_a_admin', '2026-11-21'), 'weekly_off', 'Saturday without punches is a weekly off');
select is((select count(*)::int from public.absences where employee_id = tests.id('e_a_admin')), 0, 'and creates no absence');
select lives_ok($$ select public.review_attendance_day(
    (select id from public.attendance_days where employee_id = tests.id('e_a_member') and date = '2026-11-17'),
    'Was at a client; absent half day', 0.5) $$, 'an admin reviews a day and confirms a half-day absence');
select is((select fraction from public.absences where employee_id = tests.id('e_a_member') and date = '2026-11-17'), 0.5::numeric,
  'the absence exists only after that review');

-------------------------------------------------------------------------------
-- Access, corrections, payroll lock.
-------------------------------------------------------------------------------
select tests.login('a_member');
select is((select count(distinct employee_id)::int from public.attendance_days), 1, 'a member sees only their own days');
select is((select count(*)::int from public.attendance_devices), 0, 'a member cannot see devices');
select lives_ok($$ select public.request_punch(tests.id('a'), '2026-11-17T18:00', 'out', 'Forgot to punch out') $$,
  'a member asks for a missed punch');
select tests.login('a_manager');
select is((select count(*)::int from public.attendance_days where employee_id = tests.id('e_a_member')) > 0, true,
  'a manager sees their report''s days');
select is((select count(*)::int from public.attendance_punches where employee_id = tests.id('e_a_member')), 0,
  'but not their punches');

select tests.login('a_admin');
select lives_ok($$ select public.decide_punch_request((select id from public.punch_requests where employee_id = tests.id('e_a_member')), true) $$,
  'an admin approves the request');
select is(pg_temp.status('e_a_member', '2026-11-17'), 'present', 'the manual punch completes the day');

select tests.logout(); -- payroll (module 06) writes the lock
insert into public.payroll_month_locks (company_id, month) values (tests.id('a'), '2026-11-01');
select tests.login('a_admin');
select is((pg_temp.import('[{"row": 2, "pin": "1003", "time": "2026-11-10T09:00:00"}]', repeat('9', 64)) -> 'errors' -> 0 ->> 'error'),
  'Payroll for this month is approved', 'a punch in an approved payroll month is refused');

select * from finish();
rollback;
