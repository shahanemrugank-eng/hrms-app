-- working_days(employee, from, to): work week (incl. alternate Saturdays), holidays (company and state),
-- and the employee's join and exit dates. Expected values were worked out by hand and checked in Python.
-- January 2026: the 1st is a Thursday; Saturdays 3, 10 (2nd), 17, 24 (4th), 31 (5th); Sundays 4, 11, 18, 25;
-- 26 Jan (Monday) is a company holiday; 15 Jan (Thursday) is a Karnataka-only holiday.
begin;
\ir ../helpers/setup.psql
select plan(14);

-- A work week with every Sunday and the 2nd and 4th Saturdays off.
insert into public.work_weeks (company_id, name, weekly_offs, hours_per_day)
values (tests.id('a'), 'Alternate Saturdays', '{"0": "all", "6": [2, 4]}', 8);
insert into tests.ids select 'ww_alt', id from public.work_weeks where name = 'Alternate Saturdays' and company_id = tests.id('a');
insert into public.holidays (company_id, date, name, state) values
  (tests.id('a'), '2026-01-15', 'Makara Sankranti', 'KA'),
  (tests.id('a'), '2026-05-01', 'Maharashtra Day', 'MH');

update public.employees set work_week_id = tests.id('ww_alt') where id = tests.id('e_a_member');   -- MH
update public.employees set work_week_id = tests.id('ww_alt'), work_state = 'KA' where id = tests.id('e_a_manager');

create function pg_temp.n(p_employee text, p_from date, p_to date) returns int language sql as $$
  select count(*)::int from public.working_days(tests.id(p_employee), p_from, p_to);
$$;

select is(pg_temp.n('e_a_member', '2026-01-01', '2026-01-31'), 24,
  'alternate Saturdays: 31 days - 4 Sundays - 2nd and 4th Saturday - Republic Day = 24');
select is(pg_temp.n('e_a_manager', '2026-01-01', '2026-01-31'), 23,
  'a state holiday counts only for employees in that state (KA: also 15 Jan) = 23');
select is(pg_temp.n('e_a_admin', '2026-01-01', '2026-01-31'), 21,
  'default work week (Saturday and Sunday off): 31 - 5 - 4 - 1 = 21');

select results_eq(
  $$ select d from public.working_days(tests.id('e_a_member'), '2026-01-01', '2026-01-12') d $$,
  $$ values ('2026-01-01'::date), ('2026-01-02'), ('2026-01-03'), ('2026-01-05'), ('2026-01-06'),
            ('2026-01-07'), ('2026-01-08'), ('2026-01-09'), ('2026-01-12') $$,
  'the 1st Saturday is worked; the 2nd Saturday and Sundays are not; dates come back in order');
select ok(
  '2026-01-31'::date in (select * from public.working_days(tests.id('e_a_member'), '2026-01-31', '2026-01-31')),
  'the 5th Saturday is a working day');

-- Joining and leaving inside the range.
update public.employees set join_date = '2026-01-20' where id = tests.id('e_a_member');
select results_eq(
  $$ select d from public.working_days(tests.id('e_a_member'), '2026-01-01', '2026-01-31') d $$,
  $$ values ('2026-01-20'::date), ('2026-01-21'), ('2026-01-22'), ('2026-01-23'), ('2026-01-27'),
            ('2026-01-28'), ('2026-01-29'), ('2026-01-30'), ('2026-01-31') $$,
  'joining on 20 Jan: nothing before the join date (9 days)');
update public.employees set join_date = '2025-01-01', exit_date = '2026-01-09' where id = tests.id('e_a_member');
select is(pg_temp.n('e_a_member', '2026-01-01', '2026-01-31'), 8, 'leaving on 9 Jan: nothing after the exit date (8 days)');
update public.employees set exit_date = null where id = tests.id('e_a_member');
select is(pg_temp.n('e_a_member', '2024-01-01', '2024-12-31'), 0, 'a range entirely before joining has no working days');

-- Edges.
select is(pg_temp.n('e_a_member', '2026-01-31', '2026-01-01'), 0, 'a backwards range has no working days');
insert into public.holidays (company_id, date, name) values (tests.id('a'), '2025-12-25', 'Christmas');
select results_eq(
  $$ select d from public.working_days(tests.id('e_a_member'), '2025-12-25', '2026-01-03') d $$,
  $$ values ('2025-12-26'::date), ('2025-12-29'), ('2025-12-30'), ('2025-12-31'), ('2026-01-01'),
            ('2026-01-02'), ('2026-01-03') $$,
  'a range across two years: Christmas, the 4th Saturday (27 Dec) and Sunday are skipped');
insert into public.holidays (company_id, date, name) values (tests.id('a'), '2026-01-04', 'Holiday on a Sunday');
select is(pg_temp.n('e_a_member', '2026-01-01', '2026-01-31'), 24, 'a holiday on a weekly off is not counted twice');
select is(pg_temp.n('e_a_member', '2026-02-01', '2026-02-28'), 22, 'February 2026 with alternate Saturdays = 22');

-- Access: only people who can read the company.
select tests.login('b_admin');
select throws_ok($$ select * from public.working_days(tests.id('e_a_member'), '2026-01-01', '2026-01-31') $$,
  '42501', null, 'another company cannot compute working days for A''s employees');
select tests.login('a_member');
select is(pg_temp.n('e_a_member', '2026-01-01', '2026-01-31'), 24, 'an employee can compute their own working days');

select * from finish();
rollback;
