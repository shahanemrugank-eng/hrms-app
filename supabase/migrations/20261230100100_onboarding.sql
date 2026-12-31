-- Module 08: joining and onboarding.
--
-- - Pre-joining: a person who accepts their invitation before their join date gets membership status
--   'pre_joining'. my_role() ignores that state, so every existing policy keeps them out; the onboarding tables
--   below let them in to their own checklist only. A daily job makes them 'active' on the join date.
-- - A case is a copy of a template's items as tasks, so editing a template never changes a running case.
-- - Joiners never write their record directly (module 02 rule): their forms become profile_submissions, which
--   an admin approves into employee_private, emergency_contacts, nominees and employment_history.
-- - Aadhaar: only a masked copy (as a document) and the last 4 digits are stored. Free-text fields refuse a
--   12-digit number.
-- - Every write goes through the functions at the end, except admin configuration (settings, templates, letter
--   templates, policies), which admins write directly under row-level security.

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------

-- True when the text contains nothing that looks like an Aadhaar number (12 digits, optionally in groups of 4).
create or replace function private.no_aadhaar(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or p !~ '[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}';
$$;

-- My employee records in companies where I am an active member OR a pre-joiner (accepted, not yet joined).
-- The set form used by onboarding policies; for everything else use private.my_employee_ids().
create or replace function private.my_onboarding_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.employees e
  join public.memberships m on m.id = e.membership_id
  join public.companies c on c.id = m.company_id
  where m.user_id = (select auth.uid())
    and c.status = 'active'
    and (m.status = 'pre_joining' or (m.status = 'active' and public.is_member(m.company_id)));
$$;

create or replace function private.my_onboarding_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.company_id from public.employees e where e.id in (select private.my_onboarding_employee_ids());
$$;

-- Direct reports of mine (manager view of onboarding).
create or replace function private.my_report_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.employees e where e.manager_id in (select private.my_employee_ids());
$$;

-- My own employee id in a company, as an active member or a pre-joiner.
create or replace function public.my_onboarding_employee_id(p_company_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.employees e
  where e.company_id = p_company_id and e.id in (select private.my_onboarding_employee_ids());
$$;

-------------------------------------------------------------------------------
-- Employment terms and joining details on existing tables
-------------------------------------------------------------------------------
alter table public.employees
  add column employment_type text not null default 'permanent'
    check (employment_type in ('permanent', 'probation', 'fixed_term', 'intern', 'consultant')),
  add column probation_end date,
  add column contract_end date,
  add column notice_days int check (notice_days is null or notice_days between 0 and 365),
  add column grade text check (grade is null or length(trim(grade)) between 1 and 40),
  add column skill_category text
    check (skill_category is null or skill_category in ('unskilled', 'semi_skilled', 'skilled', 'highly_skilled')),
  add constraint employees_probation_after_join check (probation_end is null or probation_end >= join_date),
  add constraint employees_contract_after_join check (contract_end is null or contract_end >= join_date),
  add constraint employees_fixed_term_has_end check (employment_type <> 'fixed_term' or contract_end is not null);

grant update (employment_type, probation_end, contract_end, notice_days, grade, skill_category)
  on public.employees to authenticated;

alter table public.employee_private
  add column aadhaar_last4 text check (aadhaar_last4 is null or aadhaar_last4 ~ '^[0-9]{4}$'),
  add column personal_email text
    check (personal_email is null or (personal_email = lower(trim(personal_email)) and personal_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column blood_group text check (blood_group is null or blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  add column marital_status text
    check (marital_status is null or marital_status in ('single', 'married', 'widowed', 'divorced', 'separated')),
  add column father_or_spouse_name text
    check (father_or_spouse_name is null or (length(trim(father_or_spouse_name)) between 1 and 120 and private.no_aadhaar(father_or_spouse_name))),
  add column address_current text
    check (address_current is null or (length(trim(address_current)) between 5 and 500 and private.no_aadhaar(address_current))),
  add column address_permanent text
    check (address_permanent is null or (length(trim(address_permanent)) between 5 and 500 and private.no_aadhaar(address_permanent))),
  add column previous_pf_member_id text
    check (previous_pf_member_id is null or previous_pf_member_id ~ '^[A-Z0-9/]{5,30}$'),
  add column international_worker boolean not null default false;

grant insert (aadhaar_last4, personal_email, blood_group, marital_status, father_or_spouse_name, address_current,
              address_permanent, previous_pf_member_id, international_worker),
      update (aadhaar_last4, personal_email, blood_group, marital_status, father_or_spouse_name, address_current,
              address_permanent, previous_pf_member_id, international_worker)
  on public.employee_private to authenticated;

-- More personal fields are masked in the audit log.
drop trigger audit on public.employee_private;
create trigger audit after insert or update on public.employee_private
  for each row execute function private.audit_row(
    'pan', 'bank_account', 'uan', 'esi_number', 'date_of_birth', 'aadhaar_last4', 'personal_email',
    'father_or_spouse_name', 'address_current', 'address_permanent', 'previous_pf_member_id');

alter table public.documents drop constraint documents_type_check;
alter table public.documents add constraint documents_type_check check (type in (
  'id_proof', 'address_proof', 'offer_letter', 'contract', 'education', 'payslip', 'other',
  'pan_card', 'aadhaar_masked', 'photo', 'bank_proof', 'previous_employment', 'pf_form_11', 'pf_form_2',
  'gratuity_form_f', 'esic_declaration', 'bgv_report', 'appointment_letter', 'confirmation_letter'
));

-- Joiners (also before joining) see their own private record and documents; admins see everyone's.
drop policy employee_private_select on public.employee_private;
create policy employee_private_select on public.employee_private for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids())
         or company_id in (select private.my_admin_company_ids()));
drop policy documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids())
         or company_id in (select private.my_admin_company_ids()));

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.onboarding_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  invite_days_before int not null default 7 check (invite_days_before between 0 and 7),
  legal_name text check (legal_name is null or length(trim(legal_name)) between 2 and 200),
  registered_address text check (registered_address is null or length(trim(registered_address)) between 5 and 500),
  registration_no text check (registration_no is null or registration_no ~ '^[A-Z0-9-]{6,25}$'),
  signatory_name text check (signatory_name is null or length(trim(signatory_name)) between 2 and 120),
  signatory_designation text check (signatory_designation is null or length(trim(signatory_designation)) between 2 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 120 and private.no_aadhaar(name)),
  relationship text not null check (length(trim(relationship)) between 2 and 40),
  phone text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index emergency_contacts_employee_idx on public.emergency_contacts (employee_id);

create table public.nominees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  scheme text not null check (scheme in ('pf', 'eps', 'gratuity', 'esi', 'insurance')),
  name text not null check (length(trim(name)) between 2 and 120 and private.no_aadhaar(name)),
  relationship text not null check (length(trim(relationship)) between 2 and 40),
  date_of_birth date check (date_of_birth is null or date_of_birth >= '1900-01-01'),
  share_percent numeric(5, 2) check (share_percent is null or (share_percent > 0 and share_percent <= 100)),
  guardian_name text check (guardian_name is null or (length(trim(guardian_name)) between 2 and 120 and private.no_aadhaar(guardian_name))),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  -- Every scheme except ESI shares the benefit: a share is required.
  check (scheme = 'esi' or share_percent is not null),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index nominees_employee_idx on public.nominees (employee_id, scheme);

create table public.employment_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  employer text not null check (length(trim(employer)) between 2 and 200 and private.no_aadhaar(employer)),
  designation text check (designation is null or (length(trim(designation)) <= 100 and private.no_aadhaar(designation))),
  from_date date not null,
  to_date date,
  last_ctc numeric(14, 2) check (last_ctc is null or last_ctc >= 0),
  reason_for_leaving text check (reason_for_leaving is null or (length(reason_for_leaving) <= 300 and private.no_aadhaar(reason_for_leaving))),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (to_date is null or to_date >= from_date),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index employment_history_employee_idx on public.employment_history (employee_id);

create table public.onboarding_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 80),
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  check (active or not is_default)
);
create unique index onboarding_templates_one_default on public.onboarding_templates (company_id) where is_default;

create table public.onboarding_template_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  template_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 120),
  kind text not null check (kind in ('document', 'form', 'acknowledgement', 'letter', 'task')),
  form_section text check (form_section is null or form_section in (
    'personal', 'pan', 'aadhaar', 'bank', 'statutory', 'emergency', 'nominees_pf', 'nominees_gratuity',
    'nominees_esi', 'history')),
  document_type text,
  policy_code text check (policy_code is null or policy_code ~ '^[a-z][a-z0-9_]{1,39}$'),
  letter_kind text check (letter_kind is null or letter_kind in ('appointment', 'confirmation')),
  owner text not null check (owner in ('joiner', 'admin', 'it', 'manager')),
  required boolean not null default true,
  due_offset_days int not null default 0 check (due_offset_days between -60 and 365),
  condition text check (condition is null or condition = 'probation'),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (template_id, company_id) references public.onboarding_templates (id, company_id),
  -- What each kind needs.
  check (kind <> 'document' or document_type is not null),
  check (kind <> 'form' or (form_section is not null and document_type is null)),
  check (kind <> 'acknowledgement' or (num_nonnulls(policy_code, letter_kind) = 1 and owner = 'joiner')),
  check (kind <> 'letter' or (letter_kind is not null and owner = 'admin')),
  check (kind in ('document', 'form') or (form_section is null and document_type is null)),
  check (kind in ('document', 'form', 'acknowledgement') or owner <> 'joiner'),
  check (kind = 'acknowledgement' or policy_code is null),
  check (kind in ('acknowledgement', 'letter') or letter_kind is null)
);
create index onboarding_template_items_template_idx on public.onboarding_template_items (template_id, sort);

create table public.onboarding_cases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  template_id uuid,
  template_name text not null,
  status text not null default 'open' check (status in ('open', 'completed', 'cancelled')),
  started_by uuid default auth.uid() references public.profiles (id),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id),
  cancel_reason text check (cancel_reason is null or length(trim(cancel_reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (template_id, company_id) references public.onboarding_templates (id, company_id),
  check ((status = 'completed') = (completed_at is not null)),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create unique index onboarding_cases_one_open on public.onboarding_cases (employee_id) where status = 'open';
create index onboarding_cases_company_idx on public.onboarding_cases (company_id, status);

create table public.profile_submissions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  task_id uuid,
  section text not null check (section in (
    'personal', 'pan', 'aadhaar', 'bank', 'statutory', 'emergency', 'nominees_pf', 'nominees_gratuity',
    'nominees_esi', 'history')),
  -- PAN and bank account arrive encrypted by the app ("v1:..."), as in employee_private.
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and private.no_aadhaar((payload - 'phone' - 'uan' - 'esi_number' - 'pan' - 'bank_account')::text)),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'withdrawn')),
  submitted_by uuid default auth.uid() references public.profiles (id),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  note text check (note is null or (length(trim(note)) between 3 and 500 and private.no_aadhaar(note))),
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index profile_submissions_employee_idx on public.profile_submissions (employee_id);

create table public.onboarding_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  case_id uuid not null,
  employee_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 120),
  kind text not null check (kind in ('document', 'form', 'acknowledgement', 'letter', 'task')),
  form_section text,
  document_type text,
  policy_code text,
  letter_kind text,
  owner text not null check (owner in ('joiner', 'admin', 'it', 'manager')),
  required boolean not null,
  due_on date not null,
  condition text,
  sort int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'submitted', 'verified', 'rejected', 'waived')),
  document_id uuid references public.documents (id),
  submission_id uuid,
  note text check (note is null or (length(trim(note)) between 1 and 500 and private.no_aadhaar(note))),
  reason text check (reason is null or (length(trim(reason)) between 3 and 500 and private.no_aadhaar(reason))),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  completed_by uuid references public.profiles (id),
  last_reminded_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, company_id) references public.onboarding_cases (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (submission_id, company_id) references public.profile_submissions (id, company_id),
  check (status not in ('rejected', 'waived') or reason is not null)
);
create index onboarding_tasks_case_idx on public.onboarding_tasks (case_id, sort);
create index onboarding_tasks_employee_idx on public.onboarding_tasks (employee_id);
create index onboarding_tasks_open_due_idx on public.onboarding_tasks (company_id, due_on) where status in ('pending', 'rejected');

alter table public.profile_submissions
  add constraint profile_submissions_task_fk foreign key (task_id) references public.onboarding_tasks (id);

create table public.letter_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  kind text not null check (kind in ('appointment', 'confirmation')),
  title text not null check (length(trim(title)) between 2 and 120),
  body text not null check (length(body) between 20 and 20000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index letter_templates_one_active on public.letter_templates (company_id, kind) where active;

create table public.issued_letters (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  kind text not null check (kind in ('appointment', 'confirmation')),
  template_id uuid references public.letter_templates (id),
  document_id uuid not null references public.documents (id),
  reference_no text not null check (reference_no ~ '^[A-Z0-9][A-Z0-9/_-]{2,60}$'),
  issued_by uuid default auth.uid() references public.profiles (id),
  issued_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index issued_letters_employee_idx on public.issued_letters (employee_id, kind);
create unique index issued_letters_reference_uniq on public.issued_letters (company_id, reference_no);

create table public.company_policies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  title text not null check (length(trim(title)) between 2 and 120),
  version int not null default 1 check (version >= 1),
  body text not null check (length(body) between 20 and 50000),
  -- Published (joiners can acknowledge it) or a draft.
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code, version),
  unique (id, company_id)
);

create table public.policy_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  policy_id uuid not null,
  acknowledged_at timestamptz not null default now(),
  unique (employee_id, policy_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (policy_id, company_id) references public.company_policies (id, company_id)
);

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------

-- Becoming active before the join date means pre-joining. Only on the way IN to 'active', so a role change of
-- someone already active never locks them out.
create or replace function private.memberships_pre_joining()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') and exists (
    select 1 from public.employees e
    where e.membership_id = new.id and e.join_date > private.company_today(new.company_id)
  ) then
    new.status := 'pre_joining';
  end if;
  return new;
end;
$$;
create trigger pre_joining before insert or update of status on public.memberships
  for each row execute function private.memberships_pre_joining();

-- A join date moved: shift open task due dates with it, and let a pre-joiner in if the date has come.
create or replace function private.employees_join_date_moved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.join_date is distinct from old.join_date then
    update public.onboarding_tasks t
    set due_on = t.due_on + (new.join_date - old.join_date)
    from public.onboarding_cases c
    where c.id = t.case_id and c.employee_id = new.id and c.status = 'open'
      and t.status in ('pending', 'rejected', 'submitted')
      and t.condition is distinct from 'probation';
    if new.join_date <= private.company_today(new.company_id) then
      update public.memberships set status = 'active' where id = new.membership_id and status = 'pre_joining';
    end if;
  end if;
  -- Put on probation after the case started: add the template's probation steps once.
  if (new.employment_type = 'probation' or new.probation_end is not null) then
    insert into public.onboarding_tasks
      (company_id, case_id, employee_id, title, kind, form_section, document_type, policy_code, letter_kind, owner,
       required, condition, due_on, sort)
    select c.company_id, c.id, new.id, i.title, i.kind, i.form_section, i.document_type, i.policy_code,
           i.letter_kind, i.owner, i.required, i.condition, coalesce(new.probation_end - 14, new.join_date + 166), i.sort
    from public.onboarding_cases c
    join public.onboarding_template_items i on i.template_id = c.template_id and i.condition = 'probation'
    where c.employee_id = new.id and c.status = 'open'
      and not exists (select 1 from public.onboarding_tasks t where t.case_id = c.id and t.condition = 'probation');
  end if;
  -- The confirmation step is due 14 days before probation ends (or about 6 months after joining).
  update public.onboarding_tasks t
  set due_on = coalesce(new.probation_end - 14, new.join_date + 166)
  from public.onboarding_cases c
  where c.id = t.case_id and c.employee_id = new.id and c.status = 'open'
    and t.status in ('pending', 'rejected', 'submitted') and t.condition = 'probation'
    and t.due_on is distinct from coalesce(new.probation_end - 14, new.join_date + 166);
  return null;
end;
$$;
create trigger join_date_moved after update of join_date, probation_end, employment_type on public.employees
  for each row when (new.join_date is distinct from old.join_date or new.probation_end is distinct from old.probation_end
                     or new.employment_type is distinct from old.employment_type)
  execute function private.employees_join_date_moved();

-- Nominee shares: 100% per scheme (ESI has no shares); a minor needs a guardian. Checked at commit, so a set
-- of nominees can be replaced in one transaction.
create or replace function private.check_nominees(p_employee uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in
    select n.scheme, sum(n.share_percent) as total
    from public.nominees n
    where n.employee_id = p_employee and n.archived_at is null and n.scheme <> 'esi'
    group by n.scheme
  loop
    if r.total <> 100 then
      raise exception 'Nominee shares for % must add up to 100%% (now %)', upper(r.scheme), r.total || '%'
        using errcode = '23514', hint = 'nominee_shares';
    end if;
  end loop;
  if exists (
    select 1 from public.nominees n
    where n.employee_id = p_employee and n.archived_at is null and n.date_of_birth is not null
      and n.date_of_birth > (current_date - interval '18 years')::date and n.guardian_name is null
  ) then
    raise exception 'A nominee under 18 needs a guardian' using errcode = '23514', hint = 'nominee_guardian';
  end if;
end;
$$;

create or replace function private.nominees_check_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_nominees(new.employee_id);
  return null;
end;
$$;
create constraint trigger check_shares after insert or update on public.nominees
  deferrable initially deferred for each row execute function private.nominees_check_trigger();

-- A policy that someone has acknowledged cannot change: publish a new version instead.
create or replace function private.company_policies_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.body is distinct from old.body or new.title is distinct from old.title or new.code is distinct from old.code
      or new.version is distinct from old.version)
     and exists (select 1 from public.policy_acknowledgements a where a.policy_id = old.id) then
    raise exception 'People have acknowledged this version. Publish a new version instead.'
      using errcode = 'P0001', hint = 'policy_acknowledged';
  end if;
  return new;
end;
$$;
create trigger guard before update on public.company_policies
  for each row execute function private.company_policies_guard();

-------------------------------------------------------------------------------
-- Triggers: timestamps, no delete, audit
-------------------------------------------------------------------------------
create trigger set_updated_at before update on public.onboarding_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.onboarding_templates for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.onboarding_template_items for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.onboarding_cases for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.onboarding_tasks for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.letter_templates for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.company_policies for each row execute function private.set_updated_at();

create trigger no_delete before delete on public.emergency_contacts for each row execute function private.no_delete();
create trigger no_delete before delete on public.nominees for each row execute function private.no_delete();
create trigger no_delete before delete on public.employment_history for each row execute function private.no_delete();
create trigger no_delete before delete on public.onboarding_cases for each row execute function private.no_delete();
create trigger no_delete before delete on public.onboarding_tasks for each row execute function private.no_delete();
create trigger no_delete before delete on public.profile_submissions for each row execute function private.no_delete();
create trigger no_delete before delete on public.issued_letters for each row execute function private.no_delete();
create trigger no_delete before delete on public.company_policies for each row execute function private.no_delete();
create trigger no_delete before delete on public.policy_acknowledgements for each row execute function private.no_delete();
create trigger no_delete before delete on public.onboarding_templates for each row execute function private.no_delete();

create trigger audit after insert or update on public.onboarding_settings for each row execute function private.audit_row();
create trigger audit after insert or update on public.emergency_contacts for each row execute function private.audit_row('name', 'phone');
create trigger audit after insert or update on public.nominees for each row execute function private.audit_row('name', 'date_of_birth', 'guardian_name');
create trigger audit after insert or update on public.employment_history for each row execute function private.audit_row('last_ctc');
create trigger audit after insert or update on public.onboarding_templates for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.onboarding_template_items for each row execute function private.audit_row();
create trigger audit after insert or update on public.onboarding_cases for each row execute function private.audit_row();
create trigger audit after insert or update on public.onboarding_tasks for each row execute function private.audit_row();
create trigger audit after insert or update on public.profile_submissions for each row execute function private.audit_row('payload');
create trigger audit after insert or update on public.letter_templates for each row execute function private.audit_row();
create trigger audit after insert or update on public.issued_letters for each row execute function private.audit_row();
create trigger audit after insert or update on public.company_policies for each row execute function private.audit_row();
create trigger audit after insert or update on public.policy_acknowledgements for each row execute function private.audit_row();

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.onboarding_settings enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.nominees enable row level security;
alter table public.employment_history enable row level security;
alter table public.onboarding_templates enable row level security;
alter table public.onboarding_template_items enable row level security;
alter table public.onboarding_cases enable row level security;
alter table public.onboarding_tasks enable row level security;
alter table public.profile_submissions enable row level security;
alter table public.letter_templates enable row level security;
alter table public.issued_letters enable row level security;
alter table public.company_policies enable row level security;
alter table public.policy_acknowledgements enable row level security;

-- Configuration: admins write; admins and support read. Joiners read published policies of their company.
create policy onboarding_settings_select on public.onboarding_settings for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy onboarding_settings_update on public.onboarding_settings for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy onboarding_templates_select on public.onboarding_templates for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy onboarding_templates_write on public.onboarding_templates for all to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy onboarding_template_items_select on public.onboarding_template_items for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy onboarding_template_items_write on public.onboarding_template_items for all to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy letter_templates_select on public.letter_templates for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy letter_templates_write on public.letter_templates for all to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy company_policies_select on public.company_policies for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or (active and company_id in (select private.my_onboarding_company_ids())));
create policy company_policies_write on public.company_policies for all to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

-- Cases and tasks: the joiner, their manager, admins and support (read only).
create policy onboarding_cases_select on public.onboarding_cases for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids())
         or employee_id in (select private.my_report_ids())
         or company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy onboarding_tasks_select on public.onboarding_tasks for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids())
         or employee_id in (select private.my_report_ids())
         or company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));

-- Personal data: the person and admins only (like employee_private: not managers, not support).
create policy emergency_contacts_select on public.emergency_contacts for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));
create policy nominees_select on public.nominees for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));
create policy employment_history_select on public.employment_history for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));
create policy profile_submissions_select on public.profile_submissions for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));
create policy issued_letters_select on public.issued_letters for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));
create policy policy_acknowledgements_select on public.policy_acknowledgements for select to authenticated
  using (employee_id in (select private.my_onboarding_employee_ids()) or company_id in (select private.my_admin_company_ids()));

-------------------------------------------------------------------------------
-- Privileges
-------------------------------------------------------------------------------
revoke all on public.onboarding_settings, public.emergency_contacts, public.nominees, public.employment_history,
  public.onboarding_templates, public.onboarding_template_items, public.onboarding_cases, public.onboarding_tasks,
  public.profile_submissions, public.letter_templates, public.issued_letters, public.company_policies,
  public.policy_acknowledgements
  from anon, authenticated;

grant select on public.onboarding_settings, public.emergency_contacts, public.nominees, public.employment_history,
  public.onboarding_templates, public.onboarding_template_items, public.onboarding_cases, public.onboarding_tasks,
  public.profile_submissions, public.letter_templates, public.issued_letters, public.company_policies,
  public.policy_acknowledgements
  to authenticated;

grant update (invite_days_before, legal_name, registered_address, registration_no, signatory_name, signatory_designation)
  on public.onboarding_settings to authenticated;
grant insert (company_id, name, is_default, active), update (name, is_default, active) on public.onboarding_templates to authenticated;
grant insert (company_id, template_id, title, kind, form_section, document_type, policy_code, letter_kind, owner, required,
              due_offset_days, condition, sort),
      update (title, kind, form_section, document_type, policy_code, letter_kind, owner, required, due_offset_days, condition, sort),
      delete
  on public.onboarding_template_items to authenticated;
grant insert (company_id, kind, title, body, active), update (title, body, active) on public.letter_templates to authenticated;
grant insert (company_id, code, title, version, body, active), update (title, body, active) on public.company_policies to authenticated;

-------------------------------------------------------------------------------
-- Defaults for every company
-------------------------------------------------------------------------------
create or replace function private.create_onboarding_defaults(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_t uuid;
begin
  insert into public.onboarding_settings (company_id) values (p_company_id) on conflict do nothing;

  if not exists (select 1 from public.onboarding_templates where company_id = p_company_id) then
    insert into public.onboarding_templates (company_id, name, is_default)
    values (p_company_id, 'Standard joining (India)', true) returning id into v_t;

    insert into public.onboarding_template_items
      (company_id, template_id, sort, title, kind, form_section, document_type, policy_code, letter_kind, owner, required, due_offset_days, condition)
    values
      (p_company_id, v_t, 10,  'Personal details', 'form', 'personal', null, null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 20,  'Emergency contact', 'form', 'emergency', null, null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 30,  'PAN card', 'document', 'pan', 'pan_card', null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 40,  'Aadhaar (masked copy)', 'document', 'aadhaar', 'aadhaar_masked', null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 50,  'Passport-size photo', 'document', null, 'photo', null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 60,  'Bank details and cancelled cheque', 'document', 'bank', 'bank_proof', null, null, 'joiner', true, -3, null),
      (p_company_id, v_t, 70,  'Education certificate (highest qualification)', 'document', null, 'education', null, null, 'joiner', true, 7, null),
      (p_company_id, v_t, 80,  'Previous employer: relieving letter and last 3 payslips', 'document', null, 'previous_employment', null, null, 'joiner', false, 7, null),
      (p_company_id, v_t, 90,  'Previous employment history', 'form', 'history', null, null, null, 'joiner', false, 7, null),
      (p_company_id, v_t, 100, 'PF declaration (Form 11)', 'document', 'statutory', 'pf_form_11', null, null, 'joiner', true, 3, null),
      (p_company_id, v_t, 110, 'PF and EPS nomination (Form 2)', 'document', 'nominees_pf', 'pf_form_2', null, null, 'joiner', true, 30, null),
      (p_company_id, v_t, 120, 'Gratuity nomination (Form F)', 'document', 'nominees_gratuity', 'gratuity_form_f', null, null, 'joiner', true, 30, null),
      (p_company_id, v_t, 130, 'ESIC family declaration (if ESI applies)', 'document', 'nominees_esi', 'esic_declaration', null, null, 'joiner', false, 10, null),
      (p_company_id, v_t, 140, 'Consent to background verification', 'acknowledgement', null, null, 'bgv_consent', null, 'joiner', true, -5, null),
      (p_company_id, v_t, 150, 'Background verification report', 'document', null, 'bgv_report', null, null, 'admin', false, 30, null),
      (p_company_id, v_t, 160, 'Issue appointment letter', 'letter', null, null, null, 'appointment', 'admin', true, 0, null),
      (p_company_id, v_t, 170, 'Acknowledge appointment letter', 'acknowledgement', null, null, null, 'appointment', 'joiner', true, 3, null),
      (p_company_id, v_t, 180, 'Data privacy notice', 'acknowledgement', null, null, 'data_privacy_notice', null, 'joiner', true, -3, null),
      (p_company_id, v_t, 190, 'Code of conduct', 'acknowledgement', null, null, 'code_of_conduct', null, 'joiner', true, 3, null),
      (p_company_id, v_t, 200, 'POSH policy', 'acknowledgement', null, null, 'posh_policy', null, 'joiner', true, 3, null),
      (p_company_id, v_t, 210, 'Set up salary structure', 'task', null, null, null, null, 'admin', true, 0, null),
      (p_company_id, v_t, 220, 'Generate or link UAN; enter ESIC number', 'task', null, null, null, null, 'admin', true, 10, null),
      (p_company_id, v_t, 230, 'Issue laptop and accessories', 'task', null, null, null, null, 'it', false, 0, null),
      (p_company_id, v_t, 240, 'Create email and system accounts', 'task', null, null, null, null, 'it', false, 0, null),
      (p_company_id, v_t, 250, 'Manager welcome and first-week plan', 'task', null, null, null, null, 'manager', false, 0, null),
      (p_company_id, v_t, 260, 'Probation review', 'task', null, null, null, null, 'manager', true, 0, 'probation');
  end if;

  insert into public.letter_templates (company_id, kind, title, body)
  select p_company_id, k.kind, k.title, k.body
  from (values
    ('appointment', 'Appointment letter', $body$Ref: {{letter.reference}}
Date: {{letter.date}}

{{employee.name}}
{{employee.address}}

Dear {{employee.name}},

Subject: Appointment as {{employee.designation}}

We are pleased to appoint you as {{employee.designation}} ({{employee.grade}}, {{employee.skill_category}}) in {{employee.department}} with {{company.legal_name}}, on the following terms.

1. Date of joining: {{employee.join_date}}. Place of work: {{employee.work_state}}.
2. Employment type: {{employee.employment_type}}.{{employee.term_line}}
3. Wages: a monthly gross of {{wages.gross}}, made up as follows:
{{wages.lines}}
4. Working hours: {{work.hours_per_day}} hours a day. Weekly off: {{work.weekly_offs}}.
5. Leave: {{leave.entitlement}}.
6. Social security: Provident Fund {{benefits.pf}}; ESI {{benefits.esi}}; gratuity as per the Code on Social Security, 2020.
7. Notice period: {{employee.notice_days}} days on either side, after confirmation.
8. You will follow the company's policies, including its code of conduct, POSH and data privacy policies, as amended from time to time.

Please sign and return a copy of this letter, or acknowledge it in the HRMS app, as your acceptance.

For {{company.legal_name}}
{{company.signatory_name}}
{{company.signatory_designation}}

{{company.legal_name}} · {{company.registered_address}} · {{company.registration_no}}$body$),
    ('confirmation', 'Confirmation letter', $body$Ref: {{letter.reference}}
Date: {{letter.date}}

{{employee.name}}

Dear {{employee.name}},

Subject: Confirmation of employment

Further to your appointment as {{employee.designation}} on {{employee.join_date}}, we are pleased to confirm your employment with {{company.legal_name}} with effect from {{employee.probation_end}}.

All other terms of your appointment letter remain unchanged. Your notice period is {{employee.notice_days}} days on either side.

For {{company.legal_name}}
{{company.signatory_name}}
{{company.signatory_designation}}$body$)
  ) as k (kind, title, body)
  where not exists (select 1 from public.letter_templates l where l.company_id = p_company_id and l.kind = k.kind);

  -- Policies start as drafts: the company reviews the text and publishes it before joiners can acknowledge it.
  insert into public.company_policies (company_id, code, title, body)
  select p_company_id, p.code, p.title, p.body
  from (values
    ('data_privacy_notice', 'Data privacy notice', $body$We collect the personal data you give us during joining (identity and contact details, PAN, the last four digits of Aadhaar with a masked copy, bank details, nominees, education and previous employment) to employ you, pay you and meet our legal duties under labour, social security and tax law.

Who sees it: HR and company administrators, and service providers who process it for us under contract (for example payroll, background verification). Your manager sees only your job details.

How long: for as long as you work here and afterwards for as long as the law requires us to keep employment, wage, PF, ESI and tax records. Optional data is erased when it is no longer needed.

Your rights: you can ask to see or correct your data, and raise a grievance with HR. [Company: add the contact for privacy questions and review this text before publishing.]$body$),
    ('bgv_consent', 'Consent to background verification', $body$I consent to the company, or an agency acting for it, verifying my identity, address, education and previous employment, using the details and documents I provide, for the purpose of my employment. [Company: describe the checks you run, the agency, and how long reports are kept, before publishing.]$body$),
    ('code_of_conduct', 'Code of conduct', $body$[Company: paste your code of conduct here before publishing.]$body$),
    ('posh_policy', 'Prevention of sexual harassment (POSH) policy', $body$[Company: paste your POSH policy, including the Internal Committee members and how to raise a complaint, before publishing.]$body$)
  ) as p (code, title, body)
  where not exists (select 1 from public.company_policies c where c.company_id = p_company_id and c.code = p.code);
end;
$$;

create or replace function private.companies_onboarding_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_onboarding_defaults(new.id);
  return null;
end;
$$;
create trigger onboarding_defaults after insert on public.companies
  for each row execute function private.companies_onboarding_defaults();

select private.create_onboarding_defaults(id) from public.companies;

-------------------------------------------------------------------------------
-- Cases
-------------------------------------------------------------------------------

-- Copy a template into a new case. No permission check: callers check first.
create or replace function private.open_onboarding_case(p_employee uuid, p_template uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_tpl public.onboarding_templates;
  v_case uuid;
begin
  select * into v_emp from public.employees where id = p_employee;
  select * into v_tpl from public.onboarding_templates where id = p_template and company_id = v_emp.company_id;
  if v_tpl.id is null or not v_tpl.active then
    raise exception 'Choose an active onboarding template' using errcode = 'P0001', hint = 'no_template';
  end if;
  if exists (select 1 from public.onboarding_cases where employee_id = p_employee and status = 'open') then
    raise exception 'This person already has onboarding in progress' using errcode = 'P0001', hint = 'case_open';
  end if;

  insert into public.onboarding_cases (company_id, employee_id, template_id, template_name)
  values (v_emp.company_id, p_employee, v_tpl.id, v_tpl.name) returning id into v_case;

  insert into public.onboarding_tasks
    (company_id, case_id, employee_id, title, kind, form_section, document_type, policy_code, letter_kind, owner,
     required, condition, due_on, sort)
  select v_emp.company_id, v_case, p_employee, i.title, i.kind, i.form_section, i.document_type, i.policy_code,
         i.letter_kind, i.owner, i.required, i.condition,
         case when i.condition = 'probation' then coalesce(v_emp.probation_end - 14, v_emp.join_date + 166)
              else v_emp.join_date + i.due_offset_days end,
         i.sort
  from public.onboarding_template_items i
  where i.template_id = v_tpl.id
    and (i.condition is null
         or (i.condition = 'probation' and (v_emp.employment_type = 'probation' or v_emp.probation_end is not null)));

  return v_case;
end;
$$;

create or replace function public.start_onboarding(p_employee_id uuid, p_template_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_company uuid; v_tpl uuid := p_template_id;
begin
  select company_id into v_company from public.employees where id = p_employee_id;
  if v_company is null or not (private.is_trusted() or public.is_company_admin(v_company)) then
    raise exception 'Only an admin can start onboarding' using errcode = '42501';
  end if;
  if v_tpl is null then
    select id into v_tpl from public.onboarding_templates where company_id = v_company and is_default;
  end if;
  return private.open_onboarding_case(p_employee_id, v_tpl);
end;
$$;

-- New joiners (join date from a week ago onwards) get the default checklist automatically.
create or replace function private.employees_start_onboarding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_tpl uuid;
begin
  if new.join_date >= private.company_today(new.company_id) - 7 then
    select id into v_tpl from public.onboarding_templates where company_id = new.company_id and is_default and active;
    if v_tpl is not null then
      perform private.open_onboarding_case(new.id, v_tpl);
    end if;
  end if;
  return null;
end;
$$;
create trigger start_onboarding after insert on public.employees
  for each row execute function private.employees_start_onboarding();

-- Lock a task with its case and check the caller may act on it as the joiner.
create or replace function private.joiner_task(p_task uuid)
returns public.onboarding_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare v_task public.onboarding_tasks;
begin
  select t.* into v_task from public.onboarding_tasks t where t.id = p_task for update;
  if v_task.id is null or v_task.employee_id not in (select private.my_onboarding_employee_ids()) then
    raise exception 'Task not found' using errcode = '42501';
  end if;
  if v_task.owner <> 'joiner' then
    raise exception 'This task is not yours to complete' using errcode = '42501';
  end if;
  if not exists (select 1 from public.onboarding_cases c where c.id = v_task.case_id and c.status = 'open') then
    raise exception 'This onboarding is closed' using errcode = 'P0001', hint = 'case_closed';
  end if;
  if v_task.status in ('verified', 'waived') then
    raise exception 'This task is already done' using errcode = 'P0001', hint = 'task_done';
  end if;
  return v_task;
end;
$$;

-- Submitted once everything the task asks for is there (the form, the file, or both).
create or replace function private.refresh_task_status(p_task uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.onboarding_tasks t
  set status = case
        when (t.document_type is null or t.document_id is not null)
         and (t.form_section is null or exists (
               select 1 from public.profile_submissions s where s.id = t.submission_id and s.status = 'submitted'))
        then 'submitted'
        when t.status = 'rejected' then 'rejected'
        else 'pending' end,
      reason = case
        when (t.document_type is null or t.document_id is not null)
         and (t.form_section is null or exists (
               select 1 from public.profile_submissions s where s.id = t.submission_id and s.status = 'submitted'))
        then null else t.reason end
  where t.id = p_task and t.status not in ('verified', 'waived');
$$;

-------------------------------------------------------------------------------
-- Profile submissions
-------------------------------------------------------------------------------

-- Write an approved (or, for validation, a trial) submission into the person's records.
create or replace function private.apply_submission(p_employee uuid, p_section text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_schemes text[];
  v_item jsonb;
  v_list jsonb;
begin
  select company_id into v_company from public.employees where id = p_employee;

  if p_section in ('personal', 'pan', 'aadhaar', 'bank', 'statutory') then
    insert into public.employee_private (employee_id, company_id) values (p_employee, v_company) on conflict do nothing;
  end if;

  if p_section = 'personal' then
    update public.employee_private set
      date_of_birth = (p_payload ->> 'date_of_birth')::date,
      marital_status = nullif(p_payload ->> 'marital_status', ''),
      father_or_spouse_name = nullif(trim(p_payload ->> 'father_or_spouse_name'), ''),
      blood_group = nullif(p_payload ->> 'blood_group', ''),
      personal_email = nullif(lower(trim(p_payload ->> 'personal_email')), ''),
      address_current = nullif(trim(p_payload ->> 'address_current'), ''),
      address_permanent = nullif(trim(p_payload ->> 'address_permanent'), '')
    where employee_id = p_employee;
    if nullif(trim(p_payload ->> 'phone'), '') is not null then
      update public.profiles set phone = trim(p_payload ->> 'phone')
      where id = (select m.user_id from public.employees e join public.memberships m on m.id = e.membership_id where e.id = p_employee);
    end if;
  elsif p_section = 'pan' then
    update public.employee_private set pan = p_payload ->> 'pan', pan_last4 = p_payload ->> 'pan_last4'
    where employee_id = p_employee;
  elsif p_section = 'aadhaar' then
    update public.employee_private set aadhaar_last4 = p_payload ->> 'aadhaar_last4' where employee_id = p_employee;
  elsif p_section = 'bank' then
    update public.employee_private set
      bank_account = p_payload ->> 'bank_account',
      bank_account_last4 = p_payload ->> 'bank_account_last4',
      ifsc = upper(p_payload ->> 'ifsc')
    where employee_id = p_employee;
  elsif p_section = 'statutory' then
    update public.employee_private set
      uan = nullif(p_payload ->> 'uan', ''),
      previous_pf_member_id = nullif(upper(p_payload ->> 'previous_pf_member_id'), ''),
      international_worker = coalesce((p_payload ->> 'international_worker')::boolean, false)
    where employee_id = p_employee;
  elsif p_section = 'emergency' then
    v_list := p_payload -> 'contacts';
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) not between 1 and 3 then
      raise exception 'Give one to three emergency contacts' using errcode = 'P0001';
    end if;
    update public.emergency_contacts set archived_at = now() where employee_id = p_employee and archived_at is null;
    for v_item in select * from jsonb_array_elements(v_list) loop
      insert into public.emergency_contacts (company_id, employee_id, name, relationship, phone)
      values (v_company, p_employee, trim(v_item ->> 'name'), trim(v_item ->> 'relationship'), trim(v_item ->> 'phone'));
    end loop;
  elsif p_section in ('nominees_pf', 'nominees_gratuity', 'nominees_esi') then
    v_schemes := case p_section when 'nominees_pf' then array['pf', 'eps'] when 'nominees_gratuity' then array['gratuity']
                 else array['esi'] end;
    v_list := p_payload -> 'nominees';
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) not between 1 and 10 then
      raise exception 'Give at least one nominee' using errcode = 'P0001';
    end if;
    update public.nominees set archived_at = now()
    where employee_id = p_employee and archived_at is null and scheme = any (v_schemes);
    for v_item in select * from jsonb_array_elements(v_list) loop
      if not (coalesce(v_item ->> 'scheme', v_schemes[1]) = any (v_schemes)) then
        raise exception 'Unexpected scheme for this form' using errcode = 'P0001';
      end if;
      insert into public.nominees (company_id, employee_id, scheme, name, relationship, date_of_birth, share_percent, guardian_name)
      values (v_company, p_employee, coalesce(v_item ->> 'scheme', v_schemes[1]), trim(v_item ->> 'name'),
              trim(v_item ->> 'relationship'), nullif(v_item ->> 'date_of_birth', '')::date,
              nullif(v_item ->> 'share_percent', '')::numeric, nullif(trim(v_item ->> 'guardian_name'), ''));
    end loop;
    perform private.check_nominees(p_employee);
  elsif p_section = 'history' then
    v_list := p_payload -> 'jobs';
    if jsonb_typeof(v_list) <> 'array' or jsonb_array_length(v_list) > 10 then
      raise exception 'Give at most ten previous jobs' using errcode = 'P0001';
    end if;
    update public.employment_history set archived_at = now() where employee_id = p_employee and archived_at is null;
    for v_item in select * from jsonb_array_elements(v_list) loop
      insert into public.employment_history (company_id, employee_id, employer, designation, from_date, to_date, last_ctc, reason_for_leaving)
      values (v_company, p_employee, trim(v_item ->> 'employer'), nullif(trim(v_item ->> 'designation'), ''),
              (v_item ->> 'from_date')::date, nullif(v_item ->> 'to_date', '')::date,
              nullif(v_item ->> 'last_ctc', '')::numeric, nullif(trim(v_item ->> 'reason_for_leaving'), ''));
    end loop;
  else
    raise exception 'Unknown form' using errcode = 'P0001';
  end if;
end;
$$;

-- The joiner saves a form for a task. It is checked now (written and rolled back) and applied when an admin
-- approves the task. A newer save replaces an earlier one that is still waiting.
create or replace function public.save_onboarding_form(p_task_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.onboarding_tasks;
  v_id uuid;
begin
  v_task := private.joiner_task(p_task_id);
  if v_task.form_section is null then
    raise exception 'This task has no form' using errcode = 'P0001';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Fill in the form' using errcode = 'P0001';
  end if;
  if (p_payload ? 'pan' and (p_payload ->> 'pan') not like 'v1:%')
     or (p_payload ? 'bank_account' and (p_payload ->> 'bank_account') not like 'v1:%') then
    raise exception 'PAN and bank account must be encrypted' using errcode = 'P0001';
  end if;

  -- Trial run: every check the real write will meet, then undo it.
  begin
    perform private.apply_submission(v_task.employee_id, v_task.form_section, p_payload);
    raise exception using errcode = 'HR001';
  exception when sqlstate 'HR001' then null;
  end;

  update public.profile_submissions set status = 'withdrawn'
  where task_id = v_task.id and status = 'submitted';
  insert into public.profile_submissions (company_id, employee_id, task_id, section, payload)
  values (v_task.company_id, v_task.employee_id, v_task.id, v_task.form_section, p_payload)
  returning id into v_id;
  update public.onboarding_tasks set submission_id = v_id where id = v_task.id;
  perform private.refresh_task_status(v_task.id);
  return v_id;
end;
$$;

-- A file for a task: the joiner's own, or an admin's (an admin-owned task is done when the admin attaches it).
-- The server first asks onboarding_upload_allowed, then uploads, then calls attach_onboarding_document with the path.
create or replace function public.onboarding_upload_allowed(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.onboarding_tasks t join public.onboarding_cases c on c.id = t.case_id
    where t.id = p_task_id and c.status = 'open' and t.document_type is not null and t.status not in ('verified', 'waived')
      and ((t.owner = 'joiner' and t.employee_id in (select private.my_onboarding_employee_ids()))
           or public.is_company_admin(t.company_id))
  );
$$;

create or replace function public.attach_onboarding_document(p_task_id uuid, p_title text, p_storage_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.onboarding_tasks;
  v_admin boolean;
  v_doc uuid;
begin
  select * into v_task from public.onboarding_tasks where id = p_task_id for update;
  if v_task.id is null or not public.onboarding_upload_allowed(p_task_id) then
    raise exception 'Task not found' using errcode = '42501';
  end if;
  v_admin := public.is_company_admin(v_task.company_id);
  if v_task.owner <> 'joiner' and not v_admin then
    raise exception 'This task is not yours to complete' using errcode = '42501';
  end if;

  if v_task.document_id is not null then
    update public.documents set archived_at = now() where id = v_task.document_id and archived_at is null;
  end if;
  insert into public.documents (company_id, employee_id, type, title, storage_path)
  values (v_task.company_id, v_task.employee_id, v_task.document_type, coalesce(nullif(trim(p_title), ''), v_task.title),
          p_storage_path)
  returning id into v_doc;
  update public.onboarding_tasks set document_id = v_doc where id = v_task.id;

  if v_task.owner <> 'joiner' then
    update public.onboarding_tasks
    set status = 'verified', reviewed_by = auth.uid(), reviewed_at = now(), completed_by = auth.uid(), reason = null
    where id = v_task.id;
  else
    perform private.refresh_task_status(v_task.id);
  end if;
  return v_doc;
end;
$$;

-- The joiner acknowledges a policy or a letter.
create or replace function public.acknowledge_onboarding_task(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.onboarding_tasks;
  v_policy uuid;
  v_letter uuid;
begin
  v_task := private.joiner_task(p_task_id);
  if v_task.kind <> 'acknowledgement' then
    raise exception 'This task is not an acknowledgement' using errcode = 'P0001';
  end if;
  if v_task.policy_code is not null then
    select id into v_policy from public.company_policies
    where company_id = v_task.company_id and code = v_task.policy_code and active
    order by version desc limit 1;
    if v_policy is null then
      raise exception 'The company has not published this policy yet' using errcode = 'P0001', hint = 'policy_unpublished';
    end if;
    insert into public.policy_acknowledgements (company_id, employee_id, policy_id)
    values (v_task.company_id, v_task.employee_id, v_policy) on conflict do nothing;
  else
    select id into v_letter from public.issued_letters
    where employee_id = v_task.employee_id and kind = v_task.letter_kind
    order by issued_at desc limit 1;
    if v_letter is null then
      raise exception 'Your letter has not been issued yet' using errcode = 'P0001', hint = 'letter_not_issued';
    end if;
    update public.issued_letters set acknowledged_at = now() where id = v_letter and acknowledged_at is null;
  end if;
  update public.onboarding_tasks set status = 'verified', completed_by = auth.uid(), reviewed_at = now(), reason = null
  where id = v_task.id;
end;
$$;

-- Admin, IT and manager tasks: done by an admin, or by the manager for manager tasks.
create or replace function public.complete_onboarding_task(p_task_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_task public.onboarding_tasks; v_manager boolean;
begin
  select * into v_task from public.onboarding_tasks where id = p_task_id for update;
  if v_task.id is null then
    raise exception 'Task not found' using errcode = '42501';
  end if;
  v_manager := v_task.owner = 'manager' and v_task.employee_id in (select private.my_report_ids());
  if not (public.is_company_admin(v_task.company_id) or v_manager) then
    raise exception 'Only an admin or the manager can complete this task' using errcode = '42501';
  end if;
  if v_task.kind <> 'task' then
    raise exception 'This task is completed by the person joining or by issuing the letter' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.onboarding_cases c where c.id = v_task.case_id and c.status = 'open') then
    raise exception 'This onboarding is closed' using errcode = 'P0001', hint = 'case_closed';
  end if;
  if v_task.status in ('verified', 'waived') then
    raise exception 'This task is already done' using errcode = 'P0001', hint = 'task_done';
  end if;
  update public.onboarding_tasks
  set status = 'verified', note = nullif(trim(p_note), ''), completed_by = auth.uid(), reviewed_by = auth.uid(),
      reviewed_at = now(), reason = null
  where id = v_task.id;
end;
$$;

-- Admin review of a joiner's task: verify (applies the form), reject (with a reason) or waive (with a reason).
create or replace function public.review_onboarding_task(
  p_task_id uuid,
  p_decision text,
  p_reason text default null,
  p_confirm_masked boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.onboarding_tasks;
  v_sub public.profile_submissions;
  v_user uuid;
begin
  select * into v_task from public.onboarding_tasks where id = p_task_id for update;
  if v_task.id is null or not public.is_company_admin(v_task.company_id) then
    raise exception 'Only an admin can review onboarding' using errcode = '42501';
  end if;
  if not exists (select 1 from public.onboarding_cases c where c.id = v_task.case_id and c.status = 'open') then
    raise exception 'This onboarding is closed' using errcode = 'P0001', hint = 'case_closed';
  end if;
  if v_task.status in ('verified', 'waived') then
    raise exception 'This task is already done' using errcode = 'P0001', hint = 'task_done';
  end if;
  if p_decision in ('reject', 'waive') and length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason' using errcode = 'P0001', hint = 'reason_required';
  end if;
  select * into v_sub from public.profile_submissions where id = v_task.submission_id;

  if p_decision = 'verify' then
    if v_task.status <> 'submitted' then
      raise exception 'Nothing has been submitted for this task yet' using errcode = 'P0001', hint = 'not_submitted';
    end if;
    if v_task.document_type = 'aadhaar_masked' and not coalesce(p_confirm_masked, false) then
      raise exception 'Confirm that the first 8 digits of the Aadhaar number are masked, or reject the copy'
        using errcode = 'P0001', hint = 'aadhaar_unmasked';
    end if;
    if v_sub.id is not null and v_sub.status = 'submitted' then
      perform private.apply_submission(v_task.employee_id, v_sub.section, v_sub.payload);
      update public.profile_submissions set status = 'approved', decided_by = auth.uid(), decided_at = now()
      where id = v_sub.id;
    end if;
    update public.onboarding_tasks
    set status = 'verified', reviewed_by = auth.uid(), reviewed_at = now(), reason = null
    where id = v_task.id;
  elsif p_decision = 'reject' then
    if v_sub.id is not null and v_sub.status = 'submitted' then
      update public.profile_submissions set status = 'rejected', decided_by = auth.uid(), decided_at = now(),
        note = trim(p_reason)
      where id = v_sub.id;
    end if;
    update public.onboarding_tasks
    set status = 'rejected', reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
    where id = v_task.id;
    select m.user_id into v_user from public.employees e join public.memberships m on m.id = e.membership_id
    where e.id = v_task.employee_id;
    perform private.notify(v_task.company_id, v_user, 'onboarding.task_rejected',
      'Please look again at: ' || v_task.title, '/welcome');
  elsif p_decision = 'waive' then
    if v_sub.id is not null and v_sub.status = 'submitted' then
      update public.profile_submissions set status = 'withdrawn' where id = v_sub.id;
    end if;
    update public.onboarding_tasks
    set status = 'waived', reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
    where id = v_task.id;
  else
    raise exception 'Unknown decision' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.complete_onboarding(p_case_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_case public.onboarding_cases; v_open int;
begin
  select * into v_case from public.onboarding_cases where id = p_case_id for update;
  if v_case.id is null or not public.is_company_admin(v_case.company_id) then
    raise exception 'Only an admin can complete onboarding' using errcode = '42501';
  end if;
  if v_case.status <> 'open' then
    raise exception 'This onboarding is closed' using errcode = 'P0001', hint = 'case_closed';
  end if;
  select count(*) into v_open from public.onboarding_tasks
  where case_id = p_case_id and required and status not in ('verified', 'waived');
  if v_open > 0 then
    raise exception '% required task(s) are still open. Finish or waive them first.', v_open
      using errcode = 'P0001', hint = 'tasks_open';
  end if;
  update public.onboarding_cases set status = 'completed', completed_at = now(), completed_by = auth.uid()
  where id = p_case_id;
end;
$$;

create or replace function public.cancel_onboarding(p_case_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_case public.onboarding_cases;
begin
  select * into v_case from public.onboarding_cases where id = p_case_id for update;
  if v_case.id is null or not public.is_company_admin(v_case.company_id) then
    raise exception 'Only an admin can cancel onboarding' using errcode = '42501';
  end if;
  if v_case.status <> 'open' then
    raise exception 'This onboarding is closed' using errcode = 'P0001', hint = 'case_closed';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason' using errcode = 'P0001', hint = 'reason_required';
  end if;
  update public.onboarding_cases set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_case_id;
end;
$$;

-------------------------------------------------------------------------------
-- Letters
-------------------------------------------------------------------------------

-- An admin issues a letter (the server has rendered and stored the PDF). Closes the "issue letter" task.
create or replace function public.issue_letter(
  p_employee_id uuid,
  p_kind text,
  p_title text,
  p_storage_path text,
  p_reference_no text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_doc uuid;
  v_letter uuid;
  v_tpl uuid;
begin
  select * into v_emp from public.employees where id = p_employee_id;
  if v_emp.id is null or not public.is_company_admin(v_emp.company_id) then
    raise exception 'Only an admin can issue letters' using errcode = '42501';
  end if;
  if p_kind not in ('appointment', 'confirmation') then
    raise exception 'Unknown letter' using errcode = 'P0001';
  end if;
  select id into v_tpl from public.letter_templates where company_id = v_emp.company_id and kind = p_kind and active;

  insert into public.documents (company_id, employee_id, type, title, storage_path)
  values (v_emp.company_id, v_emp.id, p_kind || '_letter', p_title, p_storage_path)
  returning id into v_doc;
  insert into public.issued_letters (company_id, employee_id, kind, template_id, document_id, reference_no)
  values (v_emp.company_id, v_emp.id, p_kind, v_tpl, v_doc, p_reference_no)
  returning id into v_letter;

  update public.onboarding_tasks t
  set status = 'verified', document_id = v_doc, completed_by = auth.uid(), reviewed_by = auth.uid(), reviewed_at = now(),
      reason = null
  from public.onboarding_cases c
  where c.id = t.case_id and c.status = 'open' and t.employee_id = v_emp.id and t.kind = 'letter'
    and t.letter_kind = p_kind and t.status not in ('verified', 'waived');

  perform private.notify(v_emp.company_id,
    (select m.user_id from public.memberships m where m.id = v_emp.membership_id),
    'onboarding.letter_issued', 'Your ' || p_kind || ' letter is ready', '/welcome');
  return v_letter;
end;
$$;

-- The employee acknowledges a letter (also outside onboarding, e.g. a confirmation letter).
create or replace function public.acknowledge_letter(p_letter_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_letter public.issued_letters;
begin
  select * into v_letter from public.issued_letters where id = p_letter_id for update;
  if v_letter.id is null or v_letter.employee_id not in (select private.my_onboarding_employee_ids()) then
    raise exception 'Letter not found' using errcode = '42501';
  end if;
  update public.issued_letters set acknowledged_at = coalesce(acknowledged_at, now()) where id = p_letter_id;
  update public.onboarding_tasks t
  set status = 'verified', completed_by = auth.uid(), reviewed_at = now(), reason = null
  from public.onboarding_cases c
  where c.id = t.case_id and c.status = 'open' and t.employee_id = v_letter.employee_id and t.kind = 'acknowledgement'
    and t.letter_kind = v_letter.kind and t.status not in ('verified', 'waived');
end;
$$;

-------------------------------------------------------------------------------
-- Companies list for the session: includes companies where I am pre-joining
-------------------------------------------------------------------------------
drop function public.my_companies();
create function public.my_companies()
returns table (
  company_id uuid,
  name text,
  slug text,
  company_status public.company_status,
  timezone text,
  role public.member_role,
  pre_joining boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.slug, c.status, c.timezone, m.role, m.status = 'pre_joining'
  from public.memberships m
  join public.companies c on c.id = m.company_id
  where m.user_id = (select auth.uid()) and m.status in ('active', 'pre_joining')
  order by c.name;
$$;

-------------------------------------------------------------------------------
-- Daily job: let joiners in on their join date; remind people of tasks due soon or overdue
-------------------------------------------------------------------------------
create or replace function private.run_onboarding_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_ids uuid[];
begin
  update public.memberships m set status = 'active'
  from public.employees e
  where e.membership_id = m.id and m.status = 'pre_joining' and e.join_date <= private.company_today(m.company_id);

  -- One reminder per person per day, on the day a task is 2 days from due, on the due date, and weekly after.
  select coalesce(array_agg(t.id), '{}') into v_ids
  from public.onboarding_tasks t
  join public.onboarding_cases c on c.id = t.case_id and c.status = 'open'
  cross join lateral (select private.company_today(t.company_id) as today) d
  where t.status in ('pending', 'rejected')
    and (t.last_reminded_on is null or t.last_reminded_on < d.today)
    and (t.due_on = d.today + 2 or t.due_on = d.today or (t.due_on < d.today and (d.today - t.due_on) % 7 = 0));

  update public.onboarding_tasks t set last_reminded_on = private.company_today(t.company_id) where t.id = any (v_ids);

  for r in
    with recipients as (
      select t.company_id, m.user_id, t.owner
      from public.onboarding_tasks t join public.employees e on e.id = t.employee_id
      join public.memberships m on m.id = e.membership_id
      where t.id = any (v_ids) and t.owner = 'joiner' and m.status in ('active', 'pre_joining')
      union all
      select t.company_id, m.user_id, t.owner
      from public.onboarding_tasks t
      join public.memberships m on m.company_id = t.company_id and m.role = 'admin' and m.status = 'active'
      where t.id = any (v_ids) and t.owner in ('admin', 'it')
      union all
      select t.company_id, mm.user_id, t.owner
      from public.onboarding_tasks t join public.employees e on e.id = t.employee_id
      join public.employees mgr on mgr.id = e.manager_id join public.memberships mm on mm.id = mgr.membership_id
      where t.id = any (v_ids) and t.owner = 'manager' and mm.status = 'active'
    )
    select x.company_id, x.user_id, count(*) as n, bool_or(x.owner = 'joiner') as mine
    from recipients x
    group by x.company_id, x.user_id
  loop
    perform private.notify(r.company_id, r.user_id, 'onboarding.tasks_due',
      r.n || ' onboarding task' || case when r.n = 1 then ' is' else 's are' end || ' due',
      case when r.mine then '/welcome' else '/onboarding' end);
  end loop;
end;
$$;

select cron.schedule('hrms-onboarding-daily', '35 18 * * *', 'select private.run_onboarding_jobs()');

-------------------------------------------------------------------------------
-- Function privileges
-------------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
grant execute on function
  private.is_trusted(), private.has_aal2(), private.is_valid_timezone(text),
  private.has_active_admin(uuid), private.can_read_profile(uuid),
  private.valid_weekly_offs(jsonb), private.is_own_employee(uuid),
  private.can_see_leave_of(uuid), private.my_membership(uuid), private.task_project(uuid),
  private.can_see_time_of(uuid), private.can_admin_attendance(uuid),
  private.run_released(uuid), private.has_released_item(uuid), private.item_visible(uuid),
  private.my_member_company_ids(), private.my_admin_company_ids(), private.my_support_company_ids(),
  private.my_membership_ids(), private.my_employee_ids(), private.time_visible_employee_ids(),
  private.leave_visible_employee_ids(), private.my_approver_timesheet_ids(), private.visible_payroll_item_ids(),
  private.no_aadhaar(text), private.my_onboarding_employee_ids(), private.my_onboarding_company_ids(),
  private.my_report_ids()
  to authenticated;

revoke execute on function
  public.my_onboarding_employee_id(uuid), public.start_onboarding(uuid, uuid), public.save_onboarding_form(uuid, jsonb),
  public.onboarding_upload_allowed(uuid), public.attach_onboarding_document(uuid, text, text),
  public.acknowledge_onboarding_task(uuid), public.complete_onboarding_task(uuid, text),
  public.review_onboarding_task(uuid, text, text, boolean), public.complete_onboarding(uuid),
  public.cancel_onboarding(uuid, text), public.issue_letter(uuid, text, text, text, text), public.acknowledge_letter(uuid),
  public.my_companies()
  from public, anon;
grant execute on function
  public.my_onboarding_employee_id(uuid), public.start_onboarding(uuid, uuid), public.save_onboarding_form(uuid, jsonb),
  public.onboarding_upload_allowed(uuid), public.attach_onboarding_document(uuid, text, text),
  public.acknowledge_onboarding_task(uuid), public.complete_onboarding_task(uuid, text),
  public.review_onboarding_task(uuid, text, text, boolean), public.complete_onboarding(uuid),
  public.cancel_onboarding(uuid, text), public.issue_letter(uuid, text, text, text, text), public.acknowledge_letter(uuid),
  public.my_companies()
  to authenticated;
grant execute on all functions in schema public to service_role;
