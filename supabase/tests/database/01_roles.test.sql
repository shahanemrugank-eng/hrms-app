-- Roles: a member cannot change their own role; only admins manage memberships.
begin;
\ir ../helpers/setup.psql
select plan(10);

select tests.login('a_member');
update public.memberships set role = 'admin' where id = tests.id('m_a_member');
select tests.logout();
select is((select role::text from public.memberships where id = tests.id('m_a_member')), 'member',
  'a member cannot promote themselves');

select tests.login('a_manager');
update public.memberships set role = 'admin' where id = tests.id('m_a_manager');
update public.memberships set status = 'inactive' where id = tests.id('m_a_member');
select tests.logout();
select is((select role::text from public.memberships where id = tests.id('m_a_manager')), 'manager',
  'a manager cannot promote themselves');
select is((select status::text from public.memberships where id = tests.id('m_a_member')), 'active',
  'a manager cannot deactivate a member');

select tests.login('a_member');
select is((select count(*) from public.memberships)::int, 1, 'a member reads only their own membership');

select tests.login('a_admin');
update public.memberships set role = 'manager' where id = tests.id('m_a_member');
select tests.logout();
select is((select role::text from public.memberships where id = tests.id('m_a_member')), 'manager',
  'an admin can change a role');

select tests.login('a_admin');
select throws_ok(
  $$ update public.memberships set company_id = tests.id('b') where id = tests.id('m_a_member') $$,
  '42501', null, 'nobody can move a membership to another company');
select throws_ok(
  $$ delete from public.memberships where id = tests.id('m_a_member') $$,
  '42501', null, 'memberships cannot be deleted by the app');
select throws_ok(
  $$ update public.companies set slug = 'renamed' where id = tests.id('a') $$,
  '42501', null, 'the company slug cannot be changed by the app');
select lives_ok(
  $$ update public.companies set name = 'Test A Ltd', timezone = 'Asia/Dubai' where id = tests.id('a') $$,
  'an admin can update their company settings');

select tests.login('a_member');
update public.companies set name = 'Hacked' where id = tests.id('a');
select tests.logout();
select is((select name from public.companies where id = tests.id('a')), 'Test A Ltd',
  'a member cannot update company settings');

select * from finish();
rollback;
