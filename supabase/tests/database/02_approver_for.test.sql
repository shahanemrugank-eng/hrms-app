-- approver_for(employee): the active manager; otherwise another active admin; otherwise the company's
-- fallback approver. Never the requester. Returns a membership id (or null when nobody qualifies).
begin;
\ir ../helpers/setup.psql
select plan(13);

select is(public.approver_for(tests.id('e_a_member')), tests.id('m_a_manager'), 'a member''s approver is their manager');
select is(public.approver_for(tests.id('e_a_manager')), tests.id('m_a_admin'), 'a manager''s approver is their manager');
select is(public.approver_for(tests.id('e_a_admin')), tests.id('m_a_admin2'),
  'an admin with no manager is approved by another active admin, not themselves');
select is(public.approver_for(tests.id('e_a_admin2')), tests.id('m_a_admin'), 'and the other way round');

-- Manager no longer active: falls through to an admin. (Guards that ask for a replacement are bypassed
-- here on purpose: approver_for must stay safe even if data ends up in this state.)
alter table public.memberships disable trigger guard;
update public.memberships set status = 'inactive' where id = tests.id('m_a_manager');
alter table public.memberships enable trigger guard;
select ok(public.approver_for(tests.id('e_a_member')) in (tests.id('m_a_admin'), tests.id('m_a_admin2')),
  'an inactive manager is skipped; an admin approves');
update public.memberships set status = 'active' where id = tests.id('m_a_manager');

alter table public.employees disable trigger user;
update public.employees set exit_date = '2025-06-30' where id = tests.id('e_a_manager');
alter table public.employees enable trigger user;
select ok(public.approver_for(tests.id('e_a_member')) in (tests.id('m_a_admin'), tests.id('m_a_admin2')),
  'a manager who has left is skipped; an admin approves');
alter table public.employees disable trigger user;
update public.employees set exit_date = null where id = tests.id('e_a_manager');
alter table public.employees enable trigger user;

-- A manager reporting to a non-admin: the manager themselves is never returned for their own request.
update public.employees set manager_id = tests.id('e_a_member') where id = tests.id('e_a_admin2');
select isnt(public.approver_for(tests.id('e_a_member')), tests.id('m_a_member'), 'never the requester');

-- The single-admin case: company B has one admin and no manager above them.
select is(public.approver_for(tests.id('e_b_admin')), null, 'the only admin, with no fallback approver: nobody (not themselves)');
update public.companies set fallback_approver_id = tests.id('m_b_member') where id = tests.id('b');
select is(public.approver_for(tests.id('e_b_admin')), tests.id('m_b_member'), 'the only admin is approved by the fallback approver');
update public.companies set fallback_approver_id = tests.id('m_b_admin') where id = tests.id('b');
select is(public.approver_for(tests.id('e_b_admin')), null, 'a fallback approver who is the requester is not used');
select is(public.approver_for(tests.id('e_b_member')), tests.id('m_b_admin'), 'B''s member is approved by B''s admin');

-- Property: for every employee, the approver is never their own membership.
select is_empty(
  $$ select e.code from public.employees e where public.approver_for(e.id) = e.membership_id $$,
  'approver_for never returns the requester for any employee');

-- Access.
select tests.login('b_admin');
select throws_ok($$ select public.approver_for(tests.id('e_a_member')) $$, '42501', null,
  'another company cannot ask who approves A''s employees');

select * from finish();
rollback;
