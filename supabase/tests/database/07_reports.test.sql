-- Reports show what the screens show: a member only themselves, a manager their reports, an admin everyone.
-- The admin dashboard and the personal-data export are for admins; rate limits are for the server only.
begin;
\ir ../helpers/setup.psql
select plan(22);

-- Time and attendance for three people in company A (guards off: this is test data, not a test of the guards).
set local session_replication_role = replica;
insert into public.timesheets (id, company_id, employee_id, week_start, status)
select gen_random_uuid(), tests.id('a'), tests.id(k), '2026-11-16', 'approved'
from unnest(array['e_a_admin', 'e_a_manager', 'e_a_member']) k;
insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, minutes)
select tests.id('a'), t.id, t.employee_id, '2026-11-17',
       (select id from public.tasks where company_id = tests.id('a') limit 1), 60
from public.timesheets t where t.company_id = tests.id('a') and t.week_start = '2026-11-16';
insert into public.attendance_days (company_id, employee_id, date, status, worked_minutes)
select tests.id('a'), tests.id(k), '2026-11-17', 'present', 540 from unnest(array['e_a_admin', 'e_a_manager', 'e_a_member']) k;
insert into public.absences (company_id, employee_id, date, fraction, reason, confirmed_by)
values (tests.id('a'), tests.id('e_a_member'), '2026-11-18', 1, 'No show', tests.id('m_a_admin'));
set local session_replication_role = origin;

create function pg_temp.people(p_rows uuid[]) returns text[] language sql security definer as $$
  select coalesce(array_agg(e.code order by e.code), '{}') from public.employees e where e.id = any(p_rows);
$$;

-------------------------------------------------------------------------------
-- Time by project and person
-------------------------------------------------------------------------------
select tests.login('a_member');
select is(pg_temp.people(array(select employee_id from public.report_time(tests.id('a'), '2026-11-01', '2026-11-30'))), array['E003'],
  'a member''s time report shows only themselves');
select tests.login('a_manager');
select is(pg_temp.people(array(select employee_id from public.report_time(tests.id('a'), '2026-11-01', '2026-11-30'))), array['E002', 'E003'],
  'a manager sees themselves and their report');
select tests.login('a_admin');
select is(pg_temp.people(array(select employee_id from public.report_time(tests.id('a'), '2026-11-01', '2026-11-30'))), array['E001', 'E002', 'E003'],
  'an admin sees everyone');
select is((select sum(minutes)::int from public.report_time(tests.id('a'), '2026-11-01', '2026-11-30')), 180, 'minutes add up');
select throws_ok($$ select * from public.report_time(tests.id('a'), '2025-01-01', '2026-11-30') $$, 'P0001', null, 'a range is at most a year');
select tests.login('b_admin');
select throws_ok($$ select * from public.report_time(tests.id('a'), '2026-11-01', '2026-11-30') $$, '42501', null,
  'another company''s admin cannot run it');

-------------------------------------------------------------------------------
-- Attendance and absences
-------------------------------------------------------------------------------
select tests.login('a_member');
select is((select count(*)::int from public.report_attendance(tests.id('a'), '2026-11-01', '2026-11-30')), 1, 'a member: one row, their own');
select is((select absence_days from public.report_attendance(tests.id('a'), '2026-11-01', '2026-11-30')), 1.0, 'with their absence');
select tests.login('a_manager');
select is(pg_temp.people(array(select employee_id from public.report_attendance(tests.id('a'), '2026-11-01', '2026-11-30'))), array['E002', 'E003'],
  'a manager: themselves and their report');

-------------------------------------------------------------------------------
-- Estimates: only projects the caller manages
-------------------------------------------------------------------------------
select tests.login('a_member');
select is((select count(*)::int from public.report_estimates(tests.id('a'))), 0, 'a project member does not get the estimates report');
select tests.login('a_manager');
select isnt((select count(*)::int from public.report_estimates(tests.id('a'))), 0, 'the project owner does');
select is((select logged_minutes from public.report_estimates(tests.id('a')) where task_id = (select id from public.tasks where company_id = tests.id('a') limit 1)), 180::bigint,
  'with all time logged on the task');

-------------------------------------------------------------------------------
-- Leave balances
-------------------------------------------------------------------------------
select tests.login('a_member');
select is(pg_temp.people(array(select distinct employee_id from public.report_leave_balances(tests.id('a'), 2026))), array['E003'],
  'a member: only their balances');
select tests.login('a_admin');
select is(array_length(pg_temp.people(array(select distinct employee_id from public.report_leave_balances(tests.id('a'), 2026))), 1), 4,
  'an admin: everyone');

-------------------------------------------------------------------------------
-- Admin dashboard and personal data export
-------------------------------------------------------------------------------
select is((public.dashboard_admin(tests.id('a')) ->> 'headcount')::int, 4, 'the admin dashboard counts the headcount');
select tests.login('a_manager');
select throws_ok($$ select public.dashboard_admin(tests.id('a')) $$, '42501', null, 'a manager cannot open the admin dashboard');
select throws_ok($$ select public.export_employee_data(tests.id('e_a_member')) $$, '42501', null, 'nor export someone''s data');
select tests.login('a_admin');
select is(jsonb_array_length(public.export_employee_data(tests.id('e_a_member')) -> 'absences'), 1, 'an admin exports a person''s data');

-------------------------------------------------------------------------------
-- Rate limits: the server's, not the user's
-------------------------------------------------------------------------------
select throws_ok($$ select public.consume_rate_limit('x', 1, 60) $$, '42501', null, 'a signed-in user cannot touch rate limits');
select tests.logout();
select is(array[public.consume_rate_limit('t:key', 2, 60), public.consume_rate_limit('t:key', 2, 60), public.consume_rate_limit('t:key', 2, 60)],
  array[true, true, false], 'the third attempt in the window is refused');
select is(public.rate_limit_exceeded('t:key', 2, 60), true, 'checking reads the limit without counting');
select public.reset_rate_limit('t:key');
select is(public.consume_rate_limit('t:key', 2, 60), true, 'a reset starts again');

select * from finish();
rollback;
