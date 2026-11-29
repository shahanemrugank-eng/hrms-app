-- audit_log cannot be updated or deleted by the app. Changes are logged in the same transaction.
begin;
\ir ../helpers/setup.psql
select plan(11);

select tests.login('a_admin');
update public.memberships set role = 'manager' where id = tests.id('m_a_member');
select is(
  (select count(*) from public.audit_log
   where action = 'memberships.update' and entity_id = tests.id('m_a_member')::text
     and actor_id = tests.id('a_admin') and before ->> 'role' = 'member' and after ->> 'role' = 'manager')::int,
  1, 'a role change is logged with before, after and actor');
select ok((select count(*) from public.audit_log where company_id = tests.id('a')) > 0, 'an admin reads their company log');
select is((select count(*) from public.audit_log where company_id is distinct from tests.id('a'))::int, 0,
  'an admin reads no other log');

select throws_ok($$ insert into public.audit_log (company_id, action, entity) values (tests.id('a'), 'x.y', 'x') $$,
  '42501', null, 'the app cannot insert audit rows directly');
select throws_ok($$ update public.audit_log set action = 'tampered' where company_id = tests.id('a') $$,
  '42501', null, 'the app cannot update audit rows');
select throws_ok($$ delete from public.audit_log where company_id = tests.id('a') $$,
  '42501', null, 'the app cannot delete audit rows');
select tests.logout();

-- Not even the service role.
set local role service_role;
select throws_ok($$ update public.audit_log set action = 'tampered' $$, '42501', null, 'service role cannot update');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'service role cannot delete');
reset role;

select tests.login('a_member');
select is((select count(*) from public.audit_log)::int, 0, 'members read no audit log');

select tests.login('platform');
select ok((select bool_and(company_id is null) from public.audit_log), 'platform admins read platform events only');
select lives_ok($$ select public.record_audit_event(null, 'platform.test_event', 'companies') $$,
  'platform admins can record platform events');

select * from finish();
rollback;
