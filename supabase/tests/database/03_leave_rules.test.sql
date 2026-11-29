-- Leave rules: overlaps, who may approve, double approval, idempotent jobs, unpaid and negative leave,
-- payroll locks, and who can see what.
begin;
\ir ../helpers/setup.psql
select plan(24);

select public.run_leave_accrual(tests.id('a'), '2026-01-01');

create function pg_temp.bal(p_emp text, p_type text, p_year int) returns numeric
language sql security definer as $$
  select coalesce(sum(delta), 0) from public.leave_ledger
  where employee_id = tests.id(p_emp) and leave_type_id = tests.id(p_type) and leave_year = p_year;
$$;
create function pg_temp.ledger_rows() returns bigint language sql security definer as $$
  select count(*) from public.leave_ledger;
$$;

-- Overlaps are a database constraint.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'r1', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-06-01', '2026-06-03', 'full', 'full', null);
select throws_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_el'), '2026-06-03', '2026-06-04', 'full', 'full', null) $$,
  'P0001', 'You already have leave on some of these days', 'overlapping days are refused, even for another type');

-- Who may approve.
select throws_ok($$ select public.decide_leave(tests.id('r1'), true, null) $$, '42501', null,
  'nobody approves their own request');
select tests.login('a_manager', 'aal1');
insert into tests.ids select 'r_mgr', public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-06-08', '2026-06-08', 'full', 'full', null);
select throws_ok($$ select public.decide_leave(tests.id('r_mgr'), true, null) $$, '42501', null,
  'a manager cannot approve their own request');
select tests.login('a_member', 'aal1');
select throws_ok($$ select public.decide_leave(tests.id('r_mgr'), true, null) $$, '42501', null,
  'someone who is not the approver (another team) cannot approve');
select tests.login('b_admin');
select throws_ok($$ select public.decide_leave(tests.id('r1'), true, null) $$, '42501', null,
  'another company''s admin cannot approve');
select tests.login('a_admin', 'aal1');
select throws_ok($$ select public.decide_leave(tests.id('r_mgr'), true, null) $$, '42501', null,
  'an admin without two-step sign-in cannot approve');

-- Double approval writes one debit.
select tests.login('a_manager', 'aal1');
select lives_ok($$ select public.decide_leave(tests.id('r1'), true, 'Enjoy') $$, 'the approver approves');
select throws_ok($$ select public.decide_leave(tests.id('r1'), true, null) $$, 'P0001',
  'This request has already been decided', 'a second approval is refused');
select tests.logout();
select is((select count(*)::int from public.leave_ledger where request_id = tests.id('r1') and kind = 'debit'), 1,
  'double approval writes one debit');

-- Rejection frees the days.
select tests.login('a_admin');
select lives_ok($$ select public.decide_leave(tests.id('r_mgr'), false, 'Busy week') $$, 'an admin may decide any request but their own');
select tests.login('a_manager', 'aal1');
select lives_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-06-08', '2026-06-08', 'full', 'full', null) $$,
  'rejected days can be requested again');

-- Accrual and year-end jobs are idempotent.
select tests.logout();
create temp table snapshot as select pg_temp.ledger_rows() as n, pg_temp.bal('e_a_member', 'lt_a_cl', 2026) as cl;
select public.run_leave_accrual(tests.id('a'), '2026-01-01');
select public.run_leave_accrual(tests.id('a'), '2026-01-01');
select is(pg_temp.ledger_rows(), (select n from snapshot), 'accrual run twice adds no rows');
select is(pg_temp.bal('e_a_member', 'lt_a_cl', 2026), (select cl from snapshot), 'and gives the same balance');

-- Unpaid leave needs no balance and writes no ledger rows.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'r_lwp', public.apply_leave(tests.id('a'), tests.id('lt_a_lwp'), '2026-07-06', '2026-07-10', 'full', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('r_lwp'), true, null);
select tests.logout();
select is((select count(*)::int from public.leave_ledger where request_id = tests.id('r_lwp')), 0, 'unpaid leave writes no ledger rows');

-- A type that allows a negative balance.
select tests.login('a_member', 'aal1');
insert into tests.ids select 'r_sl', public.apply_leave(tests.id('a'), tests.id('lt_a_sl'), '2026-08-03', '2026-08-14', 'full', 'full', null);
select tests.login('a_manager', 'aal1');
select public.decide_leave(tests.id('r_sl'), true, null);
select tests.logout();
select is(pg_temp.bal('e_a_member', 'lt_a_sl', 2026), -2.0, 'sick leave may go negative: 8 - 10 = -2');

-- Half days only where allowed; payroll locks.
select tests.login('a_member', 'aal1');
select throws_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_sl'), '2026-09-01', '2026-09-01', 'second', 'full', null) $$,
  'P0001', 'Half days are not allowed for this leave type', 'half days are refused where not allowed');
select tests.logout();
insert into public.payroll_month_locks (company_id, month) values (tests.id('a'), '2026-06-01');
select tests.login('a_member', 'aal1');
select throws_ok(
  $$ select public.apply_leave(tests.id('a'), tests.id('lt_a_cl'), '2026-06-15', '2026-06-15', 'full', 'full', null) $$,
  'P0001', null, 'no new leave in a month whose payroll is approved');
select tests.login('a_admin');
select throws_ok($$ select public.cancel_leave(tests.id('r1')) $$, 'P0001', null,
  'approved leave in a locked month cannot be cancelled, even by an admin');

-- Who sees what.
select tests.login('a_member', 'aal1');
select ok((select bool_and(employee_id = tests.id('e_a_member')) from public.leave_requests), 'a member sees only their own requests');
select is((select count(*)::int from public.leave_ledger where employee_id <> tests.id('e_a_member')), 0,
  'and only their own ledger');
select throws_ok($$ select * from public.leave_balances(tests.id('a'), tests.id('e_a_manager'), 2026) $$, '42501', null,
  'a member cannot read someone else''s balances');
select tests.login('a_manager', 'aal1');
select ok(exists (select 1 from public.leave_requests where employee_id = tests.id('e_a_member')),
  'a manager sees their report''s requests');
select tests.login('both', 'aal1');
select is((select count(*)::int from public.leave_requests where company_id = tests.id('a')), 0,
  'a colleague outside the reporting line sees none');
select ok(exists (select 1 from public.leave_types where company_id = tests.id('a')), 'everyone sees the leave types');

select * from finish();
rollback;
