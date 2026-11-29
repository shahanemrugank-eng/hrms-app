-- Super admin reads no company data without a grant; an expired or revoked grant gives nothing.
-- Support access is read-only, at most 72 hours, granted by a company admin.
begin;
\ir ../helpers/setup.psql
select plan(14);

-- Company A has no grant. Platform admins may see the companies row and grant metadata, nothing else.
select tests.login('platform');
select is_empty(
  $$ select tbl from tests.visible_rows(tests.id('a'))
     where n > 0 and tbl not in ('companies', 'support_grants') $$,
  'without a grant a platform admin reads no company data');
select is_empty(
  $$ select 1 from public.profiles where id = tests.id('a_member') $$,
  'without a grant a platform admin reads no profiles');

-- Company B has an active grant (fixture): read-only access.
select ok(public.has_support_access(tests.id('b')), 'active grant gives support access');
select is((select count(*) from public.memberships where company_id = tests.id('b'))::int, 3,
  'with a grant the platform admin can read company B memberships');
select is_empty($$ select * from tests.updatable_tables(tests.id('b')) as t(tbl) where tbl <> 'companies' $$,
  'support access cannot update company data');
select is_empty($$ select * from tests.insertable_tables(tests.id('b')) $$,
  'support access cannot insert company data');
select throws_ok(
  $$ update public.companies set timezone = 'UTC' where id = tests.id('b') $$,
  '42501', null, 'support access cannot change company settings');

-- Without two-step sign-in, a platform admin is nobody.
select tests.login('platform', 'aal1');
select ok(not public.has_support_access(tests.id('b')), 'no support access without two-step sign-in');

-- Revoked grant.
select tests.login('b_admin');
update public.support_grants set revoked_at = now() where company_id = tests.id('b');
select tests.login('platform');
select is_empty(
  $$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 and tbl not in ('companies', 'support_grants') $$,
  'a revoked grant gives nothing');

-- Expired grant.
select tests.logout();
insert into public.support_grants (company_id, granted_by, reason, created_at, expires_at)
values (tests.id('a'), tests.id('a_admin'), 'Expired grant', now() - interval '3 days', now() - interval '1 minute');
select tests.login('platform');
select is_empty(
  $$ select tbl from tests.visible_rows(tests.id('a')) where n > 0 and tbl not in ('companies', 'support_grants') $$,
  'an expired grant gives nothing');

-- Granting rules.
select tests.login('a_admin');
select throws_ok(
  $$ insert into public.support_grants (company_id, reason, expires_at)
     values (tests.id('a'), 'Too long a grant', now() + interval '73 hours') $$,
  '23514', null, 'a grant longer than 72 hours is refused');
select lives_ok(
  $$ insert into public.support_grants (company_id, reason, expires_at)
     values (tests.id('a'), 'Payroll setup help', now() + interval '72 hours') $$,
  'a company admin can grant up to 72 hours');
select tests.login('a_member');
select throws_ok(
  $$ insert into public.support_grants (company_id, reason, expires_at)
     values (tests.id('a'), 'Member tries', now() + interval '1 hour') $$,
  '42501', null, 'a member cannot grant support access');

select tests.logout();
select is(
  (select count(*) from public.audit_log where entity = 'support_grants' and company_id = tests.id('a')
     and action = 'support_grants.insert' and actor_id = tests.id('a_admin'))::int, 1,
  'granting support access is logged');

select * from finish();
rollback;
