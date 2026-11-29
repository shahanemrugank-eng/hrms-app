-- Reporting lines, who may edit what, and leaving with reports.
begin;
\ir ../helpers/setup.psql
select plan(14);

select tests.login('a_admin');
-- Chain: a_member -> a_manager -> a_admin.
select throws_ok($$ update public.employees set manager_id = tests.id('e_a_member') where id = tests.id('e_a_admin') $$,
  '23514', 'This would create a reporting loop', 'a reporting loop is rejected');
select throws_ok($$ update public.employees set manager_id = tests.id('e_a_manager') where id = tests.id('e_a_manager') $$,
  '23514', null, 'nobody reports to themselves');
select throws_ok($$ update public.employees set manager_id = tests.id('e_b_admin') where id = tests.id('e_a_member') $$,
  '23503', null, 'a manager must be in the same company');
select lives_ok($$ update public.employees set manager_id = tests.id('e_a_admin2') where id = tests.id('e_a_member') $$,
  'an admin can change a manager');
update public.employees set manager_id = tests.id('e_a_manager') where id = tests.id('e_a_member');

-- Employees change only their photo.
select tests.login('a_member');
select lives_ok(
  $$ update public.employees set photo_path = tests.id('a') || '/' || tests.id('e_a_member') || '/photo.jpg' where id = tests.id('e_a_member') $$,
  'an employee can change their own photo');
select throws_ok($$ update public.employees set designation = 'CEO' where id = tests.id('e_a_member') $$,
  '42501', 'Only an admin can change job details', 'an employee cannot change their job details');
update public.employees set photo_path = tests.id('a') || '/' || tests.id('e_a_manager') || '/x.jpg' where id = tests.id('e_a_manager');
select tests.logout();
select is((select photo_path from public.employees where id = tests.id('e_a_manager')), null,
  'an employee cannot change someone else''s photo');
select tests.login('a_member');
select throws_ok($$ update public.profiles set full_name = 'Someone Else' where id = tests.id('a_member') $$,
  '42501', null, 'an employee cannot change their own name');
select lives_ok($$ update public.profiles set phone = '+91 98765 43210' where id = tests.id('a_member') $$,
  'an employee can change their own phone');

-- Deactivating or exiting a manager with reports needs a replacement.
select tests.login('a_admin');
select throws_ok($$ update public.memberships set status = 'inactive' where id = tests.id('m_a_manager') $$,
  '23514', 'Choose a new manager for this person''s reports first', 'deactivating a manager with reports is refused');
select throws_ok($$ update public.employees set exit_date = '2026-12-31' where id = tests.id('e_a_manager') $$,
  '23514', null, 'setting an exit date for a manager with reports is refused');
select lives_ok($$ select public.deactivate_member(tests.id('m_a_manager'), tests.id('e_a_admin2')) $$,
  'deactivating with a replacement works');
select is((select manager_id from public.employees where id = tests.id('e_a_member')), tests.id('e_a_admin2'),
  'the reports moved to the replacement');

-- Announcements: drafts are for admins.
insert into public.announcements (company_id, title, body) values (tests.id('a'), 'Draft', 'not yet');
select tests.login('a_member');
select is((select count(*) from public.announcements where title = 'Draft')::int, 0, 'members do not see drafts');

select * from finish();
rollback;
