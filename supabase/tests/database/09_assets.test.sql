-- Module 09: assets. Assignment, acknowledgement, return and wipe, recovery, requests, import, visibility.
begin;
\ir ../helpers/setup.psql
select plan(44);

create function tests.cat(p_company uuid, p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.asset_categories where company_id = p_company and code = p_code;
$$;
create function tests.asset_status(p_asset uuid) returns text
language sql stable security definer set search_path = '' as $$
  select status from public.assets where id = p_asset;
$$;
create function tests.open_assignment(p_asset uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.asset_assignments where asset_id = p_asset and returned_on is null;
$$;
create function tests.today(p_company uuid) returns date
language sql stable security definer set search_path = '' as $$ select private.company_today(p_company) $$;
grant execute on all functions in schema tests to authenticated;

-- Defaults: every company gets settings and the seeded categories.
select is((select count(*)::int from public.asset_categories where company_id = tests.id('a')), 11, 'categories are seeded');
select ok((select wipe_on_return from public.asset_categories where id = tests.cat(tests.id('a'), 'laptop')),
  'laptops are wiped on return');

-- An admin adds assets. Status always starts in stock, and a laptop needs a serial number.
select tests.login('a_admin');
select throws_ok($$ insert into public.assets (company_id, tag, category_id, name) values
  (tests.id('a'), 'LT-9', tests.cat(tests.id('a'), 'laptop'), 'No serial') $$, '23514', null, 'a laptop needs a serial');
with x as (insert into public.assets (company_id, tag, category_id, name, serial_no)
  values (tests.id('a'), 'lt-001', tests.cat(tests.id('a'), 'laptop'), 'MacBook Air', 'C02X1') returning id)
insert into tests.ids select 'lt1', id from x;
with x as (insert into public.assets (company_id, tag, category_id, name, serial_no)
  values (tests.id('a'), 'MON-001', tests.cat(tests.id('a'), 'monitor'), 'Dell 24', 'CN-77') returning id)
insert into tests.ids select 'mon1', id from x;
select is((select tag from public.assets where id = tests.id('lt1')), 'LT-001', 'tags are stored upper case');
select is(tests.asset_status(tests.id('lt1')), 'in_stock', 'a new asset is in stock');
select is((select kind from public.asset_events where asset_id = tests.id('lt1')), 'purchased', 'adding writes a purchased event');
select throws_ok($$ update public.assets set status = 'retired' where id = tests.id('lt1') $$, '42501', null,
  'status cannot be edited by hand');
insert into public.asset_financials (asset_id, company_id, cost, vendor) values (tests.id('lt1'), tests.id('a'), 95000, 'Apple');

-- Assignment: one open assignment per asset.
select lives_ok($$ insert into tests.ids select 'asg1', public.assign_asset(tests.id('lt1'), tests.id('e_a_member')) $$,
  'admin assigns the laptop');
select is(tests.asset_status(tests.id('lt1')), 'assigned', 'assigned laptop shows as assigned');
select throws_ok($$ select public.assign_asset(tests.id('lt1'), tests.id('e_a_manager')) $$, 'P0001', null,
  'an assigned asset cannot be assigned again');
select tests.logout();
select throws_ok($$ insert into public.asset_assignments (company_id, asset_id, employee_id, assigned_on)
  values (tests.id('a'), tests.id('lt1'), tests.id('e_a_manager'), current_date) $$, '23505', null,
  'the database itself refuses a second open assignment (concurrent assign calls)');

-- Recovery needs an acknowledged hand-over.
select tests.login('a_admin');
select throws_ok($$ select public.propose_asset_recovery(tests.id('asg1'), 'damage', 10000, 5000, 'Repair quote') $$,
  'P0001', 'The employee never confirmed receiving this asset, so nothing can be recovered from them',
  'recovery is refused before the employee acknowledged the asset');

-- What each role sees.
select tests.login('a_member');
select is((select count(*)::int from public.assets), 1, 'a member sees only their own asset');
select is((select count(*)::int from public.asset_financials), 0, 'a member sees no cost');
select throws_ok($$ select public.assign_asset(tests.id('mon1'), tests.id('e_a_member')) $$, '42501', null,
  'a member cannot assign');
select lives_ok($$ select public.acknowledge_asset(tests.id('asg1')) $$, 'the member acknowledges receipt');
select isnt((select acknowledged_at from public.asset_assignments where id = tests.id('asg1')), null, 'receipt is time-stamped');

select tests.login('a_manager');
select is((select count(*)::int from public.assets where id = tests.id('lt1')), 1, 'a manager sees the team''s assigned asset');
select is((select count(*)::int from public.assets where id = tests.id('mon1')), 0, 'a manager does not see stock');
select is((select count(*)::int from public.asset_financials), 0, 'a manager sees no cost');
select is((select count(*)::int from public.asset_events), 0, 'a manager does not see the asset history');

select tests.login('platform');
select is((select count(*)::int from public.assets where company_id = tests.id('b')), 1, 'support can read the register');
select throws_ok($$ select public.record_asset_event(tests.id('asset_b'), 'damaged') $$, '42501', null, 'support is read-only');

-- Recovery: amount capped at the loss, a response window, then a decision.
select tests.login('a_admin');
select throws_ok($$ select public.propose_asset_recovery(tests.id('asg1'), 'damage', 10000, 12000, 'Repair quote') $$,
  'P0001', 'The amount to recover cannot be more than the loss', 'recovery above the stated loss is refused');
select lives_ok($$ insert into tests.ids select 'rec1', public.propose_asset_recovery(tests.id('asg1'), 'damage', 10000, 6000,
  'Repair quote from the service centre') $$, 'admin proposes a recovery');
select is((select respond_by from public.asset_recoveries where id = tests.id('rec1')),
  tests.today(tests.id('a')) + 7, 'the employee has 7 days to respond');
select throws_ok($$ select public.decide_asset_recovery(tests.id('rec1'), 'recover', null, date_trunc('month', current_date + 40)::date) $$,
  'P0001', null, 'recovery cannot be decided while the response window is open');
select tests.login('a_member');
select is((select amount from public.asset_recoveries where id = tests.id('rec1')), 6000.00::numeric, 'the employee sees the proposal');
select lives_ok($$ select public.respond_asset_recovery(tests.id('rec1'), 'The screen cracked in transit, not my fault') $$,
  'the employee responds');
select tests.login('a_admin');
select lives_ok($$ select public.decide_asset_recovery(tests.id('rec1'), 'recover', 'Partly accepted',
  date_trunc('month', current_date + 40)::date) $$, 'after a response the admin may decide');
select is((select a.amount from public.payroll_adjustments a join public.asset_recoveries r on r.payroll_adjustment_id = a.id
  where r.id = tests.id('rec1') and a.side = 'deduction'), 6000.00::numeric, 'the recovery becomes a payroll deduction');

-- Return: a laptop that was not wiped cannot go back to stock.
select is(public.return_asset(tests.id('asg1'), tests.today(tests.id('a')), 'good', false, null), 'in_repair',
  'a laptop returned without a wipe is held back');
select throws_ok($$ select public.record_asset_event(tests.id('lt1'), 'repair_in') $$, 'P0001',
  'Confirm the data wipe before this device goes back to stock', 'it cannot be put in stock before the wipe');
select lives_ok($$ select public.record_asset_event(tests.id('lt1'), 'wiped', 'Wiped with MDM') $$, 'admin confirms the wipe');
select is(tests.asset_status(tests.id('lt1')), 'in_stock', 'after the wipe the laptop is in stock');
select throws_ok($$ select public.acknowledge_asset(tests.id('asg1')) $$, '42501', null, 'admin cannot acknowledge for someone');

-- Requests go to the approver, who cannot be the requester.
select tests.login('a_member');
select lives_ok($$ insert into tests.ids select 'req1', public.request_asset(tests.id('a'), tests.cat(tests.id('a'), 'headset'), 'Calls with clients') $$,
  'a member requests a headset');
select tests.login('a_manager');
select lives_ok($$ select public.decide_asset_request(tests.id('req1'), true, null) $$, 'the manager approves it');
select tests.login('a_admin');
select throws_ok($$ select public.assign_asset(tests.id('mon1'), tests.id('e_a_manager'), null, null, tests.id('req1')) $$,
  'P0001', 'That request cannot be fulfilled', 'a request is fulfilled only for its requester');

-- Never deleted; retired assets keep their history.
select throws_ok($$ delete from public.assets where id = tests.id('mon1') $$, '42501', null, 'assets cannot be deleted');
select lives_ok($$ select public.record_asset_event(tests.id('mon1'), 'retired', 'Dead pixels', null, null, 'scrapped') $$,
  'admin retires the monitor');
select is((select count(*)::int from public.asset_events where asset_id = tests.id('mon1')), 2, 'a retired asset keeps its events');

-- Import: a bad row imports nothing.
select is((select count(*)::int from public.import_assets(tests.id('a'), '[
  {"tag": "HS-1", "category": "headset", "name": "Jabra"},
  {"tag": "HS-2", "category": "spaceship", "name": "Nope", "cost": "abc"}]'::jsonb, true)), 2,
  'the bad row is reported field by field');
select is((select count(*)::int from public.assets where tag in ('HS-1', 'HS-2')), 0, 'a bad row imports nothing');

select * from finish();
rollback;
