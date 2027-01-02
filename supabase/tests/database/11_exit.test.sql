-- Module 11: exit. Resignation and acceptance, one open separation, the checklist and its automatic tasks, the
-- settlement (hash, negative net, approval, final-month lock, encashment debit once), payment and closing, the
-- exit-day job, visibility, erasure and exit letters.
begin;
\ir ../helpers/setup.psql
select plan(73);

-- A fixed "today" (Wednesday 10 March 2027) so dates, notice and due dates are exact.
create or replace function private.company_today(p_company_id uuid) returns date
language sql stable set search_path = '' as $$ select date '2027-03-10' $$;

create function tests.sep_of(p_key text) returns public.separations
language sql stable security definer set search_path = '' as $$ select * from public.separations where id = tests.id(p_key) $$;
create function tests.fnf_of(p_key text) returns public.fnf_statements
language sql stable security definer set search_path = '' as $$
  select * from public.fnf_statements where separation_id = tests.id(p_key) $$;
create function tests.open_tasks(p_key text) returns text
language sql stable security definer set search_path = '' as $$
  select string_agg(title, ', ' order by sort) from public.exit_tasks where separation_id = tests.id(p_key) and status = 'pending' $$;
create function tests.save_fnf(p_net numeric) returns void
language plpgsql set search_path = '' as $$
declare v jsonb := public.fnf_compute_inputs((tests.fnf_of('sep2')).id);
begin
  perform public.save_fnf_compute((tests.fnf_of('sep2')).id, v ->> 'hash',
    jsonb_build_array(jsonb_build_object('code', 'LEAVE_ENC', 'label', 'Leave encashment', 'side', 'earning', 'amount', 11538, 'basis', '10 days')),
    jsonb_build_object('gross_earnings', 11538, 'reimbursements', 2500, 'total_deductions', 14038 - p_net, 'recover_separately', 0,
                       'net', p_net, 'salary_included', true),
    jsonb_build_object('encashed', (select jsonb_agg(jsonb_build_object('leave_type_id', x ->> 'leave_type_id', 'days', x ->> 'days'))
                                    from jsonb_array_elements(v -> 'inputs' -> 'leave') x)));
end;
$$;
grant execute on all functions in schema tests to authenticated;

-- Setup as the database owner: notice period, an encashable EL balance of 10 days, an asset, an advance, a claim,
-- a holiday on the first working day after the last day.
update public.employees set notice_days = 30 where id = tests.id('e_a_member');
insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, note)
select tests.id('a'), tests.id('e_a_member'), t.id, private.leave_year_of(tests.id('a'), date '2027-03-31'), 10, 'adjustment', 'Test balance'
from public.leave_types t where t.company_id = tests.id('a') and t.code = 'EL';
update public.leave_types set encash_on_exit = true where company_id = tests.id('a') and code = 'EL';
insert into public.holidays (company_id, date, name) values (tests.id('a'), '2027-04-01', 'Test holiday');
with a as (
  insert into public.assets (company_id, tag, category_id, name, serial_no, status, condition)
  values (tests.id('a'), 'A-LT-900', (select id from public.asset_categories where company_id = tests.id('a') and code = 'laptop'),
          'Latitude 5440', 'SN-900', 'in_stock', 'good')
  returning id
)
insert into tests.ids select 'asset_x', id from a;
with t as (
  insert into public.travel_requests (company_id, employee_id, purpose, from_city, to_city, depart_on, return_on, mode,
                                      advance_requested, status, approver_id)
  values (tests.id('a'), tests.id('e_a_member'), 'Pune visit', 'Mumbai', 'Pune', '2027-03-01', '2027-03-02', 'rail', 3000,
          'approved', tests.id('m_a_manager'))
  returning id
)
insert into public.advances (company_id, employee_id, travel_request_id, amount, issued_on)
select tests.id('a'), tests.id('e_a_member'), id, 3000, '2027-02-27' from t;
with c as (
  insert into public.expense_claims (company_id, employee_id, title, status, total, approver_id, submitted_at)
  values (tests.id('a'), tests.id('e_a_member'), 'Pune visit', 'submitted', 2500, tests.id('m_a_manager'), now())
  returning id
)
insert into tests.ids select 'claim_x', id from c;
insert into public.expense_lines (company_id, claim_id, spent_on, category_id, description, city, city_tier, amount)
values (tests.id('a'), tests.id('claim_x'), '2027-03-01',
        (select id from public.expense_categories where company_id = tests.id('a') and code = 'rail'), 'Train', 'Pune', 1, 2500);

select tests.login('a_admin');
select public.assign_asset(tests.id('asset_x'), tests.id('e_a_member'));

-------------------------------------------------------------------------------
-- Resign, withdraw, one open separation, acceptance
-------------------------------------------------------------------------------
select tests.login('a_member');
insert into tests.ids select 'sep1', public.submit_resignation(tests.id('a'), '2027-04-15', 'better_opportunity', 'A new role');
select is((tests.sep_of('sep1')).approver_id, tests.id('m_a_manager'), 'a resignation goes to the manager');
select throws_like($$ select public.submit_resignation(tests.id('a'), '2027-04-20', 'personal') $$, '%already have an open resignation%',
  'only one open resignation per person');
select tests.logout();
select throws_ok($$ insert into public.separations (company_id, employee_id, type, submitted_on, reason_category, notice_days,
  requested_last_day) values (tests.id('a'), tests.id('e_a_member'), 'resignation', '2027-03-10', 'personal', 30, '2027-04-09') $$,
  '23505', null, 'the database refuses a second open separation even from a concurrent insert');
select tests.login('a_member');
select throws_ok($$ select public.accept_separation(tests.id('sep1'), '2027-04-15') $$, '42501', null,
  'nobody accepts their own resignation');
select lives_ok($$ select public.withdraw_separation(tests.id('sep1')) $$, 'a resignation can be withdrawn before acceptance');
insert into tests.ids select 'sep2', public.submit_resignation(tests.id('a'), '2027-04-09', 'better_opportunity');
select throws_ok($$ insert into public.separations (company_id, employee_id, type, submitted_on, reason_category, notice_days,
  requested_last_day) values (tests.id('a'), tests.id('e_a_member'), 'resignation', '2027-03-10', 'personal', 30, '2027-04-09') $$,
  '42501', null, 'separations cannot be written directly');

select tests.login('a_manager');
select is((select count(*)::int from public.separations where id = tests.id('sep2')), 1, 'the manager sees the report''s resignation');
select throws_like($$ select public.accept_separation(tests.id('sep2'), '2027-03-31', 'waive', 'Fine') $$, '%Only an admin can waive%',
  'a manager cannot waive a notice shortfall');
select lives_ok($$ select public.accept_separation(tests.id('sep2'), '2027-03-31') $$, 'the manager accepts with an earlier last day');
select is((tests.sep_of('sep2')).notice_shortfall_days, 9, 'shortfall: 30 days of notice, 21 served (10 to 31 March)');
select is((tests.sep_of('sep2')).shortfall_action, 'recover', 'the shortfall is recovered by default');
select tests.login('a_member');
select throws_like($$ select public.withdraw_separation(tests.id('sep2')) $$, '%only be cancelled by HR%',
  'after acceptance the employee cannot withdraw');
select tests.logout();
select is((select exit_date from public.employees where id = tests.id('e_a_member')), null::date, 'the exit date waits for the last day');
select is((select count(*)::int from jsonb_array_elements(private.payroll_inputs_core(tests.id('a'), '2027-04-01', null, 'regular')
           -> 'employees') e where e ->> 'employee_id' = tests.id('e_a_member')::text), 0,
  'payroll already stops at the agreed last day: April leaves them out before the exit-day job runs');
select is((select count(*)::int from jsonb_array_elements(private.payroll_inputs_core(tests.id('a'), '2027-04-01', null, 'regular')
           -> 'employees') e where e ->> 'employee_id' = tests.id('e_a_manager')::text), 1, 'others are still paid in April');
select is((select count(*)::int from public.exit_tasks where separation_id = tests.id('sep2')), 9, 'the checklist is copied');
select is((tests.fnf_of('sep2')).wages_due_date, date '2027-04-05',
  'wages are due 2 working days after Wed 31 March: not the holiday on Thu 1 April or the weekend, so Fri 2 and Mon 5');
select is((tests.fnf_of('sep2')).other_due_date, date '2027-04-30', 'other dues: 30 days');

select tests.login('b_admin');
select is((select count(*)::int from public.separations where company_id = tests.id('a')), 0, 'company B sees none of A''s separations');
select tests.login('a_admin');
select throws_ok($$ select public.record_separation(tests.id('e_a_admin'), 'termination', '2027-03-10', '2027-03-31', 'other') $$,
  '42501', null, 'an admin cannot record their own exit');
select throws_like($$ select public.record_separation(tests.id('e_a_member'), 'termination', '2027-03-10', '2027-03-31', 'other') $$,
  '%already has an open separation%', 'one open separation, also for admin-recorded ones');

-------------------------------------------------------------------------------
-- Checklist: automatic tasks
-------------------------------------------------------------------------------
select public.update_exit_task(t.id, 'done') from public.exit_tasks t
where t.separation_id = tests.id('sep2') and t.auto is null and t.required;
select throws_like($$ select public.update_exit_task((select id from public.exit_tasks where separation_id = tests.id('sep2') and auto = 'assets'), 'done') $$,
  '%closes itself%', 'automatic tasks cannot be ticked by hand');
select throws_like($$ select public.complete_clearance(tests.id('sep2')) $$, '%asset(s) not returned%',
  'clearance is refused with an asset still assigned');
select throws_like($$ select public.complete_clearance(tests.id('sep2')) $$, '%claim(s) not decided%', '... with a claim not decided');
select throws_like($$ select public.complete_clearance(tests.id('sep2')) $$, '%advance(s) open%', '... and with an advance open');
select public.return_asset((select id from public.asset_assignments where asset_id = tests.id('asset_x') and returned_on is null),
  '2027-03-10', 'good', true);
select tests.login('a_manager');
select public.decide_expense_claim(tests.id('claim_x'), true);
select tests.login('a_admin');
select public.refresh_exit_tasks(tests.id('sep2'));
select is(tests.open_tasks('sep2'), 'Settle advances and expense claims, Exit interview',
  'the asset task closed itself; the expenses task waits for the settlement');

-------------------------------------------------------------------------------
-- Visibility before approval
-------------------------------------------------------------------------------
select public.save_exit_interview(tests.id('sep2'), '{"reason": "Growth", "would_return": "yes"}', '2027-03-29');
select tests.login('a_manager');
select is((select count(*)::int from public.exit_interviews), 0, 'the manager cannot read exit interviews');
select is((select count(*)::int from public.fnf_statements where separation_id = tests.id('sep2')), 0, 'nor the settlement');
select is((select array_agg(distinct owner order by owner) from public.exit_tasks where separation_id = tests.id('sep2')),
  array['employee', 'manager'], 'the manager sees the manager''s and the leaver''s tasks');
select tests.login('a_member');
select is((select count(*)::int from public.fnf_statements), 0, 'the leaver does not see the settlement before approval');
select is((select array_agg(distinct owner) from public.exit_tasks where separation_id = tests.id('sep2')), array['employee'],
  'the leaver sees their own tasks');
select tests.login('platform');
select is((select count(*)::int from public.separations where id = tests.id('sep_b')), 1, 'support reads company B''s separations');
select throws_ok($$ select public.complete_clearance(tests.id('sep_b')) $$, '42501', null, 'but cannot act on them');

-------------------------------------------------------------------------------
-- The settlement
-------------------------------------------------------------------------------
select tests.login('a_admin');
select ok(public.fnf_compute_inputs((tests.fnf_of('sep2')).id) ->> 'hash' is not null, 'inputs come with a hash');
select is((select (x ->> 'days')::numeric from jsonb_array_elements(public.fnf_inputs((tests.fnf_of('sep2')).id) -> 'leave') x
           where x ->> 'code' = 'EL'), 10.0, 'the encashable EL balance is an input');
select is((select jsonb_agg(x ->> 'amount') from jsonb_array_elements(public.fnf_inputs((tests.fnf_of('sep2')).id) -> 'advances') x),
  '["3000.00"]'::jsonb, 'so is the open advance');
select is((select jsonb_agg(x ->> 'amount') from jsonb_array_elements(public.fnf_inputs((tests.fnf_of('sep2')).id) -> 'reimbursements') x),
  '["2500.00"]'::jsonb, 'and the approved claim not yet paid');
select is(jsonb_array_length(public.fnf_inputs((tests.fnf_of('sep2')).id) -> 'payroll' -> 'employees'), 1,
  'the final month''s payroll inputs are for this person only');
select is(public.fnf_inputs((tests.fnf_of('sep2')).id) -> 'payroll' -> 'employees' -> 0 ->> 'eligible_to', '2027-03-31',
  'up to the last day');


select throws_like($$ select public.save_fnf_compute((tests.fnf_of('sep2')).id, 'not-the-hash', '[]', '{}', '{}') $$, '%calculate again%',
  'a result calculated from other inputs is refused');
select tests.save_fnf(-100);
select public.review_fnf((tests.fnf_of('sep2')).id);
select throws_like($$ select public.approve_fnf((tests.fnf_of('sep2')).id) $$, '%net settlement is negative%', 'a negative net blocks approval');
select tests.save_fnf(9000);
select public.review_fnf((tests.fnf_of('sep2')).id);
select public.add_fnf_item((tests.fnf_of('sep2')).id, 'Notice buy-out agreed', 'earning', 500, 'Agreed with the manager');
select is((tests.fnf_of('sep2')).status, 'draft', 'a new item sends the settlement back to draft');
select throws_like($$ select public.approve_fnf((tests.fnf_of('sep2')).id) $$, '%Review the settlement%', 'so it must be calculated again');
select tests.save_fnf(9500);
select public.review_fnf((tests.fnf_of('sep2')).id);
select lives_ok($$ select public.approve_fnf((tests.fnf_of('sep2')).id) $$, 'the admin approves the settlement');
select is((select locked_through from public.employee_payroll_locks where employee_id = tests.id('e_a_member')), date '2027-03-31',
  'the final month is frozen for that person');
select is((select count(*)::int from public.leave_ledger where employee_id = tests.id('e_a_member') and kind = 'encashment'), 1,
  'one leave encashment debit is written');
select is((select delta from public.leave_ledger where employee_id = tests.id('e_a_member') and kind = 'encashment'), -10.0, 'for the 10 days');
select throws_like($$ select public.approve_fnf((tests.fnf_of('sep2')).id) $$, '%Review the settlement%', 'it cannot be approved twice');
select is((select count(*)::int from public.leave_ledger where employee_id = tests.id('e_a_member') and kind = 'encashment'), 1,
  'still one debit');
select throws_like($$ select public.add_payroll_adjustment(tests.id('e_a_member'), '2027-03-01', 'Late bonus', 'earning', 100, false, 'Test') $$,
  '%nothing up to 31 Mar 2027 can change%', 'nothing can be added to the frozen month');
select is((select row(status, reimbursed_via)::text from public.expense_claims where id = tests.id('claim_x')),
  '(reimbursed,final_settlement)', 'the claim is paid by the settlement');
select is((select status from public.advances where employee_id = tests.id('e_a_member')), 'recovered', 'the advance is recovered by it');
insert into tests.ids select 'run_mar', public.create_payroll_run(tests.id('a'), '2027-03-01');
select is((select count(*)::int from jsonb_array_elements(public.payroll_inputs(tests.id('run_mar')) -> 'employees') e
           where e ->> 'employee_id' = tests.id('e_a_member')::text), 0, 'March payroll leaves out the settled person');

select tests.login('a_member');
select is((select count(*)::int from public.fnf_statements), 1, 'the leaver sees the settlement once approved');
select is((select count(*)::int from public.fnf_lines), 1, 'with its lines');
select tests.login('a_manager');
select is((select count(*)::int from public.fnf_lines), 0, 'the manager still cannot');

-------------------------------------------------------------------------------
-- Pay, clear, close
-------------------------------------------------------------------------------
select tests.login('a_admin');
select throws_like($$ select public.mark_fnf_paid((tests.fnf_of('sep2')).id, 'all', '2027-04-02', 'UTR123') $$, '%clearance first%',
  'the full payment waits for clearance');
select lives_ok($$ select public.mark_fnf_paid((tests.fnf_of('sep2')).id, 'wages', '2027-04-02', 'UTR123') $$,
  'the wages part can be paid first');
select lives_ok($$ select public.complete_clearance(tests.id('sep2')) $$, 'with everything settled, clearance completes');
select public.mark_fnf_paid((tests.fnf_of('sep2')).id, 'all', '2027-04-20', 'UTR456');
select lives_ok($$ select public.close_separation(tests.id('sep2'), true, 'C') $$, 'the separation is closed');
select is((select erase_after from public.retention_holds where employee_id = tests.id('e_a_member')), date '2035-03-31',
  'statutory records are kept 8 years after the last day');

-------------------------------------------------------------------------------
-- The exit-day job
-------------------------------------------------------------------------------
select tests.logout();
create or replace function private.company_today(p_company_id uuid) returns date
language sql stable set search_path = '' as $$ select date '2027-04-01' $$;
select private.run_exit_jobs();
select is((select status::text from public.memberships where id = tests.id('m_a_member')), 'inactive', 'after the last day the membership is deactivated');
select isnt((tests.sep_of('sep2')).exited_at, null, 'and the exit is recorded');
select is((select exit_date from public.employees where id = tests.id('e_a_member')), date '2027-03-31', 'with the exit date');
create temp table audit_before as select count(*) as n from public.audit_log;
select private.run_exit_jobs();
select is((select count(*) from public.audit_log), (select n from audit_before), 'running the job again changes nothing');

-------------------------------------------------------------------------------
-- Erasure
-------------------------------------------------------------------------------
insert into public.emergency_contacts (company_id, employee_id, name, relationship, phone)
values (tests.id('a'), tests.id('e_a_member'), 'Asha Rao', 'Sister', '+91 98200 00000');
insert into public.documents (company_id, employee_id, type, title, storage_path) values
  (tests.id('a'), tests.id('e_a_member'), 'photo', 'Photo', tests.id('a') || '/' || tests.id('e_a_member') || '/photo.jpg'),
  (tests.id('a'), tests.id('e_a_member'), 'payslip', 'Payslip March', tests.id('a') || '/' || tests.id('e_a_member') || '/payslip.pdf');
select tests.login('a_admin');
select throws_like($$ select public.erase_optional_data(tests.id('e_a_member')) $$, '%within its retention period%',
  'nothing is erased before the period ends');
select tests.logout();
update public.retention_holds set optional_erase_after = '2027-03-31' where employee_id = tests.id('e_a_member');
select tests.login('a_admin');
select lives_ok($$ select public.erase_optional_data(tests.id('e_a_member')) $$, 'after it, optional data is erased');
select tests.logout();
select is((select count(*)::int from public.emergency_contacts where employee_id = tests.id('e_a_member') and (name <> 'Erased' or archived_at is null)),
  0, 'emergency contacts are erased');
select is((select array_agg(type order by type) from public.documents where employee_id = tests.id('e_a_member') and archived_at is null
           and type in ('photo', 'payslip')), array['payslip'], 'the photo is removed, the payslip kept');
select is((select row(status, net)::text from public.fnf_statements where employee_id = tests.id('e_a_member')), '(paid,9500.00)',
  'the settlement is kept');
select is((select count(*)::int from public.erasure_log where employee_id = tests.id('e_a_member')), 1, 'the erasure is logged');

-------------------------------------------------------------------------------
-- Letters
-------------------------------------------------------------------------------
select tests.login('a_admin');
select throws_like($$ select public.issue_letter(tests.id('e_a_manager'), 'relieving', 'Relieving letter', tests.id('a') || '/' || tests.id('e_a_manager') || '/r.pdf', 'REL/E2/20270401-1') $$,
  '%Accept the separation%', 'no relieving letter without an accepted separation');
select ok(public.issue_letter(tests.id('e_a_member'), 'relieving', 'Relieving letter', tests.id('a') || '/' || tests.id('e_a_member') || '/r.pdf', 'REL/E3/20270401-1') is not null,
  'a relieving letter is issued for the leaver');

select * from finish();
rollback;
