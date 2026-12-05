-- Time: the five required tests (midnight split and daily limit; approved week locked even for direct calls;
-- self- and other-team approval refused; a missing day reminds and never creates an absence; holidays and
-- half-day leave change expected hours), plus the rules around them.
begin;
\ir ../helpers/setup.psql
select plan(38);

-- Dates relative to "today" in company A (Asia/Kolkata), so the 7-day rule is testable on any day.
create temp table d as
select private.company_today(tests.id('a')) as today,
       (private.company_today(tests.id('a')) - (extract(isodow from private.company_today(tests.id('a')))::int - 1)) as this_week;
grant select on d to authenticated;
create function pg_temp.cat(p_name text) returns uuid language sql security definer as $$
  select id from public.time_categories where company_id = tests.id('a') and name = p_name;
$$;
create function pg_temp.entry_count() returns int language sql security definer as $$
  select count(*)::int from public.time_entries where employee_id = tests.id('e_a_member');
$$;

-- 1a. Midnight split in the company's time zone.
select results_eq(
  $$ select work_date, minutes from private.split_by_day('2026-11-25 23:30+05:30', '2026-11-26 01:15+05:30', 'Asia/Kolkata') $$,
  $$ values ('2026-11-25'::date, 30), ('2026-11-26'::date, 75) $$,
  'a timer from 23:30 to 01:15 IST is split 30 + 75 minutes at midnight IST');
select results_eq(
  $$ select work_date, minutes from private.split_by_day('2026-11-25 18:00+00', '2026-11-25 19:00+00', 'Asia/Kolkata') $$,
  $$ values ('2026-11-25'::date, 30), ('2026-11-26'::date, 30) $$,
  'the split follows the company time zone, not UTC (18:00-19:00 UTC = 23:30-00:30 IST)');

-- 1b. Daily limit and entry limits.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'ts_now', public.my_timesheet(tests.id('a'), (select this_week from d));
select lives_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Meeting'), 1000) $$,
  'an entry of 1000 minutes is fine');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Training'), 441) $$,
  '23514', 'A day cannot have more than 24 hours', 'a day total over 1440 minutes is refused');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Admin'), 0) $$,
  '23514', null, 'zero minutes is refused');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d) + 1, pg_temp.cat('Admin'), 30) $$,
  '23514', 'Time cannot be logged for a future date', 'future dates are refused');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), tests.id('t_a'), pg_temp.cat('Admin'), 30) $$,
  '23514', null, 'an entry is a task or a category, not both');

-- Tasks: only in projects the employee belongs to, and not in closed projects.
select lives_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), tests.id('t_a'), 60) $$,
  'time on a task in my project is fine');
select tests.login('a_manager', 'aal1');
insert into tests.ids select 'ts_mgr', public.my_timesheet(tests.id('a'), (select this_week from d));
insert into public.projects (company_id, name, code, owner_id) values (tests.id('a'), 'Secret', 'SEC', tests.id('e_a_manager'));
insert into public.tasks (company_id, project_id, title)
select tests.id('a'), id, 'Hidden task' from public.projects where code = 'SEC' and company_id = tests.id('a');
insert into tests.ids select 't_sec', id from public.tasks where title = 'Hidden task';
select tests.login('a_member', 'aal1');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), tests.id('t_sec'), 30) $$,
  '23514', 'You can only log time on tasks in your projects', 'not on a project I am not a member of');
select tests.login('a_manager', 'aal1');
update public.projects set status = 'closed' where code = 'SEC';
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, minutes)
  values (tests.id('a'), tests.id('ts_mgr'), tests.id('e_a_manager'), (select today from d), tests.id('t_sec'), 30) $$,
  '23514', 'This project is closed', 'not on a closed project, even for its owner');

-- The grid saves all cells or none.
select tests.login('a_member', 'aal1');
select throws_ok(
  $$ select public.save_time_cells(tests.id('ts_now'), jsonb_build_array(
       jsonb_build_object('category_id', pg_temp.cat('Training'), 'work_date', (select this_week from d), 'minutes', 30),
       jsonb_build_object('category_id', pg_temp.cat('Admin'), 'work_date', (select today from d) + 1, 'minutes', 30))) $$,
  '23514', null, 'one bad cell (a future date) rejects the save');
select is((select count(*)::int from public.time_entries e join public.time_categories c on c.id = e.category_id
           where e.timesheet_id = tests.id('ts_now') and c.name = 'Training'), 0, 'and nothing from it is kept');
select tests.login('a_manager', 'aal1');

-- Nobody logs time for someone else.
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Admin'), 30) $$,
  '42501', null, 'a manager cannot log time on a report''s timesheet');

-- The 7-day rule.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'ts_old', public.my_timesheet(tests.id('a'), (select this_week - 14 from d));
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_old'), tests.id('e_a_member'), (select this_week - 14 from d), pg_temp.cat('Admin'), 30) $$,
  '23514', null, 'entries older than 7 days need a correction');
insert into tests.ids select 'corr', public.request_time_correction(tests.id('a'), (select this_week - 14 from d), 'Forgot to log that week');
select tests.login('a_manager', 'aal1');
select public.decide_time_correction(tests.id('corr'), true, null);
select tests.login('a_member', 'aal1');
select lives_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_old'), tests.id('e_a_member'), (select this_week - 14 from d), pg_temp.cat('Admin'), 30) $$,
  'an approved correction reopens the old week');

-- 2. An approved week cannot be edited, even by a direct database call as that user.
select public.submit_timesheet(tests.id('ts_now'));
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Admin'), 10) $$,
  '23514', null, 'a submitted week is read-only');
select lives_ok($$ select public.withdraw_timesheet(tests.id('ts_now')) $$, 'a submitted week can be withdrawn');
select public.submit_timesheet(tests.id('ts_now'));
select tests.login('a_manager', 'aal1');
select lives_ok($$ select public.decide_timesheet(tests.id('ts_now'), true, null) $$, 'the approver approves the week');
select tests.login('a_member', 'aal1');
select throws_ok($$ update public.time_entries set minutes = 5 where timesheet_id = tests.id('ts_now') $$,
  '23514', 'This week is approved and locked', 'updating an approved week''s entries directly is refused');
select throws_ok($$ delete from public.time_entries where timesheet_id = tests.id('ts_now') $$,
  '23514', 'This week is approved and locked', 'deleting them is refused');
select throws_ok($$ insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
  values (tests.id('a'), tests.id('ts_now'), tests.id('e_a_member'), (select today from d), pg_temp.cat('Admin'), 10) $$,
  '23514', null, 'adding to it is refused');
select throws_ok($$ update public.timesheets set status = 'draft' where id = tests.id('ts_now') $$,
  '42501', null, 'and the timesheet''s status cannot be changed directly');

-- 3. Self-approval and other-team approval are refused.
select tests.login('a_manager', 'aal1');
select public.submit_timesheet(tests.id('ts_mgr'));
select throws_ok($$ select public.decide_timesheet(tests.id('ts_mgr'), true, null) $$, '42501', null, 'nobody approves their own week');
select tests.login('a_member', 'aal1');
select throws_ok($$ select public.decide_timesheet(tests.id('ts_mgr'), true, null) $$, '42501', null,
  'someone who is not the approver (another team) cannot approve');
select tests.login('b_admin');
select throws_ok($$ select public.decide_timesheet(tests.id('ts_mgr'), true, null) $$, '42501', null,
  'another company''s admin cannot approve');

-- 4. A missing day sends a reminder and never creates an absence.
select tests.logout();
create temp table before_abs as select count(*) as n from public.absences;
-- Expected: every active employee (any company) with a working day on the 25th and nothing logged on it.
create temp table owed as
select count(*)::int as n from public.employees e
join public.memberships m on m.id = e.membership_id and m.status = 'active'
join public.companies c on c.id = e.company_id and c.status = 'active'
where (select sum(minutes) from public.expected_minutes(e.id, '2026-11-25', '2026-11-25')) > 0
  and not exists (select 1 from public.time_entries t where t.employee_id = e.id and t.work_date = '2026-11-25');
select is(private.run_time_reminders('2026-11-26'), (select n from owed),
  'everyone with nothing logged on a working day gets one reminder');
select ok(exists (select 1 from public.notifications where user_id = tests.id('a_admin2') and type = 'time.missing_day'),
  'the reminder is an in-app notification');
select is((select count(*) from public.absences), (select n from before_abs), 'and no absence is created');
select is(private.run_time_reminders('2026-11-26'), 0, 'running it again sends nothing new');

-- Absences: admins only, never on approved leave, and the employee can see them.
select tests.login('a_manager', 'aal1');
select throws_ok($$ select public.confirm_absence(tests.id('e_a_member'), '2026-11-18', 1, 'No show') $$, '42501', null,
  'only an admin confirms an absence');
select tests.logout();
select public.run_leave_accrual(tests.id('a'), '2026-01-01');
select tests.login('a_member', 'aal1');
insert into tests.ids select 'lv', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-11-19', '2026-11-19', 'full', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('lv'), true, null);
select tests.login('a_admin');
select throws_ok($$ select public.confirm_absence(tests.id('e_a_member'), '2026-11-19', 1, 'No show') $$, '23514',
  'This day is approved leave', 'an absence cannot overlap approved leave');
select lives_ok($$ select public.confirm_absence(tests.id('e_a_member'), '2026-11-18', 0.5, 'Left early without notice') $$,
  'an admin confirms an absence');

-- 5. Holidays, weekly offs and half-day leave change expected hours (default week: 8 h, Sat+Sun off).
select tests.logout();
insert into public.holidays (company_id, date, name) values (tests.id('a'), '2026-11-27', 'Test holiday');
select tests.login('a_member', 'aal1');
insert into tests.ids select 'lv2', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-11-24', '2026-11-24', 'second', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('lv2'), true, null);
select tests.login('a_member', 'aal1');
select results_eq(
  $$ select day, minutes from public.expected_minutes(tests.id('e_a_member'), '2026-11-23', '2026-11-29') $$,
  $$ values ('2026-11-23'::date, 480), ('2026-11-24', 240), ('2026-11-25', 480), ('2026-11-26', 480),
            ('2026-11-27', 0), ('2026-11-28', 0), ('2026-11-29', 0) $$,
  'expected: 8 h on working days, 4 h on a half-day leave, nothing on a holiday or weekend');
select results_eq(
  $$ select minutes from public.expected_minutes(tests.id('e_a_member'), '2026-11-19', '2026-11-19') $$,
  $$ values (0) $$,
  'a full day of approved leave expects nothing');

-- A timer over 12 hours must be reviewed before saving; the review can only reduce the time.
select tests.login('a_admin2');
select public.start_timer(tests.id('a'), null, pg_temp.cat('Meeting'));
select throws_ok($$ select public.start_timer(tests.id('a'), null, pg_temp.cat('Admin')) $$, 'P0001', null, 'only one timer runs at a time');
select tests.logout();
update public.timers set started_at = now() - interval '13 hours' where employee_id = tests.id('e_a_admin2');
select tests.login('a_admin2');
select throws_ok($$ select public.stop_timer(tests.id('a')) $$, 'P0001',
  'This timer ran for more than 12 hours. Review the time before saving.', 'a 13-hour timer is not saved without review');
select throws_ok(
  $$ select public.stop_timer(tests.id('a'), (select jsonb_agg(jsonb_build_object('work_date', work_date, 'minutes', minutes + 60)) from public.timer_preview(tests.id('a')))) $$,
  'P0001', null, 'the review cannot add time');
select is(
  public.stop_timer(tests.id('a'), (select jsonb_agg(jsonb_build_object('work_date', work_date, 'minutes', least(minutes, 240))) from public.timer_preview(tests.id('a')))),
  (select sum(least(minutes, 240))::int from public.timer_preview(tests.id('a'))),
  'after review the reduced time is logged');

select * from finish();
rollback;
