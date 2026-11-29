-- A company always keeps at least one active admin.
begin;
\ir ../helpers/setup.psql
select plan(6);

select tests.login('b_admin');
select throws_ok(
  $$ update public.memberships set role = 'member' where id = tests.id('m_b_admin') $$,
  '23514', 'A company must keep at least one active admin', 'the last admin cannot be demoted');
select throws_ok(
  $$ update public.memberships set status = 'inactive' where id = tests.id('m_b_admin') $$,
  '23514', 'A company must keep at least one active admin', 'the last admin cannot be deactivated');

-- Not even trusted server code can break the rule.
select tests.logout();
select throws_ok(
  $$ update public.memberships set status = 'inactive' where id = tests.id('m_b_admin') $$,
  '23514', null, 'the rule holds for the service role too');

-- With two admins, one can step down; then the other is the last.
select tests.login('a_admin');
select lives_ok(
  $$ update public.memberships set role = 'manager' where id = tests.id('m_a_admin2') $$,
  'one of two admins can be demoted');
select throws_ok(
  $$ update public.memberships set status = 'inactive' where id = tests.id('m_a_admin') $$,
  '23514', null, 'the remaining admin cannot then deactivate themselves');

select tests.logout();
select is(
  (select count(*) from public.memberships
   where company_id = tests.id('a') and role = 'admin' and status = 'active')::int, 1,
  'company A still has exactly one active admin');

select * from finish();
rollback;
