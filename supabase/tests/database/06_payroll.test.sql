-- Payroll: blockers, compute, the run's states, approval checks (unverified rules, negative net, second approver,
-- stale inputs), the month lock across modules, a locked run cannot change, ESI kept in its period, and who can
-- read salaries. The calculation itself is tested in src/features/payroll (all worked cases to the rupee).
begin;
\ir ../helpers/setup.psql
select plan(55);

create function pg_temp.struct(p_emp text, p_from date, p_basic numeric, p_hra numeric, p_special numeric) returns uuid
language sql as $$
  select public.save_salary_structure(tests.id(p_emp), p_from,
    (select jsonb_agg(jsonb_build_object('component_id', c.id, 'monthly_amount',
       case c.code when 'BASIC' then p_basic when 'HRA' then p_hra else p_special end))
     from public.salary_components c where c.company_id = tests.id('a')),
    true, true, true, false, 'exempt', 0);
$$;
-- What the app sends after calculating (spec case 1 for the member).
create function pg_temp.compute(p_run uuid, p_net numeric default 28087) returns int language sql as $$
  select public.save_payroll_compute(p_run, jsonb_build_array(jsonb_build_object(
    'employee_id', tests.id('e_a_member'), 'paid_days', 31, 'lop_days', 0, 'basis_days', 31,
    'gross', 30000, 'wages', 15000, 'pf_wage', 15000, 'deductions', 30000 - p_net, 'employer_cost', 32438, 'net', p_net,
    'lines', '[{"code": "BASIC", "label": "Basic", "side": "earning", "amount": 15000}, {"code": "PF_EE", "label": "Provident fund", "side": "deduction", "amount": 1800}]'::jsonb,
    'esi', jsonb_build_object('period_start', '2026-10-01', 'covered', true, 'wages', 15000),
    'snapshot', jsonb_build_object(
      'rule_ids', (select jsonb_agg(r.id) from public.statutory_rules r where r.company_id is null and r.type in ('wage_rule', 'esi')
                     or (r.type = 'pf' and r.effective_from = '2026-09-17')),
      'structure_ids', (select jsonb_agg(s.id) from public.salary_structures s where s.employee_id = tests.id('e_a_member')),
      'adjustment_ids', '[]'::jsonb))),
    (select public.payroll_compute_inputs(p_run) ->> 'hash'));
$$;
create function pg_temp.status(p_run uuid) returns text language sql security definer as $$
  select status::text from public.payroll_runs where id = p_run;
$$;
create function pg_temp.locked(p_month date) returns boolean language sql security definer as $$
  select exists (select 1 from public.payroll_month_locks where company_id = tests.id('a') and month = p_month);
$$;

-------------------------------------------------------------------------------
-- Salaries are for admins only.
-------------------------------------------------------------------------------
select tests.login('a_admin');
select lives_ok($$ select pg_temp.struct(k, '2025-01-01', 15000, 6000, 9000) from unnest(array['e_a_member', 'e_a_manager', 'e_a_admin', 'e_a_admin2']) k $$,
  'an admin saves salary structures');
select tests.login('a_member');
select is((select count(*)::int from public.salary_structures), 0, 'a member cannot read salary structures');
select is((select count(*)::int from public.structure_lines), 0, 'a member cannot read salary amounts');
select throws_ok($$ select public.create_payroll_run(tests.id('a'), '2026-10-01') $$, '42501', null, 'a member cannot start a payroll');
select tests.login('a_manager');
select is((select count(*)::int from public.salary_structures where employee_id = tests.id('e_a_member')), 0,
  'a manager cannot read their report''s salary');
select throws_ok($$ select public.payroll_inputs(tests.id('run_b')) $$, '42501', null, 'nor gather payroll inputs');
select is((select count(*)::int from public.statutory_rules where company_id is null) > 0, true, 'everyone can read the platform rates');

-------------------------------------------------------------------------------
-- Runs and blockers.
-------------------------------------------------------------------------------
select tests.login('a_admin');
create temp table r as select public.create_payroll_run(tests.id('a'), '2026-10-01') as oct;
grant select on r to authenticated;
select throws_ok($$ select public.create_payroll_run(tests.id('a'), '2026-10-15') $$, 'P0001', 'There is already a regular payroll for this month',
  'one regular payroll per month');
select throws_ok($$ select public.create_payroll_run(tests.id('a'), (current_date + 40)) $$, 'P0001', null,
  'no payroll for a month that has not started');
select is((select count(*)::int from public.payroll_blockers((select oct from r)) where code = 'no_bank'), 4,
  'missing bank details block the compute');
select throws_ok($$ select pg_temp.compute((select oct from r)) $$, 'P0001', 'Clear the blockers before computing', 'and compute is refused');

select tests.logout();
insert into public.employee_private (employee_id, company_id, bank_account, bank_account_last4, ifsc)
select e.id, e.company_id, 'v1:test', '1234', 'HDFC0000001' from public.employees e where e.company_id = tests.id('a')
on conflict (employee_id) do update set bank_account = 'v1:test', bank_account_last4 = '1234', ifsc = 'HDFC0000001';
select tests.login('a_member');
select lives_ok($$ select public.apply_leave(tests.id('a'), (select id from public.leave_types where company_id = tests.id('a') and code = 'LWP'),
  '2026-10-14', '2026-10-14', 'full', 'full', 'Personal') $$, 'a member applies for unpaid leave in October');
select tests.login('a_admin');
select is((select array_agg(distinct code) from public.payroll_blockers((select oct from r))), array['leave_pending'],
  'pending leave in the month blocks the compute');
select lives_ok($$ select public.decide_leave((select id from public.leave_requests where employee_id = tests.id('e_a_member')
  and from_date = '2026-10-14'), true, null) $$, 'the leave is approved');
select is((select count(*)::int from public.payroll_blockers((select oct from r))), 0, 'no blockers left');
select is((public.payroll_inputs((select oct from r)) -> 'employees' -> 2 -> 'lop' -> 0 ->> 'fraction')::numeric, 1.0,
  'approved unpaid leave is loss of pay in the inputs');

-------------------------------------------------------------------------------
-- Compute, recompute, review, approve.
-------------------------------------------------------------------------------
select is((public.payroll_compute_inputs((select oct from r)) ->> 'hash'), (public.payroll_compute_inputs((select oct from r)) ->> 'hash'),
  'the inputs are deterministic: recomputing starts from identical inputs');
select throws_ok($$ select public.save_payroll_compute((select oct from r), '[]', 'not-the-hash') $$, 'P0001', null,
  'results computed from older inputs are refused');
select is(pg_temp.compute((select oct from r)), 1, 'the computed results are stored');
select is(pg_temp.status((select oct from r)), 'computed', 'the run is computed');
select is(pg_temp.compute((select oct from r)), 1, 'recompute is allowed while computed');
select is((select count(*)::int from public.payroll_items where run_id = (select oct from r)), 1, 'recompute replaces the items');
select throws_ok($$ select public.approve_payroll_run((select oct from r)) $$, 'P0001', 'Review the payroll before approving it',
  'approval needs a review first');
select lives_ok($$ select public.review_payroll_run((select oct from r)) $$, 'reviewed');
select throws_ok($$ select public.approve_payroll_run((select oct from r)) $$, 'P0001', null, 'unverified statutory rules block approval');

select tests.login('platform');
select lives_ok($$ select public.verify_statutory_rule(id, 'A. Accountant (CA)', '2026-11-20', 'Checked against notifications')
  from public.statutory_rules where company_id is null $$, 'a platform admin records the accountant''s verification');
select throws_ok($$ update public.statutory_rules set values = '{"max_excluded_share": 0.6}' where type = 'wage_rule' $$, '42501', null,
  'a verified rule cannot change');

select tests.login('a_admin');
update public.payroll_settings set require_second_approver = true where company_id = tests.id('a');
select throws_ok($$ select public.approve_payroll_run((select oct from r)) $$, '42501', null,
  'with second approval on, the person who computed cannot approve');
select tests.login('a_admin2');
select lives_ok($$ select public.approve_payroll_run((select oct from r)) $$, 'another admin approves');
select is(pg_temp.locked('2026-10-01'), true, 'approval locks the month');
select throws_ok($$ select public.confirm_absence(tests.id('e_a_member'), '2026-10-20', 1, 'No show') $$, 'P0001', null,
  'the locked month refuses absences');
select throws_ok($$ select public.adjust_leave_balance(tests.id('e_a_member'), (select id from public.leave_types where company_id = tests.id('a') and code = 'CL'), 2026, 1, 'test') $$,
  'P0001', null, 'and leave changes dated in it');
select throws_ok($$ select pg_temp.struct('e_a_member', '2025-01-01', 1, 1, 1) $$, '42501', null,
  'a structure used by an approved payroll cannot change');
select throws_ok($$ select public.add_payroll_adjustment(tests.id('e_a_member'), '2026-10-01', 'Arrears', 'earning', 1000, true, 'Late') $$,
  'P0001', null, 'corrections after approval go into a later month');

-------------------------------------------------------------------------------
-- Payslips: employees see their own, once paid.
-------------------------------------------------------------------------------
select tests.login('a_member');
select is((select count(*)::int from public.payroll_items), 0, 'an approved but unpaid payslip is not visible yet');
select tests.login('a_admin2');
select lives_ok($$ select public.reopen_payroll_run((select oct from r), 'Wrong bank file') $$, 'an approved, unpaid run can be reopened with a reason');
select is(pg_temp.locked('2026-10-01'), false, 'reopening releases the month');
select lives_ok($$ select public.approve_payroll_run((select oct from r)) $$, 'approved again');
select lives_ok($$ select public.mark_payroll_paid((select oct from r), '2026-11-01') $$, 'marked paid');
select tests.login('a_member');
select is((select count(*)::int from public.payroll_items where employee_id = tests.id('e_a_member')), 1, 'a member sees their own payslip once paid');
select is((select count(*)::int from public.payroll_lines), 2, 'with its lines');
select tests.login('a_manager');
select is((select count(*)::int from public.payroll_items), 0, 'a manager cannot see their report''s payslip');
select tests.login('a_admin2');
select lives_ok($$ select public.lock_payroll_run((select oct from r)) $$, 'locked');

-------------------------------------------------------------------------------
-- A locked run cannot change, even for trusted code.
-------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.compute((select oct from r)) $$, 'P0001', null, 'a locked run cannot be recomputed');
select throws_ok($$ select public.reopen_payroll_run((select oct from r), 'Changed my mind') $$, 'P0001', null, 'nor reopened');
select tests.logout();
select throws_ok($$ update public.payroll_items set net = 1 where run_id = (select oct from r) $$, '42501', null,
  'its payslips cannot be edited even by the service');

-------------------------------------------------------------------------------
-- ESI coverage stays for the contribution period; a negative net blocks approval.
-------------------------------------------------------------------------------
select is((select covered from public.esi_coverage where employee_id = tests.id('e_a_member') and period_start = '2026-10-01'), true,
  'coverage was decided for October-March');
select tests.login('a_admin');
select lives_ok($$ select pg_temp.struct('e_a_member', '2026-11-01', 25000, 10000, 15000) $$, 'a raise from November');
create temp table r2 as select public.create_payroll_run(tests.id('a'), '2026-11-01') as nov;
grant select on r2 to authenticated;
select is((public.payroll_inputs((select nov from r2)) -> 'employees' -> 2 -> 'esi_covered')::boolean, true,
  'November keeps ESI coverage despite the raise');
update public.payroll_settings set require_second_approver = false where company_id = tests.id('a');
select lives_ok($$ select pg_temp.compute((select nov from r2), -319) $$, 'November computed with a negative net');
select lives_ok($$ select public.review_payroll_run((select nov from r2)) $$, 'and reviewed');
select throws_ok($$ select public.approve_payroll_run((select nov from r2)) $$, 'P0001', 'A payslip has a negative net pay; correct it first',
  'a negative net blocks approval');

-- Code on Wages s.18(3): deductions in a wage period may not exceed half of the wages (15,000 here).
select lives_ok($$ select pg_temp.compute((select nov from r2), 20000) $$, 'recomputed with 10,000 of deductions');
select lives_ok($$ select public.review_payroll_run((select nov from r2)) $$, 'reviewed again');
select throws_like($$ select public.approve_payroll_run((select nov from r2)) $$, '%more than half of the wages%',
  'deductions above half of the wages block approval');

select * from finish();
rollback;
