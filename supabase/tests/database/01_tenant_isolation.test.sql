-- A user of company A gets zero rows from company B on every table, and cannot insert or update there.
begin;
\ir ../helpers/setup.psql
select plan(17);

-- The fixture really has company B data in every company-scoped table (otherwise "zero rows" proves nothing).
select is_empty(
  $$ select tbl from tests.visible_rows(tests.id('b')) where n = 0 $$,
  'fixture: company B has rows in every company-scoped table'
);

-- Every role in A, and a user with no company at all.
select tests.login('a_admin');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$, 'A admin sees no B rows');
select is_empty($$ select * from tests.insertable_tables(tests.id('b')) $$, 'A admin cannot insert B rows');
select is_empty($$ select * from tests.updatable_tables(tests.id('b')) $$, 'A admin cannot update B rows');
select isnt_empty($$ select tbl from tests.visible_rows(tests.id('a')) where n > 0 $$, 'A admin does see A rows');

select tests.login('a_manager');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$, 'A manager sees no B rows');
select is_empty($$ select * from tests.insertable_tables(tests.id('b')) $$, 'A manager cannot insert B rows');
select is_empty($$ select * from tests.updatable_tables(tests.id('b')) $$, 'A manager cannot update B rows');

select tests.login('a_member');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$, 'A member sees no B rows');
select is_empty($$ select * from tests.insertable_tables(tests.id('b')) $$, 'A member cannot insert B rows');
select is_empty($$ select * from tests.updatable_tables(tests.id('b')) $$, 'A member cannot update B rows');

select tests.login('outsider');
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$, 'user with no company sees nothing');

-- Tables without company_id.
select tests.login('a_admin');
select is(
  (select count(*) from public.profiles where id in (tests.id('b_admin'), tests.id('b_member')))::int, 0,
  'A admin cannot read profiles of people only in B'
);
select is((select count(*) from public.platform_admins)::int, 0, 'A admin cannot list platform admins');
select is(
  (select count(*) from public.profiles where id = tests.id('both'))::int, 1,
  'A admin can read the profile of someone who is also in A'
);

select tests.login('a_member');
select is((select count(*) from public.profiles)::int, 1, 'a member reads only their own profile');

select tests.logout();
set local role anon;
select is_empty($$ select tbl from tests.visible_rows(tests.id('b')) where n > 0 $$, 'anonymous visitors see nothing');

select * from finish();
rollback;
