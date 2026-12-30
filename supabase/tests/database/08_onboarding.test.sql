-- Module 08: onboarding. Pre-joining access, joiner submissions, Aadhaar, nominees, completion, templates,
-- letters, policies, the daily job and isolation of personal data.
begin;
\ir ../helpers/setup.psql
select plan(69);

-- A joiner in company A: invited, reporting to a_manager, joining in 10 days.
create function tests.make_joiner(p_key text, p_code text, p_join date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m uuid; e uuid;
begin
  perform tests.create_user(p_key, p_key || '@test.local');
  insert into public.memberships (company_id, user_id, role, status) values (tests.id('a'), tests.id(p_key), 'member', 'invited')
  returning id into m;
  insert into public.employees (company_id, membership_id, code, manager_id, work_state, join_date, employment_type, probation_end)
  values (tests.id('a'), m, p_code, tests.id('e_a_manager'), 'MH', p_join, 'probation', p_join + 180)
  returning id into e;
  insert into tests.ids values ('m_' || p_key, m), ('e_' || p_key, e);
  return e;
end;
$$;
grant execute on function tests.make_joiner(text, text, date) to authenticated;
select tests.make_joiner('joiner', 'E009', private.company_today(tests.id('a')) + 10);

-- Helpers to find a task of the joiner's case.
create function tests.task(p_employee uuid, p_title text) returns uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.onboarding_tasks t join public.onboarding_cases c on c.id = t.case_id
  where t.employee_id = p_employee and c.status = 'open' and t.title = p_title;
$$;
grant execute on function tests.task(uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- Case starts automatically; template copied
-------------------------------------------------------------------------------
select is((select count(*)::int from public.onboarding_cases where employee_id = tests.id('e_joiner') and status = 'open'), 1,
  'a future joiner gets an onboarding case automatically');
select is((select count(*)::int from public.onboarding_tasks where employee_id = tests.id('e_joiner')), 26,
  'all 26 default items are copied (probation review included for a probationer)');
select is((select due_on from public.onboarding_tasks where id = tests.task(tests.id('e_joiner'), 'PAN card')),
  private.company_today(tests.id('a')) + 7, 'due date = join date + offset (D-3)');
select is((select due_on from public.onboarding_tasks where id = tests.task(tests.id('e_joiner'), 'Probation review')),
  private.company_today(tests.id('a')) + 10 + 180 - 14, 'probation review is due 14 days before probation ends');
select is((select count(*)::int from public.onboarding_cases where employee_id = tests.id('e_a_member')), 0,
  'existing employees (joined long ago) get no case');

-------------------------------------------------------------------------------
-- Pre-joining access
-------------------------------------------------------------------------------
update public.memberships set status = 'active' where id = tests.id('m_joiner');
select is((select status::text from public.memberships where id = tests.id('m_joiner')), 'pre_joining',
  'accepting before the join date makes the membership pre-joining');

select tests.login('joiner', 'aal1');
select is(public.my_role(tests.id('a')), null, 'a pre-joiner has no role');
select results_eq($$ select company_id, pre_joining from public.my_companies() $$,
  $$ values (tests.id('a'), true) $$, 'my_companies lists the company as pre-joining');
select is(public.my_onboarding_employee_id(tests.id('a')), tests.id('e_joiner'), 'the joiner finds their own record');
select is(public.my_employee_id(tests.id('a')), null, 'but is not an employee for other modules yet');
select is_empty($$
  select tbl from tests.visible_rows(tests.id('a'))
  where n > 0 and tbl not in ('onboarding_cases', 'onboarding_tasks')
$$, 'before joining, the joiner sees only their onboarding (no directory, leave, time, payroll, announcements)');
select is((select count(*)::int from public.onboarding_tasks), 26, 'the joiner sees their own 26 tasks');
select throws_ok($$ select * from public.company_directory(tests.id('a')) $$, '42501', null,
  'the directory refuses a pre-joiner');

-------------------------------------------------------------------------------
-- Submissions: the joiner never writes their record directly
-------------------------------------------------------------------------------
select throws_ok($$ insert into public.employee_private (employee_id, company_id, blood_group) values (tests.id('e_joiner'), tests.id('a'), 'O+') $$,
  '42501', null, 'the joiner cannot write employee_private directly');
select lives_ok($$
  select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Personal details'),
    '{"date_of_birth": "1998-04-01", "blood_group": "B+", "marital_status": "single",
      "address_current": "12 MG Road, Pune 411001", "personal_email": "joiner@personal.in", "phone": "+919876543210"}')
$$, 'the joiner saves the personal details form');
select is((select status from public.onboarding_tasks where id = tests.task(tests.id('e_joiner'), 'Personal details')),
  'submitted', 'the task is submitted');
select is((select count(*)::int from public.employee_private where employee_id = tests.id('e_joiner')), 0,
  'nothing is written to the record before approval');
select throws_ok($$
  select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Personal details'), '{"blood_group": "Z+"}')
$$, '23514', null, 'a bad value is refused at once (trial write)');
select throws_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Personal details'), 'verify') $$,
  '42501', null, 'the joiner cannot approve their own submission');

select tests.login('a_admin');
select lives_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Personal details'), 'verify') $$,
  'an admin verifies the task');
select is((select blood_group || ' ' || address_current from public.employee_private where employee_id = tests.id('e_joiner')),
  'B+ 12 MG Road, Pune 411001', 'approval writes the record');
select is((select phone from public.profiles where id = tests.id('joiner')), '+919876543210', 'and the phone on the profile');

-- A rejected submission writes nothing.
select tests.login('joiner', 'aal1');
select lives_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Previous employment history'),
  '{"jobs": [{"employer": "Old Co", "designation": "Analyst", "from_date": "2020-01-01", "to_date": "2024-12-31"}]}') $$,
  'the joiner saves their employment history');
select tests.login('a_admin');
select throws_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Previous employment history'), 'reject') $$,
  'P0001', 'Give a reason', 'rejecting needs a reason');
select lives_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Previous employment history'), 'reject', 'Dates do not match the relieving letter') $$,
  'an admin rejects with a reason');
select is((select count(*)::int from public.employment_history where employee_id = tests.id('e_joiner')), 0,
  'a rejected submission writes nothing');
select tests.logout();
select is((select count(*)::int from public.notifications where user_id = tests.id('joiner') and type = 'onboarding.task_rejected'), 1,
  'the joiner is told');

-------------------------------------------------------------------------------
-- Aadhaar
-------------------------------------------------------------------------------
select tests.login('joiner', 'aal1');
select throws_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'),
  '{"aadhaar_last4": "9012", "aadhaar_number": "1234 5678 9012"}') $$, '23514', null,
  'a full Aadhaar number anywhere in a form is refused');
select throws_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Previous employment history'),
  '{"jobs": [{"employer": "Old Co", "from_date": "2020-01-01", "reason_for_leaving": "ID 1234 5678 9012"}]}') $$,
  '23514', null, 'a 12-digit number in free text is refused');
select throws_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'),
  '{"aadhaar_last4": "90123"}') $$, '23514', null, 'only four digits are kept');
select lives_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'),
  '{"aadhaar_last4": "9012"}') $$, 'the last four digits are accepted');
select lives_ok($$ select public.attach_onboarding_document(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'), 'Aadhaar',
  tests.id('a') || '/' || tests.id('e_joiner') || '/aadhaar.pdf') $$, 'the joiner attaches the masked copy');
select tests.login('a_admin');
select throws_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'), 'verify') $$,
  'P0001', null, 'verifying the Aadhaar copy needs the "masked" confirmation');
select lives_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Aadhaar (masked copy)'), 'verify', null, true) $$,
  'with the confirmation it is verified');
select is((select aadhaar_last4 from public.employee_private where employee_id = tests.id('e_joiner')), '9012', 'last 4 stored');
select throws_ok($$ update public.employee_private set address_permanent = 'Aadhaar 1234-5678-9012' where employee_id = tests.id('e_joiner') $$,
  '23514', null, 'even an admin cannot store a 12-digit number in an address');

-------------------------------------------------------------------------------
-- Nominees
-------------------------------------------------------------------------------
select tests.login('joiner', 'aal1');
select throws_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Gratuity nomination (Form F)'),
  '{"nominees": [{"name": "Asha Rao", "relationship": "Mother", "share_percent": 60}, {"name": "Ravi Rao", "relationship": "Father", "share_percent": 30}]}') $$,
  '23514', null, 'shares that do not add up to 100% are refused');
select throws_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Gratuity nomination (Form F)'),
  format('{"nominees": [{"name": "Tara Rao", "relationship": "Daughter", "share_percent": 100, "date_of_birth": "%s"}]}',
         current_date - 3650)::jsonb) $$,
  '23514', 'A nominee under 18 needs a guardian', 'a minor without a guardian is refused');
select lives_ok($$ select public.save_onboarding_form(tests.task(tests.id('e_joiner'), 'Gratuity nomination (Form F)'),
  '{"nominees": [{"name": "Asha Rao", "relationship": "Mother", "share_percent": 60}, {"name": "Ravi Rao", "relationship": "Father", "share_percent": 40}]}') $$,
  'a valid set of nominees is saved');
select tests.logout();
select throws_ok($$
  insert into public.nominees (company_id, employee_id, scheme, name, relationship, share_percent)
  values (tests.id('a'), tests.id('e_joiner'), 'pf', 'Asha Rao', 'Mother', 50);
  set constraints all immediate;
$$, '23514', null, 'the shares rule also holds for direct writes (checked at commit)');

-------------------------------------------------------------------------------
-- Who sees what
-------------------------------------------------------------------------------
select tests.login('a_manager');
select is((select count(*)::int from public.onboarding_tasks where employee_id = tests.id('e_joiner')), 26,
  'the manager sees their joiner''s checklist');
select is((select count(*)::int from public.profile_submissions where employee_id = tests.id('e_joiner')), 0,
  'but not their submissions');
select is((select count(*)::int from public.documents where employee_id = tests.id('e_joiner')), 0, 'or their documents');
select tests.login('a_member');
select is((select count(*)::int from public.onboarding_tasks where employee_id = tests.id('e_joiner')), 0,
  'another member sees nothing of the joiner');
select tests.login('platform');
select isnt_empty($$ select 1 from public.onboarding_cases where company_id = tests.id('b') $$, 'support reads cases');
select is_empty($$ select 1 from public.profile_submissions where company_id = tests.id('b')
                   union all select 1 from public.nominees where company_id = tests.id('b') $$,
  'support never reads submissions or nominees');

-------------------------------------------------------------------------------
-- Tasks, waivers, completion, templates
-------------------------------------------------------------------------------
select tests.login('a_member');
select throws_ok($$ select public.complete_onboarding_task(tests.task(tests.id('e_joiner'), 'Manager welcome and first-week plan')) $$,
  '42501', null, 'a member cannot complete a manager task');
select tests.login('a_manager');
select lives_ok($$ select public.complete_onboarding_task(tests.task(tests.id('e_joiner'), 'Manager welcome and first-week plan'), 'Buddy: Priya') $$,
  'the manager completes their task');

select tests.login('a_admin');
select throws_ok($$ select public.complete_onboarding((select id from public.onboarding_cases where employee_id = tests.id('e_joiner') and status = 'open')) $$,
  'P0001', null, 'the case cannot complete while required tasks are open');
select lives_ok($$ select public.review_onboarding_task(tests.task(tests.id('e_joiner'), 'Passport-size photo'), 'waive', 'Photo taken at the office') $$,
  'an admin waives a required task with a reason');
select is((select count(*)::int from public.audit_log where entity = 'onboarding_tasks'
           and entity_id = tests.task(tests.id('e_joiner'), 'Passport-size photo')::text and after ->> 'status' = 'waived'), 1,
  'the waiver is audited');

update public.onboarding_template_items set title = 'Changed title'
where template_id = (select id from public.onboarding_templates where company_id = tests.id('a') and is_default)
  and title = 'PAN card';
select isnt(tests.task(tests.id('e_joiner'), 'PAN card'), null, 'editing the template does not change an open case');
select lives_ok($$ insert into public.company_policies (company_id, code, title, body, active)
  values (tests.id('a'), 'travel_policy', 'Travel policy', 'Book economy class for domestic travel.', true) returning id $$,
  'an admin inserts a policy and reads it back (insert-and-return under RLS)');

-------------------------------------------------------------------------------
-- Policies and letters
-------------------------------------------------------------------------------
select tests.login('joiner', 'aal1');
select throws_ok($$ select public.acknowledge_onboarding_task(tests.task(tests.id('e_joiner'), 'Code of conduct')) $$,
  'P0001', 'The company has not published this policy yet', 'a draft policy cannot be acknowledged');
select tests.login('a_admin');
update public.company_policies set body = 'Be honest, be kind, protect company and personal data.', active = true
where company_id = tests.id('a') and code = 'code_of_conduct';
select tests.login('joiner', 'aal1');
select lives_ok($$ select public.acknowledge_onboarding_task(tests.task(tests.id('e_joiner'), 'Code of conduct')) $$,
  'once published, the joiner acknowledges it');
select is((select count(*)::int from public.policy_acknowledgements where employee_id = tests.id('e_joiner')), 1,
  'the acknowledgement is recorded');
select tests.login('a_admin');
select throws_ok($$ update public.company_policies set body = 'Something else entirely, rewritten.' where company_id = tests.id('a') and code = 'code_of_conduct' $$,
  'P0001', null, 'an acknowledged policy version cannot be rewritten');

select tests.login('joiner', 'aal1');
select throws_ok($$ select public.acknowledge_onboarding_task(tests.task(tests.id('e_joiner'), 'Acknowledge appointment letter')) $$,
  'P0001', 'Your letter has not been issued yet', 'no letter, nothing to acknowledge');
select throws_ok($$ select public.issue_letter(tests.id('e_joiner'), 'appointment', 'Appointment letter',
  tests.id('a') || '/' || tests.id('e_joiner') || '/apt.pdf', 'APT/E009/1') $$, '42501', null, 'the joiner cannot issue letters');
select tests.login('a_admin');
select lives_ok($$ select public.issue_letter(tests.id('e_joiner'), 'appointment', 'Appointment letter',
  tests.id('a') || '/' || tests.id('e_joiner') || '/apt.pdf', 'APT/E009/1') $$, 'an admin issues the appointment letter');
select is((select status from public.onboarding_tasks where id = (select t.id from public.onboarding_tasks t
  where t.employee_id = tests.id('e_joiner') and t.kind = 'letter')), 'verified', 'issuing closes the "issue letter" task');
select tests.login('joiner', 'aal1');
select lives_ok($$ select public.acknowledge_letter((select id from public.issued_letters where employee_id = tests.id('e_joiner'))) $$,
  'the joiner acknowledges the letter');

-------------------------------------------------------------------------------
-- The daily job
-------------------------------------------------------------------------------
select tests.logout();
update public.employees set join_date = private.company_today(tests.id('a')) where id = tests.id('e_joiner');
select is((select status::text from public.memberships where id = tests.id('m_joiner')), 'active',
  'moving the join date to today lets the joiner in');
select is((select due_on from public.onboarding_tasks where id = tests.task(tests.id('e_joiner'), 'Education certificate (highest qualification)')),
  private.company_today(tests.id('a')) + 7, 'open tasks move with the join date');
select is((select due_on from public.onboarding_tasks where employee_id = tests.id('e_joiner') and condition = 'probation'
  and kind = 'task'), private.company_today(tests.id('a')) + 176, 'the confirmation step is due 14 days before probation ends');
update public.employees set probation_end = private.company_today(tests.id('a')) + 90 where id = tests.id('e_joiner');
select is((select due_on from public.onboarding_tasks where employee_id = tests.id('e_joiner') and condition = 'probation'
  and kind = 'task'), private.company_today(tests.id('a')) + 76, 'setting the probation end re-dates the confirmation step');
select is((select count(*)::int from public.onboarding_tasks t join public.onboarding_cases c on c.id = t.case_id
  where c.employee_id = tests.id('e_b_member') and c.status = 'open' and t.condition = 'probation'), 0, 'b member: permanent, no probation steps');
update public.employees set employment_type = 'probation' where id = tests.id('e_b_member');
update public.employees set probation_end = join_date + 200 where id = tests.id('e_b_member');
select is((select count(*)::int from public.onboarding_tasks t join public.onboarding_cases c on c.id = t.case_id
  where c.employee_id = tests.id('e_b_member') and c.status = 'open' and t.condition = 'probation'),
  (select count(*)::int from public.onboarding_template_items i where i.company_id = tests.id('b') and i.condition = 'probation'),
  'putting someone on probation later adds the probation steps once');
update public.memberships set status = 'pre_joining' where id = tests.id('m_joiner');
select private.run_onboarding_jobs();
select private.run_onboarding_jobs();
select is((select status::text from public.memberships where id = tests.id('m_joiner')), 'active',
  'the daily job activates joiners whose date has come, and running it twice changes nothing');

select * from finish();
rollback;
