-- A suspended company's users cannot read or write its data.
begin;
\ir ../helpers/setup.psql
select plan(9);

select tests.login('b_admin');
select throws_ok(
  $$ update public.companies set status = 'suspended' where id = tests.id('b') $$,
  '42501', null, 'a company admin cannot change company status');

select tests.login('platform');
select lives_ok(
  $$ update public.companies set status = 'suspended' where id = tests.id('b') $$,
  'a platform admin can suspend a company');

select tests.login('b_admin');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$,
  'admin of a suspended company sees none of its data');
select is_empty($$ select * from tests.updatable_tables(tests.id('b')) $$,
  'admin of a suspended company cannot update its data');
select is_empty($$ select * from tests.insertable_tables(tests.id('b')) $$,
  'admin of a suspended company cannot insert data');
select is((select company_status::text from public.my_companies() where company_id = tests.id('b')), 'suspended',
  'the company list still tells the user it is suspended');

select tests.login('b_member');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$,
  'member of a suspended company sees none of its data');

select tests.login('both');
select isnt_empty($$ select tbl from tests.visible_rows(tests.id('a')) where n > 0 $$,
  'a user in two companies keeps access to the active one');

select tests.login('platform');
update public.companies set status = 'active' where id = tests.id('b');
select tests.login('b_member');
select isnt_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$,
  'reactivating restores access');

select * from finish();
rollback;
