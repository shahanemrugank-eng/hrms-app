-- Module 10: travel and expense. Limits (grade x tier), mileage and per diem, duplicates, approval and finance
-- check, advances, reimbursement through payroll, visibility.
begin;
\ir ../helpers/setup.psql
select plan(63);

create function tests.ecat(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.expense_categories where company_id = tests.id('a') and code = p_code;
$$;
create function tests.d(p_days_ago int) returns date
language sql stable security definer set search_path = '' as $$
  select private.company_today(tests.id('a')) - p_days_ago;
$$;
create function tests.line_of(p_key text) returns public.expense_lines
language sql stable security definer set search_path = '' as $$
  select * from public.expense_lines where id = tests.id(p_key);
$$;
create function tests.claim_of(p_key text) returns public.expense_claims
language sql stable security definer set search_path = '' as $$
  select * from public.expense_claims where id = tests.id(p_key);
$$;
create function tests.pay_month() returns date
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', private.company_today(tests.id('a')))::date;
$$;
-- A line as JSON, with the keys the app sends.
create function tests.l(p_cat text, p_days_ago int, p_desc text, p_extra jsonb default '{}') returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('category_id', tests.ecat(p_cat), 'spent_on', tests.d(p_days_ago), 'description', p_desc) || p_extra;
$$;
grant execute on all functions in schema tests to authenticated;

-------------------------------------------------------------------------------
-- Defaults and limits. Seeded: hotel 4000 / 3000 / 2000 a night by tier, per diem 1000 / 800 / 600 a day.
-- Added here: hotel for grade M2 5000 any city, 6000 in a tier 1 city.
-------------------------------------------------------------------------------
select is((select count(*)::int from public.expense_categories where company_id = tests.id('a')), 13, 'categories are seeded');
select is(private.city_tier_of(tests.id('a'), ' mumbai '), 1, 'Mumbai is tier 1 (case and spaces ignored)');
select is(private.city_tier_of(tests.id('a'), 'Jaipur'), 2, 'Jaipur is tier 2');
select is(private.city_tier_of(tests.id('a'), 'Alibag'), 3, 'an unlisted city is tier 3');

update public.employees set grade = 'M1' where id = tests.id('e_a_member');
update public.employees set grade = 'M2' where id = tests.id('e_a_manager');
select tests.login('a_admin');
insert into public.expense_limits (company_id, category_id, grade, city_tier, amount, per) values
  (tests.id('a'), tests.ecat('hotel'), 'M2', null, 5000, 'night'),
  (tests.id('a'), tests.ecat('hotel'), 'M2', 1, 6000, 'night');

select tests.login('a_member');
select is((select amount from public.expense_limit_for(tests.ecat('hotel'), 'M1', 1)), 4000.00, 'hotel, M1, tier 1: 4000 (everyone, tier)');
select is((select amount from public.expense_limit_for(tests.ecat('hotel'), 'M2', 1)), 6000.00, 'hotel, M2, tier 1: 6000 (grade and tier)');
select is((select amount from public.expense_limit_for(tests.ecat('hotel'), 'm2', 2)), 5000.00, 'hotel, M2, tier 2: 5000 (grade beats tier)');
select is((select amount from public.expense_limit_for(tests.ecat('hotel'), 'M1', 2)), 3000.00, 'hotel, M1, tier 2: 3000');
select is((select amount from public.expense_limit_for(tests.ecat('hotel'), null, 3)), 2000.00, 'hotel, no grade, tier 3: 2000');
select is((select amount from public.expense_limit_for(tests.ecat('per_diem'), 'M2', 1)), 1000.00, 'per diem, M2, tier 1: 1000');
select is((select count(*)::int from public.expense_limit_for(tests.ecat('air'), 'M1', 1)), 0, 'air has no limit');

-------------------------------------------------------------------------------
-- Lines: amounts and limits
-------------------------------------------------------------------------------
insert into tests.ids select 'c1', public.save_expense_claim(tests.id('a'), null, 'Mumbai client visit');
insert into tests.ids select 'hotel2', public.save_expense_line(tests.id('c1'), null,
  tests.l('hotel', 5, 'Hotel, two nights', '{"city": "Mumbai", "units": 2, "amount": 7500}'));
select is((tests.line_of('hotel2')).limit_amount, 8000.00, 'two nights in Mumbai for M1: limit 8000');
select is((tests.line_of('hotel2')).over_limit, false, '7500 is within it');
select throws_like($$ select public.save_expense_line(tests.id('c1'), null,
  tests.l('hotel', 4, 'Hotel', '{"city": "Mumbai", "amount": 4500}')) $$, '%above the limit of 4000.00%',
  'an over-limit line without a justification is refused');
insert into tests.ids select 'hotel_over', public.save_expense_line(tests.id('c1'), null,
  tests.l('hotel', 4, 'Hotel', '{"city": "Mumbai", "amount": 4500, "justification": "Conference week, no rooms under the limit"}'));
select is((tests.line_of('hotel_over')).over_limit, true, 'with a justification it is saved, marked over the limit');

insert into tests.ids select 'km1', public.save_expense_line(tests.id('c1'), null,
  tests.l('own_vehicle', 5, 'Office to client', '{"km": 123.5, "vehicle": "two_wheeler", "amount": 99999}'));
select is((tests.line_of('km1')).amount, 617.50, 'mileage: 123.5 km x 5 = 617.50, whatever amount is sent');
insert into tests.ids select 'km2', public.save_expense_line(tests.id('c1'), null,
  tests.l('own_vehicle', 5, 'Client to site', '{"km": 40, "vehicle": "car_petrol"}'));
select is((tests.line_of('km2')).amount, 480.00, 'mileage: 40 km x 12 = 480.00');
insert into tests.ids select 'pd1', public.save_expense_line(tests.id('c1'), null,
  tests.l('per_diem', 5, 'Daily allowance', '{"city": "Pune", "units": 3, "amount": 1}'));
select is((tests.line_of('pd1')).amount, 3000.00, 'per diem: 3 days in Pune (tier 1) = 3000.00');
insert into tests.ids select 'pd2', public.save_expense_line(tests.id('c1'), null,
  tests.l('per_diem', 5, 'Daily allowance', '{"city": "Alibag", "units": 2}'));
select is((tests.line_of('pd2')).amount, 1200.00, 'per diem: 2 days in a tier 3 city = 1200.00');
select is((tests.claim_of('c1')).total, 17297.50, 'the claim total is the sum of its lines');

insert into tests.ids select 'ph1', public.save_expense_line(tests.id('c1'), null,
  tests.l('phone_internet', 3, 'Mobile bill', '{"amount": 700}'));
select throws_like($$ select public.save_expense_line(tests.id('c1'), null,
  tests.l('phone_internet', 3, 'Broadband', '{"amount": 400}')) $$, '%above the limit of 300.00%',
  'a monthly limit counts what was already claimed that month (1000 - 700 = 300)');
select public.remove_expense_line(tests.id('ph1'));
select throws_like($$ select public.save_expense_line(tests.id('c1'), null,
  tests.l('meals', 75, 'Old dinner', '{"amount": 300, "city": "Pune"}')) $$, '%older than 60 days%',
  'lines older than the claim window are refused');

-------------------------------------------------------------------------------
-- Receipts and invoices are claimed once
-------------------------------------------------------------------------------
select lives_ok($$ select public.attach_expense_receipt(tests.id('hotel2'), tests.id('a') || '/x/r1.pdf', repeat('a', 64), 'application/pdf') $$,
  'a receipt is attached');
select throws_like($$ select public.attach_expense_receipt(tests.id('hotel_over'), tests.id('a') || '/x/r2.pdf', repeat('a', 64), 'application/pdf') $$,
  '%already been claimed%', 'the same receipt file cannot be attached twice');
select public.attach_expense_receipt(tests.id('hotel_over'), tests.id('a') || '/x/r2.pdf', repeat('c', 64), 'application/pdf');
select ok(public.expense_receipt_claimed(tests.id('a'), repeat('A', 64)), 'a claimed receipt is found by its hash');

select tests.login('a_manager');
insert into tests.ids select 'c2', public.save_expense_claim(tests.id('a'), null, 'Bengaluru visit');
insert into tests.ids select 'inv1', public.save_expense_line(tests.id('c2'), null,
  tests.l('hotel', 2, 'Hotel', '{"city": "Bengaluru", "amount": 5800, "vendor_gstin": "29AAACR5055K1Z5", "invoice_no": "INV-77"}'));
select tests.login('a_member');
insert into tests.ids select 'c3', public.save_expense_claim(tests.id('a'), null, 'Another claim');
select throws_like($$ select public.save_expense_line(tests.id('c3'), null,
  tests.l('hotel', 2, 'Hotel', '{"city": "Bengaluru", "amount": 5800, "vendor_gstin": "29AAACR5055K1Z5", "invoice_no": "inv-77", "justification": "Same hotel"}')) $$,
  '%invoice has already been claimed%', 'the same vendor GSTIN and invoice number cannot be claimed twice, by anyone');
select tests.logout();
select throws_ok($$ insert into public.expense_lines (company_id, claim_id, spent_on, category_id, description, city_tier, amount,
  receipt_path, receipt_hash) values (tests.id('a'), tests.id('c3'), current_date, tests.ecat('meals'), 'Race', 3, 100,
  'x', repeat('a', 64)) $$, '23505', null, 'the database refuses a duplicate even from two concurrent saves');

-------------------------------------------------------------------------------
-- Submit, visibility, approval
-------------------------------------------------------------------------------
select tests.login('a_member');
select throws_ok($$ insert into public.expense_claims (company_id, employee_id, title) values
  (tests.id('a'), tests.id('e_a_member'), 'Direct') $$, '42501', null, 'claims cannot be written directly');
select lives_ok($$ select public.submit_expense_claim(tests.id('c1')) $$, 'the claim is submitted');
select is((tests.claim_of('c1')).approver_id, tests.id('m_a_manager'), 'it goes to the manager');
select throws_ok($$ select public.save_expense_line(tests.id('c1'), null, tests.l('meals', 1, 'Lunch', '{"amount": 200}')) $$,
  'P0001', null, 'a submitted claim cannot be changed');
select throws_ok($$ select public.decide_expense_claim(tests.id('c1'), true) $$, '42501', null, 'you cannot approve your own claim');
select is((select count(*)::int from public.expense_claims where id = tests.id('c2')), 0, 'a member cannot see another person''s claim');
select is((select count(*)::int from public.expense_lines where claim_id = tests.id('c2')), 0, 'nor its lines');

select tests.login('a_manager');
select is((select count(*)::int from public.expense_lines where claim_id = tests.id('c1')), 6, 'the approver sees the claim''s lines');
select is((select count(*)::int from public.expense_claims where id = tests.id('c3')), 0,
  'the approver does not see a claim not sent to them (a draft)');
select throws_like($$ select public.decide_expense_claim(tests.id('c1'), true,
  jsonb_build_array(jsonb_build_object('id', tests.id('km1'), 'approved_amount', 700))) $$, '%more than claimed%',
  'the approved amount cannot exceed the claimed amount');
select throws_like($$ select public.decide_expense_claim(tests.id('c1'), true,
  jsonb_build_array(jsonb_build_object('id', tests.id('hotel_over'), 'approved_amount', 4000))) $$, '%Say why%',
  'reducing an amount needs a note');
select lives_ok($$ select public.decide_expense_claim(tests.id('c1'), true,
  jsonb_build_array(jsonb_build_object('id', tests.id('hotel_over'), 'approved_amount', 4000)), 'Capped at the policy') $$,
  'the approver approves, reducing the over-limit night to the limit');
select is((tests.claim_of('c1')).approved_total, 16797.50, 'approved total = 17297.50 - 500');

select tests.login('outsider');
select is((select count(*)::int from public.expense_claims), 0, 'an outsider sees no claims');
select tests.login('b_admin');
select is((select count(*)::int from public.expense_claims where company_id = tests.id('a')), 0, 'company B sees none of A''s');
select tests.login('platform');
select is((select count(*)::int from public.expense_claims where id = tests.id('claim_b')), 1, 'support can read company B''s claims');
select throws_ok($$ select public.decide_expense_claim(tests.id('claim_b'), true) $$, '42501', null, 'but cannot decide them');

-------------------------------------------------------------------------------
-- Finance check and reimbursement
-------------------------------------------------------------------------------
select tests.login('a_manager');
select public.attach_expense_receipt(tests.id('inv1'), tests.id('a') || '/y/r3.pdf', repeat('d', 64), 'application/pdf');
select public.submit_expense_claim(tests.id('c2'));
select tests.login('a_admin');
update public.expense_settings set require_finance_check = true where company_id = tests.id('a');
select public.decide_expense_claim(tests.id('c2'), true);
select throws_like($$ select public.finance_check_claim(tests.id('c2')) $$, '%someone other than the approver%',
  'with the finance check on, the approver of a claim cannot also check it');
select throws_like($$ select public.reimburse_expense_claim(tests.id('c1'), 'payroll', tests.pay_month()) $$, '%not ready%',
  'an approved claim waits for the finance check');
select lives_ok($$ select public.finance_check_claim(tests.id('c1'), 'Bills match') $$, 'another admin checks it');

select tests.logout();
insert into public.payroll_month_locks (company_id, month, locked_by)
values (tests.id('a'), date_trunc('month', tests.d(40))::date, tests.id('a_admin'));
select tests.login('a_admin');
select throws_ok(format($$ select public.reimburse_expense_claim(tests.id('c1'), 'payroll', %L) $$,
  date_trunc('month', tests.d(40))::date), 'P0001', null, 'reimbursement is refused in a locked payroll month');
select is(public.reimburse_expense_claim(tests.id('c1'), 'payroll', tests.pay_month()), 16797.50,
  'reimbursed through this month''s payroll');
select is((select row(side, amount, counts_as_wage)::text from public.payroll_adjustments where id = (tests.claim_of('c1')).payroll_adjustment_id),
  '(reimbursement,16797.50,f)', 'as a reimbursement: not wages, to the paisa');
insert into tests.ids select 'run_jan', public.create_payroll_run(tests.id('a'), tests.pay_month());
select is((select a ->> 'side' from jsonb_array_elements(public.payroll_inputs(tests.id('run_jan')) -> 'employees') e,
  jsonb_array_elements(e -> 'adjustments') a where e ->> 'employee_id' = tests.id('e_a_member')::text),
  'reimbursement', 'it is an input to that month''s payroll');

-------------------------------------------------------------------------------
-- Advances: over- and under-spent trips (per diem 1000 a day in Pune, 6 days = 6000)
-------------------------------------------------------------------------------
select tests.login('a_member');
insert into tests.ids select 't1', public.request_travel(tests.id('a'), 'Pune plant audit', 'Mumbai', 'Pune',
  tests.d(10), tests.d(5), 'rail', 8000, 5000);
insert into tests.ids select 't2', public.request_travel(tests.id('a'), 'Pune training', 'Mumbai', 'Pune',
  tests.d(20), tests.d(15), 'rail', 8000, 10000);
select throws_ok($$ select public.save_expense_claim(tests.id('a'), null, 'Early', tests.id('t1')) $$, 'P0001', null,
  'a claim can be linked only to an approved trip');
select tests.login('a_manager');
select public.decide_travel_request(tests.id('t1'), true);
select public.decide_travel_request(tests.id('t2'), true);
select tests.login('a_admin');
select public.issue_travel_advance(tests.id('t1'), 5000, tests.d(11));
select public.issue_travel_advance(tests.id('t2'), 10000, tests.d(21));
select throws_like($$ select public.issue_travel_advance(tests.id('t1'), 100, null) $$, '%already issued%', 'one advance per trip');

select tests.login('a_member');
insert into tests.ids select 'c4', public.save_expense_claim(tests.id('a'), null, 'Pune audit', tests.id('t1'));
select public.save_expense_line(tests.id('c4'), null, tests.l('per_diem', 6, 'Daily allowance', '{"city": "Pune", "units": 6}'));
select public.submit_expense_claim(tests.id('c4'));
insert into tests.ids select 'c5', public.save_expense_claim(tests.id('a'), null, 'Pune training', tests.id('t2'));
select public.save_expense_line(tests.id('c5'), null, tests.l('per_diem', 16, 'Daily allowance', '{"city": "Pune", "units": 6}'));
select public.submit_expense_claim(tests.id('c5'));
select tests.login('a_manager');
select public.decide_expense_claim(tests.id('c4'), true);
select public.decide_expense_claim(tests.id('c5'), true);
select tests.login('a_admin');
select public.finance_check_claim(tests.id('c4'));
select public.finance_check_claim(tests.id('c5'));
select is(public.reimburse_expense_claim(tests.id('c4'), 'payroll', tests.pay_month()), 1000.00,
  'overspent: 6000 approved - 5000 advance = 1000 to pay');
select is((select status from public.advances where travel_request_id = tests.id('t1')), 'settled', 'the advance is settled');
select is(public.reimburse_expense_claim(tests.id('c5'), 'payroll', tests.pay_month()), -4000.00,
  'underspent: 6000 approved - 10000 advance = 4000 to recover');
select is((select row(side, amount)::text from public.payroll_adjustments where id = (tests.claim_of('c5')).payroll_adjustment_id),
  '(deduction,4000.00)', 'recovered as a payroll deduction');
select is((select status from public.advances where travel_request_id = tests.id('t2')), 'recovered', 'the advance is recovered');
select is((select status from public.travel_requests where id = tests.id('t1')), 'completed', 'the trip is completed');

-------------------------------------------------------------------------------
-- Window reopening, cancelling, no deletes
-------------------------------------------------------------------------------
select tests.login('a_admin');
select public.reopen_claim_window(tests.id('c3'), 'Bills found late, approved by HR');
select tests.login('a_member');
select lives_ok($$ select public.save_expense_line(tests.id('c3'), null, tests.l('meals', 75, 'Old dinner', '{"amount": 300, "city": "Pune"}')) $$,
  'after an admin reopens the claim, an older line is accepted');
select lives_ok($$ select public.cancel_expense_claim(tests.id('c3')) $$, 'a draft claim can be cancelled');
select tests.login('a_admin');
select throws_ok($$ delete from public.expense_claims where id = tests.id('c1') $$, '42501', null, 'claims cannot be deleted');
select throws_ok($$ select public.reimburse_expense_claim(tests.id('c1'), 'bank', null, 'UTR123') $$, 'P0001', null,
  'a reimbursed claim cannot be paid twice');

select * from finish();
rollback;
