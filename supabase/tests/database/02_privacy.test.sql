-- employee_private and documents: readable by that employee and admins only. Managers get nothing.
begin;
\ir ../helpers/setup.psql
select plan(14);

-- a_manager is a_member's manager.
select tests.login('a_manager');
select is((select count(*) from public.employee_private where employee_id = tests.id('e_a_member'))::int, 0,
  'a manager cannot read their report''s private record');
select is((select count(*) from public.documents where employee_id = tests.id('e_a_member'))::int, 0,
  'a manager cannot read their report''s documents');
select ok(public.manages(tests.id('e_a_member')), 'yet they do manage them');
select throws_ok($$ insert into public.documents (company_id, employee_id, type, title, storage_path)
  values (tests.id('a'), tests.id('e_a_member'), 'other', 'x', tests.id('a') || '/' || tests.id('e_a_member') || '/x.pdf') $$,
  '42501', null, 'a manager cannot add documents');

select tests.login('a_admin2');
select is((select count(*) from public.employee_private)::int, 1, 'an admin reads private records of their company');
select is((select count(*) from public.documents)::int, 1, 'an admin reads documents of their company');

select tests.login('a_member');
select is((select pan_last4 from public.employee_private where employee_id = tests.id('e_a_member')), '234F',
  'an employee reads their own private record');
select is((select count(*) from public.documents)::int, 1, 'an employee reads their own documents');
update public.employee_private set ifsc = 'ICIC0000001' where employee_id = tests.id('e_a_member');
select tests.logout();
select is((select ifsc from public.employee_private where employee_id = tests.id('e_a_member')), 'HDFC0001234',
  'an employee cannot change their own private record');

select tests.login('both'); -- member of A, not admin
select is((select count(*) from public.employee_private)::int, 0, 'another member reads no private records');
select is((select count(*) from public.documents)::int, 0, 'another member reads no documents');

-- Support access is read-only and still excludes private data.
select tests.login('platform');
select ok(public.has_support_access(tests.id('b')), 'platform admin has a support grant for B');
select is((select count(*) from public.employee_private where company_id = tests.id('b'))::int, 0,
  'support access does not include private records');
select is((select count(*) from public.documents where company_id = tests.id('b'))::int, 0,
  'support access does not include documents');

select * from finish();
rollback;
