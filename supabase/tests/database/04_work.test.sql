-- Work: projects and tasks. The four required tests, plus the rules around them.
begin;
\ir ../helpers/setup.psql
select plan(27);

-- A second manager in company A, with their own project.
select tests.create_user('mgr2', 'mgr2@test.local', 'Second Manager');
insert into public.memberships (company_id, user_id, role) values (tests.id('a'), tests.id('mgr2'), 'manager');
insert into public.employees (company_id, membership_id, code, join_date)
select tests.id('a'), m.id, 'E050', '2025-01-01' from public.memberships m where m.user_id = tests.id('mgr2');
insert into tests.ids select 'e_mgr2', id from public.employees where code = 'E050' and company_id = tests.id('a');

-- 1. A non-member of a project cannot read its tasks or attachments.
select tests.login('a_admin2', 'aal1');  -- admin without two-step sign-in = no access
select tests.login('mgr2', 'aal1');
select is((select count(*)::int from public.tasks where project_id = tests.id('p_a')), 0, 'a non-member reads none of the project''s tasks');
select is((select count(*)::int from public.task_attachments where task_id = tests.id('t_a')), 0, 'or its attachments');
select is((select count(*)::int from public.task_comments where task_id = tests.id('t_a')), 0, 'or its comments');
select is((select count(*)::int from public.projects where id = tests.id('p_a')), 0, 'or the project itself');
select tests.login('a_member', 'aal1');
select is((select count(*)::int from public.tasks where project_id = tests.id('p_a')), 1, 'a member reads the project''s tasks');
select is((select count(*)::int from public.task_attachments where task_id = tests.id('t_a')), 1, 'and attachments');
select tests.login('a_admin');
select is((select count(*)::int from public.tasks where project_id = tests.id('p_a')), 1, 'an admin reads every project''s tasks');

-- 2. An assignee cannot reassign or change the due date; they can move the task along.
select tests.login('a_member', 'aal1');
select throws_ok($$ update public.tasks set assignee_id = tests.id('e_a_manager') where id = tests.id('t_a') $$,
  '42501', null, 'the assignee cannot reassign');
select throws_ok($$ update public.tasks set due_date = '2027-01-31' where id = tests.id('t_a') $$,
  '42501', null, 'the assignee cannot change the due date');
select throws_ok($$ update public.tasks set estimate_minutes = 1 where id = tests.id('t_a') $$,
  '42501', null, 'or the estimate');
select lives_ok($$ update public.tasks set status = 'in_progress' where id = tests.id('t_a') $$, 'the assignee changes status');
select throws_ok($$ update public.tasks set status = 'blocked' where id = tests.id('t_a') $$,
  '23514', null, 'blocked needs a reason');
select lives_ok($$ update public.tasks set status = 'blocked', blocked_reason = 'Waiting for copy' where id = tests.id('t_a') $$,
  'blocked with a reason is fine');
update public.tasks set status = 'done' where id = tests.id('t_a');
select ok((select completed_at is not null and blocked_reason is null from public.tasks where id = tests.id('t_a')),
  'done sets completed_at and clears the blocked reason');
update public.tasks set status = 'in_review' where id = tests.id('t_a');
select ok((select completed_at is null from public.tasks where id = tests.id('t_a')), 'reopening clears completed_at');
select lives_ok($$ insert into public.task_comments (company_id, task_id, author_id, body)
  values (tests.id('a'), tests.id('t_a'), tests.id('e_a_member'), 'On it') $$, 'project members comment');
select throws_ok($$ insert into public.task_comments (company_id, task_id, author_id, body)
  values (tests.id('a'), tests.id('t_a'), tests.id('e_a_manager'), 'Pretending') $$, '42501', null,
  'nobody comments as someone else');

-- The owner manages tasks; assignees must be members.
select tests.login('a_manager', 'aal1');
select lives_ok($$ insert into public.tasks (company_id, project_id, title) values (tests.id('a'), tests.id('p_a'), 'New') returning id $$,
  'the owner creates a task and gets it back');
select lives_ok($$ update public.tasks set due_date = '2027-01-31', estimate_minutes = 300 where id = tests.id('t_a') $$,
  'the owner changes due date and estimate');
select throws_ok($$ update public.tasks set assignee_id = tests.id('e_a_admin2') where id = tests.id('t_a') $$,
  '23514', 'The assignee must be a member of the project', 'an assignee must be a project member');

-- 3. A manager cannot edit another manager's project.
select tests.login('mgr2', 'aal1');
select lives_ok($$ insert into public.projects (company_id, name, code, owner_id) values (tests.id('a'), 'Mobile', 'MOB', tests.id('e_mgr2')) returning id $$,
  'a manager creates a project they own (and gets it back, as the app does)');
select throws_ok($$ insert into public.projects (company_id, name, code, owner_id) values (tests.id('a'), 'Sneaky', 'SNK', tests.id('e_a_manager')) $$,
  '42501', null, 'but not one owned by someone else');
update public.projects set name = 'Hijacked' where id = tests.id('p_a');
select throws_ok($$ insert into public.project_members (project_id, company_id, employee_id) values (tests.id('p_a'), tests.id('a'), tests.id('e_mgr2')) $$,
  '42501', null, 'a manager cannot add themselves to another manager''s project');
select tests.logout();
select is((select name from public.projects where id = tests.id('p_a')), 'Website', 'a manager cannot edit another manager''s project');
select tests.login('a_member', 'aal1');
select throws_ok($$ insert into public.projects (company_id, name, code, owner_id) values (tests.id('a'), 'Mine', 'MIN', tests.id('e_a_member')) $$,
  '42501', null, 'members cannot create projects');

-- 4. A closed project rejects new tasks.
select tests.login('a_manager', 'aal1');
update public.projects set status = 'closed' where id = tests.id('p_a');
select throws_ok($$ insert into public.tasks (company_id, project_id, title) values (tests.id('a'), tests.id('p_a'), 'Too late') $$,
  '23514', 'This project is closed', 'a closed project rejects new tasks');

-- Tasks are archived, never deleted.
select tests.login('a_admin');
select throws_ok($$ delete from public.tasks where id = tests.id('t_a') $$, '42501', null, 'tasks cannot be deleted');

select * from finish();
rollback;
