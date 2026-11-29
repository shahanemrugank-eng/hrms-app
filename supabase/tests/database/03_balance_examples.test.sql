-- The ten worked leave-balance examples (docs/modules/03-leave.md), as agreed with the product owner.
-- Company A: leave year January–December, work week Monday–Friday, holidays 26 Jan (fixture) and
-- 4 Mar 2026 (Holi, added below). CL = 12/year credited yearly; EL = monthly, carry-forward up to 30.
-- Rounding: nearest 0.5, exact quarters up.
begin;
\ir ../helpers/setup.psql
select plan(25);

insert into public.holidays (company_id, date, name) values (tests.id('a'), '2026-03-04', 'Holi');

create function pg_temp.bal(p_emp text, p_type text, p_year int) returns numeric
language sql security definer as $$
  select coalesce(sum(delta), 0) from public.leave_ledger
  where employee_id = tests.id(p_emp) and leave_type_id = tests.id(p_type) and leave_year = p_year;
$$;
create function pg_temp.days(p_emp text, p_type text, p_from date, p_to date, p_fh text default 'full', p_th text default 'full')
returns numeric language sql security definer as $$
  select sum(fraction) from public.leave_days(tests.id(p_emp), tests.id(p_type), p_from, p_to, p_fh, p_th);
$$;

-- 1. Yearly credit on 1 January for someone who joined earlier.
select public.run_leave_accrual(tests.id('a'), '2026-01-01');
select is(pg_temp.bal('e_a_member', 'lt_a_cl', 2026), 12.0, 'ex 1: CL credited 12 on 1 Jan');

-- 2. Joining on Wed 15 Jul 2026: 170 of 365 days x 12 = 5.59 -> 5.5.
select tests.create_user('joiner', 'joiner@test.local', 'New Joiner');
insert into public.memberships (company_id, user_id, role) values (tests.id('a'), tests.id('joiner'), 'member');
insert into public.employees (company_id, membership_id, code, join_date)
select tests.id('a'), m.id, 'E099', '2026-07-15' from public.memberships m where m.user_id = tests.id('joiner');
insert into tests.ids select 'e_joiner', e.id from public.employees e where e.code = 'E099' and e.company_id = tests.id('a');
select public.run_leave_accrual(tests.id('a'), '2026-07-15');
select is(pg_temp.bal('e_joiner', 'lt_a_cl', 2026), 5.5, 'ex 2: a mid-year joiner gets a pro-rated 5.5');
select is((select kind::text from public.leave_ledger where employee_id = tests.id('e_joiner') and leave_type_id = tests.id('lt_a_cl')),
  'opening', 'ex 2: written as an opening balance');

-- 3. Monthly credit of 15 a year: running totals 1.5, 2.5, 4.0, 5.0 ... 15.0.
insert into public.leave_types (company_id, name, code, paid, annual_quota, accrual)
values (tests.id('a'), 'Earned leave 15', 'EL15', true, 15, 'monthly');
insert into tests.ids select 'lt_a_el15', id from public.leave_types where code = 'EL15' and company_id = tests.id('a');
select public.run_leave_accrual(tests.id('a'), '2026-04-30');
select results_eq(
  $$ select delta from public.leave_ledger where employee_id = tests.id('e_a_member') and leave_type_id = tests.id('lt_a_el15')
     and leave_year = 2026 order by period $$,
  $$ values (1.5::numeric), (1.0), (1.5), (1.0) $$,
  'ex 3: monthly credits are the differences of rounded running totals');
select public.run_leave_accrual(tests.id('a'), '2026-12-31');
select is(pg_temp.bal('e_a_member', 'lt_a_el15', 2026), 15.0, 'ex 3: exactly 15 after twelve months');

-- 4. CL Mon 2 to Fri 6 Mar 2026, Holi on Wed 4 Mar: 4 days; approved: 12 -> 8.
select is(pg_temp.days('e_a_member', 'lt_a_cl', '2026-03-02', '2026-03-06'), 4.0, 'ex 4: the holiday is not counted');
select tests.login('a_member', 'aal1');
insert into tests.ids select 'req4', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-03-02', '2026-03-06', 'full', 'full', 'Trip');
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('req4'), true, null);
select tests.logout();
select is(pg_temp.bal('e_a_member', 'lt_a_cl', 2026), 8.0, 'ex 4: approval debits 4: balance 12 -> 8');

-- 5. Thu 9 Apr second half to Mon 13 Apr first half: 0.5 + 1 + 0 + 0 + 0.5 = 2.0.
select is(pg_temp.days('e_a_member', 'lt_a_cl', '2026-04-09', '2026-04-13', 'second', 'first'), 2.0, 'ex 5: half days');

-- 6. A type that counts non-working days: Fri 10 to Mon 13 Apr = 4; a normal type = 2.
select is(pg_temp.days('e_a_member', 'lt_a_sw', '2026-04-10', '2026-04-13'), 4.0, 'ex 6: the weekend counts for a sandwich type');
select is(pg_temp.days('e_a_member', 'lt_a_cl', '2026-04-10', '2026-04-13'), 2.0, 'ex 6: and not for a normal type');

-- 7. Balance 8 with 3 days pending: available 5; a 6-day request is refused.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'req7', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-04-14', '2026-04-16', 'full', 'full', null);
select is((select available from public.leave_balances(tests.id('a'), tests.id('e_a_member'), 2026) where code = 'CL'), 5.0,
  'ex 7: available = balance 8 - pending 3 = 5');
select throws_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-04-20', '2026-04-27', 'full', 'full', null) $$,
  'P0001', null, 'ex 7: a 6-day request is refused');
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('req7'), true, null);
select tests.logout();
select is(pg_temp.bal('e_a_member', 'lt_a_cl', 2026), 5.0, 'ex 7: after approval the balance is 5');

-- 8. Cancelling approved leave writes a reversal. Leave that has started needs an admin.
select tests.login('a_member', 'aal1');
select throws_ok($$ select public.cancel_leave(tests.id('req4')) $$, 'P0001', null,
  'ex 8: a member cannot cancel approved leave that has started');
select tests.login('a_admin');
select lives_ok($$ select public.cancel_leave(tests.id('req4')) $$, 'ex 8: an admin can');
select tests.logout();
select is(pg_temp.bal('e_a_member', 'lt_a_cl', 2026), 9.0, 'ex 8: the reversal restores the 4 days (5 -> 9)');
-- A future approved request: the member cancels it; debit and reversal cancel out.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'req8f', public.apply_leave(tests.id('a'), tests.id('lt_a_sl'),
  (current_date + 90 + (8 - extract(isodow from current_date + 90)::int) % 7), -- the Monday on or after +90 days
  (current_date + 90 + (8 - extract(isodow from current_date + 90)::int) % 7 + 1), 'full', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('req8f'), true, null);
select tests.login('a_member', 'aal1');
select lives_ok($$ select public.cancel_leave(tests.id('req8f')) $$, 'ex 8: a member cancels approved future leave');
select tests.logout();
select is((select sum(delta) from public.leave_ledger where request_id = tests.id('req8f'))::numeric, 0.0,
  'ex 8: its debit and reversal add up to zero');

-- 9. EL Mon 28 Dec 2026 to Fri 1 Jan 2027: 4 days in 2026 and 1 in 2027.
select results_eq(
  $$ select leave_year, sum(fraction) from public.leave_days(tests.id('e_a_member'), tests.id('lt_a_el'), '2026-12-28', '2027-01-01')
     group by leave_year order by leave_year $$,
  $$ values (2026, 4.0::numeric), (2027, 1.0) $$,
  'ex 9: days are split by leave year');
select tests.login('a_member', 'aal1');
select throws_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_el'), '2026-12-28', '2027-01-01', 'full', 'full', null) $$,
  'P0001', null, 'ex 9: refused while 2027 has no credit yet');
select tests.logout();
select public.run_leave_accrual(tests.id('a'), '2027-01-01');
select tests.login('a_member', 'aal1');
insert into tests.ids select 'req9', public.apply_leave(tests.id('a'), tests.id('lt_a_el'), '2026-12-28', '2027-01-01', 'full', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('req9'), true, null);
select tests.logout();
select results_eq(
  $$ select leave_year, delta from public.leave_ledger where request_id = tests.id('req9') and kind = 'debit' order by leave_year $$,
  $$ values (2026, -4.0::numeric), (2027, -1.0) $$,
  'ex 9: each leave year is debited its own part');

-- 10. Year end: EL closes 2026 at 34, cap 30 -> carry 30, lapse 4; 2027 = 30 + January 1.5 = 31.5.
select public.adjust_leave_balance(tests.id('e_a_manager'), tests.id('lt_a_el'), 2026,
  34 - pg_temp.bal('e_a_manager', 'lt_a_el', 2026), 'Example 10 set-up');
select public.run_leave_year_end(tests.id('a'), 2026);
select results_eq(
  $$ select leave_year, kind::text, delta from public.leave_ledger
     where employee_id = tests.id('e_a_manager') and leave_type_id = tests.id('lt_a_el') and kind in ('carry_forward', 'lapse')
     order by leave_year, kind $$,
  $$ values (2026, 'carry_forward', -30.0::numeric), (2026, 'lapse', -4.0), (2027, 'carry_forward', 30.0) $$,
  'ex 10: 30 carried, 4 lapsed');
select is(pg_temp.bal('e_a_manager', 'lt_a_el', 2027), 31.5, 'ex 10: 2027 starts at 30 + 1.5 = 31.5');
create temp table before_rerun as select count(*) as n from public.leave_ledger;
select public.run_leave_year_end(tests.id('a'), 2026);
select is((select count(*) from public.leave_ledger), (select n from before_rerun), 'ex 10: running year end again changes nothing');
select ok(
  pg_temp.bal('e_a_manager', 'lt_a_cl', 2026) = 0
  and not exists (select 1 from public.leave_ledger where employee_id = tests.id('e_a_manager')
                  and leave_type_id = tests.id('lt_a_cl') and leave_year = 2027 and kind = 'carry_forward'),
  'ex 10: CL has no carry-forward, so its 2026 balance lapsed completely');

select * from finish();
rollback;
