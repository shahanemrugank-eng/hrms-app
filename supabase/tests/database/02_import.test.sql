-- CSV import: a bad row imports nothing; preview writes nothing; good files import completely.
begin;
\ir ../helpers/setup.psql
select plan(10);

select tests.create_user('new1', 'new1@test.local', 'New One');
select tests.create_user('new2', 'new2@test.local', 'New Two');
select tests.create_user('new3', 'new3@test.local', 'New Three');

create function pg_temp.employee_count() returns int language sql security definer as $$
  select count(*)::int from public.employees where company_id = tests.id('a');
$$;
create function pg_temp.membership_count() returns int language sql security definer as $$
  select count(*)::int from public.memberships where company_id = tests.id('a');
$$;

select tests.login('a_admin');

-- One bad row among good ones.
select results_eq(
  $$ select row_no, field from public.import_employees(tests.id('a'), '[
       {"email": "new1@test.local", "code": "N1", "department": "Engineering", "join_date": "2026-04-01", "manager_code": "E001"},
       {"email": "new2@test.local", "code": "N2", "department": "Sales", "join_date": "2026-04-01"},
       {"email": "new3@test.local", "code": "N3", "join_date": "2026-02-30"}
     ]'::jsonb, true) $$,
  $$ values (2, 'department'), (3, 'join_date') $$,
  'every bad row is reported with its field');
select is(pg_temp.employee_count(), 4, 'a bad row imports nothing: no employees added');
select is(pg_temp.membership_count(), 5, 'and no memberships added');

-- Duplicates and loops inside the file.
select results_eq(
  $$ select row_no, field from public.import_employees(tests.id('a'), '[
       {"email": "new1@test.local", "code": "N1", "join_date": "2026-04-01", "manager_code": "N2"},
       {"email": "new2@test.local", "code": "n1", "join_date": "2026-04-01"},
       {"email": "new3@test.local", "code": "E001", "join_date": "2026-04-01"}
     ]'::jsonb, true) $$,
  $$ values (1, 'manager_code'), (2, 'code'), (3, 'code') $$,
  'duplicate codes (any case), existing codes and unknown managers are reported');
select results_eq(
  $$ select row_no, field from public.import_employees(tests.id('a'), '[
       {"email": "new1@test.local", "code": "N1", "join_date": "2026-04-01", "manager_code": "N2"},
       {"email": "new2@test.local", "code": "N2", "join_date": "2026-04-01", "manager_code": "N1"}
     ]'::jsonb, true) $$,
  $$ values (2, 'manager_code') $$,
  'a reporting loop inside the file is reported');
select is(pg_temp.employee_count(), 4, 'still nothing imported');

-- Preview of a good file writes nothing.
select is_empty(
  $$ select * from public.import_employees(tests.id('a'), '[
       {"email": "new1@test.local", "code": "N1", "join_date": "2026-04-01", "manager_code": "N2"},
       {"email": "new2@test.local", "code": "N2", "department": "engineering", "join_date": "2026-04-01", "manager_code": "E001", "work_state": "ka"}
     ]'::jsonb, false) $$,
  'preview of a good file has no problems');
select is(pg_temp.employee_count(), 4, 'preview writes nothing');

-- Commit.
select is_empty(
  $$ select * from public.import_employees(tests.id('a'), '[
       {"email": "new1@test.local", "code": "N1", "join_date": "2026-04-01", "manager_code": "N2"},
       {"email": "new2@test.local", "code": "N2", "department": "engineering", "join_date": "2026-04-01", "manager_code": "E001", "work_state": "ka"}
     ]'::jsonb, true) $$,
  'a good file imports');
select tests.logout();
select results_eq(
  $$ select e.code, m.status::text, e.work_state, mgr.code
     from public.employees e join public.memberships m on m.id = e.membership_id
     left join public.employees mgr on mgr.id = e.manager_id
     where e.code in ('N1', 'N2') order by e.code $$,
  $$ values ('N1', 'invited', null::text, 'N2'), ('N2', 'invited', 'KA', 'E001') $$,
  'imported people are invited members with their managers set, forward references included');

select * from finish();
rollback;
