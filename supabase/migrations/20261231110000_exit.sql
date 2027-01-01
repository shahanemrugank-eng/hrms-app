-- Module 11: exit and separation.
--
-- A separation (resignation by the employee, or any type recorded by an admin) is accepted by the approver or an
-- admin, who fixes the last day. Acceptance copies the company's checklist; three tasks close themselves (assets,
-- expenses, leave after the last day). The full and final settlement (F&F) is calculated in TypeScript from
-- fnf_inputs() (deterministic, hashed), stored by save_fnf_compute() and approved like a payroll run. Approval
-- freezes the person's final month (employee_payroll_locks), writes the leave encashment debit, and settles open
-- claims, advances and asset recoveries. A daily job sets the exit date and deactivates the membership after the
-- last day (reports move to the chosen replacement, else to the leaver's manager).
-- Nothing is deleted, except optional personal data erased after the retention period (logged).

alter type public.leave_ledger_kind add value if not exists 'encashment';

-------------------------------------------------------------------------------
-- Additions to earlier modules
-------------------------------------------------------------------------------
alter table public.leave_types add column encash_on_exit boolean not null default false;
grant insert (encash_on_exit), update (encash_on_exit) on public.leave_types to authenticated;
-- Earned / privilege leave is encashable on exit by default (decision 3); casual and sick leave are not.
update public.leave_types set encash_on_exit = true where upper(code) in ('EL', 'PL') and paid;

alter table public.expense_claims drop constraint expense_claims_reimbursed_via_check;
alter table public.expense_claims add constraint expense_claims_reimbursed_via_check
  check (reimbursed_via is null or reimbursed_via in ('payroll', 'bank', 'final_settlement'));

-- Letters: relieving and experience letters join appointment and confirmation.
alter table public.letter_templates drop constraint letter_templates_kind_check;
alter table public.letter_templates add constraint letter_templates_kind_check
  check (kind in ('appointment', 'confirmation', 'relieving', 'experience'));
alter table public.issued_letters drop constraint issued_letters_kind_check;
alter table public.issued_letters add constraint issued_letters_kind_check
  check (kind in ('appointment', 'confirmation', 'relieving', 'experience'));
alter table public.documents drop constraint documents_type_check;
alter table public.documents add constraint documents_type_check check (type in (
  'id_proof', 'address_proof', 'offer_letter', 'contract', 'education', 'payslip', 'other',
  'pan_card', 'aadhaar_masked', 'photo', 'bank_proof', 'previous_employment', 'pf_form_11', 'pf_form_2',
  'gratuity_form_f', 'esic_declaration', 'bgv_report', 'appointment_letter', 'confirmation_letter',
  'relieving_letter', 'experience_letter', 'fnf_statement'
));

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.exit_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  default_notice_days int not null default 30 check (default_notice_days between 0 and 365),
  -- Notice shortfall recovery and notice pay per day: basic ÷ 30 (default) or gross ÷ 30.
  shortfall_basis text not null default 'basic' check (shortfall_basis in ('basic', 'gross')),
  -- Leave encashment per day: wages ÷ 26 (default, as gratuity) or ÷ 30.
  encashment_divisor int not null default 26 check (encashment_divisor in (26, 30)),
  -- A last part-year of 6 months or more counts as a year for gratuity (confirm with counsel).
  gratuity_round_half_year boolean not null default true,
  withhold_relieving_letter boolean not null default false,
  retention_years int not null default 8 check (retention_years between 1 and 30),
  optional_erase_after_months int not null default 12 check (optional_erase_after_months between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.exit_template_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  title text not null check (length(trim(title)) between 2 and 200),
  owner text not null check (owner in ('employee', 'manager', 'it', 'admin', 'finance', 'hr')),
  required boolean not null default true,
  -- Due this many days after (negative: before) the last day.
  due_offset_days int not null default 0 check (due_offset_days between -90 and 90),
  -- Tasks that close themselves: open asset assignments, expense claims and advances, leave after the last day.
  auto text check (auto is null or auto in ('assets', 'expenses', 'leave')),
  sort int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index exit_template_items_one_auto on public.exit_template_items (company_id, auto) where auto is not null;

create table public.separations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  type text not null
    check (type in ('resignation', 'termination', 'retirement', 'end_of_contract', 'death', 'absconding', 'mutual')),
  initiated_by uuid default auth.uid() references public.profiles (id),
  submitted_on date not null,
  reason_category text not null check (reason_category in (
    'better_opportunity', 'compensation', 'relocation', 'higher_studies', 'health', 'personal', 'performance',
    'misconduct', 'redundancy', 'contract_end', 'retirement', 'death', 'other')),
  reason_text text check (reason_text is null or (length(trim(reason_text)) between 1 and 1000 and private.no_aadhaar(reason_text))),
  notice_days int not null check (notice_days between 0 and 365),
  requested_last_day date not null,
  approved_last_day date,
  notice_shortfall_days int check (notice_shortfall_days is null or notice_shortfall_days >= 0),
  shortfall_action text check (shortfall_action is null or shortfall_action in ('recover', 'waive', 'adjust_leave')),
  shortfall_note text check (shortfall_note is null or length(trim(shortfall_note)) between 3 and 500),
  status text not null default 'submitted' check (status in ('submitted', 'accepted', 'withdrawn', 'cancelled', 'closed')),
  approver_id uuid,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(trim(decision_note)) between 1 and 500),
  replacement_manager_id uuid,
  rehire_eligible boolean,
  epf_exit_reason text check (epf_exit_reason is null or epf_exit_reason in ('C', 'S', 'R', 'D', 'P')),
  cleared_at timestamptz,
  cleared_by uuid references public.profiles (id),
  exited_at timestamptz,
  closed_at timestamptz,
  cancel_reason text check (cancel_reason is null or length(trim(cancel_reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (replacement_manager_id, company_id) references public.employees (id, company_id),
  check (type <> 'resignation' or requested_last_day >= submitted_on),
  check ((status in ('accepted', 'closed')) <= (approved_last_day is not null))
);
-- One open separation per employee (also under concurrent submissions).
create unique index separations_one_open on public.separations (employee_id) where status in ('submitted', 'accepted');
create index separations_company_idx on public.separations (company_id, status, approved_last_day);
create index separations_approver_idx on public.separations (approver_id);

create table public.exit_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  separation_id uuid not null,
  employee_id uuid not null,
  template_item_id uuid references public.exit_template_items (id),
  title text not null check (length(trim(title)) between 2 and 200),
  owner text not null check (owner in ('employee', 'manager', 'it', 'admin', 'finance', 'hr')),
  required boolean not null,
  auto text check (auto is null or auto in ('assets', 'expenses', 'leave')),
  due_on date not null,
  sort int not null default 100,
  status text not null default 'pending' check (status in ('pending', 'done', 'not_applicable')),
  done_by uuid references public.profiles (id),
  done_at timestamptz,
  note text check (note is null or length(trim(note)) between 1 and 500),
  -- Why an automatic task is still open ("2 assets not returned").
  blocker text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (separation_id, company_id) references public.separations (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  check ((status = 'pending') = (done_at is null))
);
create index exit_tasks_separation_idx on public.exit_tasks (separation_id, sort);

create table public.exit_interviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  separation_id uuid not null unique,
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and length(answers::text) <= 10000),
  conducted_by uuid default auth.uid() references public.profiles (id),
  conducted_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (separation_id, company_id) references public.separations (id, company_id)
);

create table public.fnf_statements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  separation_id uuid not null unique,
  employee_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'computed', 'reviewed', 'approved', 'paid', 'cancelled')),
  last_day date not null,
  final_month date not null check (extract(day from final_month) = 1),
  wages_due_date date not null,
  other_due_date date not null,
  tds numeric(14, 2) not null default 0 check (tds >= 0),
  inputs_hash text,
  snapshot jsonb,
  salary_included boolean,
  gross_earnings numeric(14, 2),
  reimbursements numeric(14, 2),
  total_deductions numeric(14, 2),
  recover_separately numeric(14, 2),
  net numeric(14, 2),
  computed_by uuid,
  computed_at timestamptz,
  reviewed_by uuid,
  reviewed_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  wages_paid_on date,
  wages_reference text check (wages_reference is null or length(trim(wages_reference)) between 3 and 60),
  paid_on date,
  payment_reference text check (payment_reference is null or length(trim(payment_reference)) between 3 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (separation_id, company_id) references public.separations (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (computed_by, company_id) references public.memberships (id, company_id),
  foreign key (reviewed_by, company_id) references public.memberships (id, company_id),
  foreign key (approved_by, company_id) references public.memberships (id, company_id),
  check ((status = 'paid') = (paid_on is not null))
);
create index fnf_statements_company_idx on public.fnf_statements (company_id, status, wages_due_date);

-- Admin lines entered before computing (bonus, other dues, other recoveries), each with a reason.
create table public.fnf_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  statement_id uuid not null,
  label text not null check (length(trim(label)) between 2 and 120),
  side text not null check (side in ('earning', 'deduction')),
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) between 3 and 500),
  created_by uuid default auth.uid() references public.profiles (id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (statement_id, company_id) references public.fnf_statements (id, company_id)
);
create index fnf_items_statement_idx on public.fnf_items (statement_id);

create table public.fnf_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  statement_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9_]{1,40}$'),
  label text not null check (length(label) between 1 and 200),
  side text not null check (side in ('earning', 'deduction', 'reimbursement', 'recover_separately')),
  amount numeric(14, 2) not null check (amount >= 0),
  basis text check (basis is null or length(basis) <= 500),
  sort int not null,
  foreign key (statement_id, company_id) references public.fnf_statements (id, company_id)
);
create index fnf_lines_statement_idx on public.fnf_lines (statement_id, sort);

-- The person's final month is frozen once their F&F is approved: leave, time, absences and payroll adjustments on
-- or before locked_through cannot change.
create table public.employee_payroll_locks (
  employee_id uuid primary key,
  company_id uuid not null,
  locked_through date not null,
  statement_id uuid not null,
  locked_at timestamptz not null default now(),
  locked_by uuid default auth.uid() references public.profiles (id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (statement_id, company_id) references public.fnf_statements (id, company_id)
);

create table public.retention_holds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null unique,
  exit_date date not null,
  -- Wage, PF, tax and payroll records are kept until then.
  erase_after date not null,
  -- Optional personal data (photo, emergency contacts, nominees, personal email, non-statutory uploads).
  optional_erase_after date not null,
  reason text not null check (length(trim(reason)) between 3 and 300),
  optional_erased_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);

create table public.erasure_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  items jsonb not null check (jsonb_typeof(items) = 'object'),
  erased_by uuid default auth.uid() references public.profiles (id),
  erased_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);

-- Settled by a final settlement: excluded from later payroll runs and from a second settlement.
alter table public.payroll_adjustments add column settled_in_fnf uuid references public.fnf_statements (id);
alter table public.asset_recoveries add column settled_in_fnf uuid references public.fnf_statements (id);

-------------------------------------------------------------------------------
-- Triggers: updated_at, no deletes, audit
-------------------------------------------------------------------------------
create trigger set_updated_at before update on public.exit_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.exit_template_items for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.separations for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.exit_tasks for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.exit_interviews for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.fnf_statements for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.retention_holds for each row execute function private.set_updated_at();

create trigger no_delete before delete on public.separations for each row execute function private.no_delete();
create trigger no_delete before delete on public.exit_tasks for each row execute function private.no_delete();
create trigger no_delete before delete on public.exit_interviews for each row execute function private.no_delete();
create trigger no_delete before delete on public.fnf_statements for each row execute function private.no_delete();
create trigger no_delete before delete on public.fnf_items for each row execute function private.no_delete();
create trigger no_delete before delete on public.retention_holds for each row execute function private.no_delete();
create trigger no_delete before delete on public.erasure_log for each row execute function private.no_delete();
create trigger no_delete before delete on public.employee_payroll_locks for each row execute function private.no_delete();
create trigger no_delete before delete on public.exit_template_items for each row execute function private.no_delete();

create trigger audit after insert or update on public.exit_settings for each row execute function private.audit_row();
create trigger audit after insert or update on public.exit_template_items for each row execute function private.audit_row();
create trigger audit after insert or update on public.separations for each row execute function private.audit_row('reason_text');
create trigger audit after insert or update on public.exit_tasks for each row execute function private.audit_row();
create trigger audit after insert or update on public.exit_interviews for each row execute function private.audit_row('answers');
create trigger audit after insert or update on public.fnf_statements for each row execute function private.audit_row('snapshot');
create trigger audit after insert or update on public.fnf_items for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.fnf_lines for each row execute function private.audit_row();
create trigger audit after insert or update on public.employee_payroll_locks for each row execute function private.audit_row();
create trigger audit after insert or update on public.retention_holds for each row execute function private.audit_row();
create trigger audit after insert on public.erasure_log for each row execute function private.audit_row();

-- The final-month freeze. Shared by several tables: reads the row as JSON (tg_argv[0] = the date column).
create or replace function private.employee_lock_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r jsonb;
  v_through date;
begin
  foreach r in array array[case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end] loop
    continue when r is null;
    select l.locked_through into v_through from public.employee_payroll_locks l where l.employee_id = (r ->> 'employee_id')::uuid;
    if v_through is not null and (r ->> tg_argv[0])::date <= v_through then
      raise exception 'This person''s final settlement is approved, so nothing up to % can change', to_char(v_through, 'DD Mon YYYY')
        using errcode = 'P0001', hint = 'payroll_locked';
    end if;
  end loop;
  return coalesce(new, old);
end;
$$;
create trigger employee_lock before insert or update or delete on public.leave_requests
  for each row execute function private.employee_lock_guard('from_date');
create trigger employee_lock before insert or update or delete on public.time_entries
  for each row execute function private.employee_lock_guard('work_date');
create trigger employee_lock before insert or update or delete on public.absences
  for each row execute function private.employee_lock_guard('date');
create trigger employee_lock before insert or update or delete on public.payroll_adjustments
  for each row execute function private.employee_lock_guard('month');

-------------------------------------------------------------------------------
-- Row-level security. Writes go through the functions below (users have no write grants), except settings and
-- the checklist template, which admins edit directly.
-------------------------------------------------------------------------------
alter table public.exit_settings enable row level security;
alter table public.exit_template_items enable row level security;
alter table public.separations enable row level security;
alter table public.exit_tasks enable row level security;
alter table public.exit_interviews enable row level security;
alter table public.fnf_statements enable row level security;
alter table public.fnf_items enable row level security;
alter table public.fnf_lines enable row level security;
alter table public.employee_payroll_locks enable row level security;
alter table public.retention_holds enable row level security;
alter table public.erasure_log enable row level security;

-- Separations the caller may see: their own, their reports', those they decide. (Admins and support: by company.)
create or replace function private.my_visible_separation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.separations s
  where s.employee_id in (select private.my_employee_ids())
     or s.employee_id in (select private.my_report_ids())
     or s.approver_id in (select private.my_membership_ids());
$$;

-- F&F statements the leaver may see: their own, once approved.
create or replace function private.my_released_fnf_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.id from public.fnf_statements f
  where f.employee_id in (select private.my_employee_ids()) and f.status in ('approved', 'paid');
$$;

create policy exit_settings_select on public.exit_settings for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy exit_settings_update on public.exit_settings for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy exit_template_items_select on public.exit_template_items for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy exit_template_items_insert on public.exit_template_items for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()) and auto is null);
create policy exit_template_items_update on public.exit_template_items for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy separations_select on public.separations for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or id in (select private.my_visible_separation_ids()));

-- The leaver sees their own tasks; a manager or approver sees the manager's and the leaver's.
create policy exit_tasks_select on public.exit_tasks for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or (owner = 'employee' and employee_id in (select private.my_employee_ids()))
         or (owner in ('manager', 'employee') and separation_id in (select private.my_visible_separation_ids())
             and employee_id not in (select private.my_employee_ids())));

-- Confidential: admins only (no support, no manager).
create policy exit_interviews_select on public.exit_interviews for select to authenticated
  using (company_id in (select private.my_admin_company_ids()));

-- Amounts, like salaries: admins, and the leaver once approved.
create policy fnf_statements_select on public.fnf_statements for select to authenticated
  using (company_id in (select private.my_admin_company_ids()) or id in (select private.my_released_fnf_ids()));
create policy fnf_lines_select on public.fnf_lines for select to authenticated
  using (company_id in (select private.my_admin_company_ids()) or statement_id in (select private.my_released_fnf_ids()));
create policy fnf_items_select on public.fnf_items for select to authenticated
  using (company_id in (select private.my_admin_company_ids()));
create policy employee_payroll_locks_select on public.employee_payroll_locks for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy retention_holds_select on public.retention_holds for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy erasure_log_select on public.erasure_log for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));

revoke all on public.exit_settings, public.exit_template_items, public.separations, public.exit_tasks,
  public.exit_interviews, public.fnf_statements, public.fnf_items, public.fnf_lines, public.employee_payroll_locks,
  public.retention_holds, public.erasure_log from anon, authenticated;
grant select on public.exit_settings, public.exit_template_items, public.separations, public.exit_tasks,
  public.exit_interviews, public.fnf_statements, public.fnf_items, public.fnf_lines, public.employee_payroll_locks,
  public.retention_holds, public.erasure_log to authenticated;
grant update (default_notice_days, shortfall_basis, encashment_divisor, gratuity_round_half_year, withhold_relieving_letter,
              retention_years, optional_erase_after_months)
  on public.exit_settings to authenticated;
grant insert (company_id, title, owner, required, due_offset_days, sort, active),
      update (title, owner, required, due_offset_days, sort, active)
  on public.exit_template_items to authenticated;

-------------------------------------------------------------------------------
-- Company defaults: settings, the checklist, relieving and experience letter templates
-------------------------------------------------------------------------------
create or replace function private.create_exit_defaults(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.exit_settings (company_id) values (p_company_id) on conflict do nothing;
  if not exists (select 1 from public.exit_template_items where company_id = p_company_id) then
    insert into public.exit_template_items (company_id, title, owner, required, due_offset_days, auto, sort) values
      (p_company_id, 'Hand over work and open items', 'manager', true, -3, null, 10),
      (p_company_id, 'Share handover notes and files', 'employee', true, -3, null, 20),
      (p_company_id, 'Return company assets', 'it', true, 0, 'assets', 30),
      (p_company_id, 'Remove system, email and software access', 'it', true, 0, null, 40),
      (p_company_id, 'Return ID and access cards', 'admin', true, 0, null, 50),
      (p_company_id, 'Settle advances and expense claims', 'finance', true, 0, 'expenses', 60),
      (p_company_id, 'Cancel leave after the last day', 'hr', true, 0, 'leave', 70),
      (p_company_id, 'Exit interview', 'hr', false, -2, null, 80),
      (p_company_id, 'Record the exit on the EPFO portal (date and reason)', 'hr', true, 5, null, 90);
  end if;
  insert into public.letter_templates (company_id, kind, title, body)
  select p_company_id, k.kind, k.title, k.body
  from (values
    ('relieving', 'Relieving letter', $body$Ref: {{letter.reference}}
Date: {{letter.date}}

{{employee.name}}
Employee code: {{employee.code}}

Dear {{employee.name}},

Subject: Relieving letter

This is to confirm that your resignation has been accepted and that you are relieved from the services of
{{company.legal_name}} at the close of working hours on {{exit.last_day}}.

You worked with us from {{employee.join_date}} to {{exit.last_day}}, last as {{employee.designation}} in
{{employee.department}}. Your full and final settlement is processed separately.

We thank you for your contribution and wish you well.

For {{company.legal_name}}

{{company.signatory_name}}
{{company.signatory_designation}}
$body$),
    ('experience', 'Experience letter', $body$Ref: {{letter.reference}}
Date: {{letter.date}}

TO WHOM IT MAY CONCERN

This is to certify that {{employee.name}} (employee code {{employee.code}}) worked with {{company.legal_name}}
from {{employee.join_date}} to {{exit.last_day}}, last as {{employee.designation}} in {{employee.department}}.

For {{company.legal_name}}

{{company.signatory_name}}
{{company.signatory_designation}}
$body$)
  ) as k(kind, title, body)
  where not exists (select 1 from public.letter_templates t where t.company_id = p_company_id and t.kind = k.kind);
end;
$$;

create or replace function private.companies_exit_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_exit_defaults(new.id);
  return null;
end;
$$;
create trigger exit_defaults after insert on public.companies
  for each row execute function private.companies_exit_defaults();
select private.create_exit_defaults(id) from public.companies;

-------------------------------------------------------------------------------
-- Payroll inputs: one routine for payroll runs and the final settlement
-------------------------------------------------------------------------------
-- The same inputs payroll_inputs() always gave, for a month. With p_employee set it is one person's final month,
-- up to p_last_day (the settlement). Regular and off-cycle runs leave out anyone whose final month is settled by an
-- approved F&F, and adjustments settled by one.
create or replace function private.payroll_inputs_core(
  p_company uuid,
  p_month date,
  p_run_id uuid,
  p_kind public.payroll_run_kind,
  p_employee uuid default null,
  p_last_day date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start date := p_month;
  v_end date := (p_month + interval '1 month' - interval '1 day')::date;
  v_period date;
  v_result jsonb;
begin
  v_period := case when extract(month from v_start) between 4 and 9 then make_date(extract(year from v_start)::int, 4, 1)
                   when extract(month from v_start) >= 10 then make_date(extract(year from v_start)::int, 10, 1)
                   else make_date(extract(year from v_start)::int - 1, 10, 1) end;

  -- Until the exit-day job sets exit_date, an accepted separation's last day already ends the person's pay.
  with emps as (
    select e.*, greatest(v_start, e.join_date) as eligible_from,
           least(v_end, coalesce(p_last_day, e.exit_date, x.last_day, v_end)) as eligible_to
    from public.employees e
    left join lateral (
      select s.approved_last_day as last_day from public.separations s
      where s.employee_id = e.id and s.status in ('accepted', 'closed') and e.exit_date is null
      order by s.created_at desc limit 1
    ) x on true
    where e.company_id = p_company and e.join_date <= v_end
      and coalesce(e.exit_date, x.last_day, v_end) >= v_start
      and (p_employee is null or e.id = p_employee)
      and (p_employee is not null or not exists (
        select 1 from public.fnf_statements f
        where f.employee_id = e.id and f.final_month = v_start and f.status in ('approved', 'paid') and f.salary_included))
  )
  select jsonb_build_object(
    'run', jsonb_build_object('id', p_run_id, 'month', v_start, 'kind', p_kind),
    'month_start', v_start, 'month_end', v_end, 'days_in_month', v_end - v_start + 1,
    'esi_period_start', v_period,
    'settings', (select jsonb_build_object('proration_basis', s.proration_basis) from public.payroll_settings s where s.company_id = p_company),
    'rules', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'type', r.type, 'state', r.state, 'effective_from', r.effective_from,
                                                   'values', r.values) order by r.type, r.state), '[]')
      from (
        select distinct on (x.type, coalesce(x.state, '')) x.*
        from public.statutory_rules x
        where (x.company_id is null or x.company_id = p_company) and x.effective_from <= v_start
        order by x.type, coalesce(x.state, ''), x.effective_from desc, (x.company_id is null)
      ) r),
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
        'employee_id', e.id, 'code', e.code, 'name', coalesce(nullif(p.full_name, ''), p.email),
        'join_date', e.join_date, 'exit_date', e.exit_date, 'work_state', e.work_state,
        'eligible_from', e.eligible_from, 'eligible_to', e.eligible_to,
        'structures', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', s.id, 'effective_from', s.effective_from, 'pf_applicable', s.pf_applicable, 'eps_eligible', s.eps_eligible,
            'esi_applicable', s.esi_applicable, 'pf_full_wages', s.pf_full_wages, 'pt_category', s.pt_category,
            'monthly_tds', s.monthly_tds,
            'lines', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'label', c.name, 'type', c.type,
                                                                   'counts_as_wage', c.counts_as_wage, 'prorated', c.prorated,
                                                                   'amount', l.monthly_amount) order by c.sort, c.code), '[]')
                      from public.structure_lines l join public.salary_components c on c.id = l.component_id
                      where l.structure_id = s.id)) order by s.effective_from), '[]')
          from public.salary_structures s
          where s.employee_id = e.id and s.effective_from <= e.eligible_to
            -- From the structure in force when the ESI period started (or the person joined): coverage is judged on it.
            and s.effective_from >= coalesce((select max(s2.effective_from) from public.salary_structures s2
                                              where s2.employee_id = e.id and s2.effective_from <= greatest(e.join_date, v_period)),
                                             '1900-01-01')),
        'month_working_days', (select coalesce(jsonb_agg(w order by w), '[]') from private.working_days_of(e.id, v_start, v_end, false) w),
        'lop', (
          select coalesce(jsonb_agg(jsonb_build_object('date', d, 'fraction', least(f, 1)) order by d), '[]')
          from (
            select x.d, sum(x.f) as f from (
              select r.date as d, r.fraction as f
              from public.leave_request_days r join public.leave_requests q on q.id = r.request_id
              join public.leave_types t on t.id = q.leave_type_id
              where r.employee_id = e.id and r.live and q.status = 'approved' and not t.paid
                and r.date between e.eligible_from and e.eligible_to
              union all
              select a.date, a.fraction from public.absences a
              where a.employee_id = e.id and a.revoked_at is null and a.date between e.eligible_from and e.eligible_to
            ) x group by x.d
          ) y),
        'adjustments', (
          select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'side', a.side, 'amount', a.amount,
                                                       'counts_as_wage', a.counts_as_wage) order by a.created_at, a.id), '[]')
          from public.payroll_adjustments a
          where a.employee_id = e.id and a.month = v_start and a.cancelled_at is null and a.settled_in_fnf is null
            and (a.paid_in_run is null or a.paid_in_run = p_run_id)),
        -- A decision made by this run itself is not an input (recomputing makes it again).
        'esi_covered', (select to_jsonb(c.covered) from public.esi_coverage c where c.employee_id = e.id and c.period_start = v_period
                          and c.decided_in_run is distinct from p_run_id)
      ) order by e.code)
      from emps e
      join public.memberships m on m.id = e.membership_id
      join public.profiles p on p.id = m.user_id
      where p_kind = 'regular' or exists (
        select 1 from public.payroll_adjustments a where a.employee_id = e.id and a.month = v_start
          and a.cancelled_at is null and a.settled_in_fnf is null and (a.paid_in_run is null or a.paid_in_run = p_run_id))
    ), '[]')
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.payroll_inputs(p_run uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
begin
  select * into v_run from public.payroll_runs where id = p_run;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() then
    perform private.require_payroll_admin(v_run.company_id);
  end if;
  return private.payroll_inputs_core(v_run.company_id, v_run.month, v_run.id, v_run.kind);
end;
$$;

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
create or replace function private.require_exit_admin(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_company is null or not public.is_company_admin(p_company) then
    raise exception 'Only an admin can do this' using errcode = '42501';
  end if;
end;
$$;

-- The nth working day after a date, on the person's calendar (work week, holidays), not clipped to the exit date.
create or replace function private.working_day_after(p_employee uuid, p_date date, p_n int)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select w from private.working_days_of(p_employee, p_date + 1, p_date + 60, false) w order by w offset p_n - 1 limit 1;
$$;

create or replace function private.default_epf_reason(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type when 'retirement' then 'R' when 'death' then 'D' else 'C' end;
$$;

-- Shortfall: notice days not served between submission and the last day.
create or replace function private.notice_shortfall(p_notice int, p_submitted date, p_last date)
returns int
language sql
immutable
set search_path = ''
as $$
  select greatest(0, p_notice - greatest(0, p_last - p_submitted));
$$;

-- Bring automatic tasks up to date. Returns nothing; safe to call any time.
create or replace function private.refresh_exit_tasks(p_separation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
  v_assets int;
  v_recoveries int;
  v_claims int;
  v_unpaid int;
  v_advances int;
  v_leave int;
  t record;
  v_block text;
begin
  select * into v_sep from public.separations where id = p_separation;
  if v_sep.id is null or v_sep.status not in ('accepted', 'closed') then
    return;
  end if;
  select count(*) into v_assets from public.asset_assignments where employee_id = v_sep.employee_id and returned_on is null;
  select count(*) into v_recoveries from public.asset_recoveries where employee_id = v_sep.employee_id and decision is null;
  select count(*) filter (where status in ('draft', 'submitted')), count(*) filter (where status in ('approved', 'finance_checked'))
    into v_claims, v_unpaid
  from public.expense_claims where employee_id = v_sep.employee_id;
  select count(*) into v_advances from public.advances where employee_id = v_sep.employee_id and status = 'open';
  select count(*) into v_leave from public.leave_requests
  where employee_id = v_sep.employee_id and status in ('submitted', 'approved') and to_date > v_sep.approved_last_day;

  for t in select * from public.exit_tasks where separation_id = p_separation and auto is not null loop
    v_block := case t.auto
      when 'assets' then nullif(concat_ws('; ',
        case when v_assets > 0 then v_assets || ' asset(s) not returned' end,
        case when v_recoveries > 0 then v_recoveries || ' recovery decision(s) pending' end), '')
      when 'expenses' then nullif(concat_ws('; ',
        case when v_claims > 0 then v_claims || ' claim(s) not decided' end,
        case when v_unpaid > 0 then v_unpaid || ' approved claim(s) not paid (settled by the F&F)' end,
        case when v_advances > 0 then v_advances || ' advance(s) open (settled by the F&F)' end), '')
      when 'leave' then case when v_leave > 0 then v_leave || ' leave request(s) after the last day' end
    end;
    if v_block is null and t.status = 'pending' then
      update public.exit_tasks set status = 'done', done_at = now(), done_by = null, blocker = null where id = t.id;
    elsif v_block is not null and (t.status <> 'pending' or t.blocker is distinct from v_block) then
      update public.exit_tasks set status = 'pending', done_at = null, done_by = null, blocker = v_block where id = t.id;
    end if;
  end loop;
end;
$$;

create or replace function private.notify_admins(p_company uuid, p_type text, p_title text, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in select m.user_id from public.memberships m where m.company_id = p_company and m.role = 'admin' and m.status = 'active' loop
    perform private.notify(p_company, r.user_id, p_type, p_title, p_link);
  end loop;
end;
$$;

-- Create the checklist and the draft settlement when a separation is accepted.
create or replace function private.start_exit(p_separation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
begin
  select * into v_sep from public.separations where id = p_separation;
  insert into public.exit_tasks (company_id, separation_id, employee_id, template_item_id, title, owner, required, auto, due_on, sort)
  select v_sep.company_id, v_sep.id, v_sep.employee_id, i.id, i.title, i.owner, i.required, i.auto,
         v_sep.approved_last_day + i.due_offset_days, i.sort
  from public.exit_template_items i
  where i.company_id = v_sep.company_id and i.active
    and not exists (select 1 from public.exit_tasks t where t.separation_id = v_sep.id and t.template_item_id = i.id);
  insert into public.fnf_statements (company_id, separation_id, employee_id, last_day, final_month, wages_due_date, other_due_date)
  values (v_sep.company_id, v_sep.id, v_sep.employee_id, v_sep.approved_last_day,
          date_trunc('month', v_sep.approved_last_day)::date,
          coalesce(private.working_day_after(v_sep.employee_id, v_sep.approved_last_day, 2), v_sep.approved_last_day + 2),
          v_sep.approved_last_day + 30)
  on conflict (separation_id) do update
    set last_day = excluded.last_day, final_month = excluded.final_month, wages_due_date = excluded.wages_due_date,
        other_due_date = excluded.other_due_date, status = 'draft', inputs_hash = null;
  perform private.refresh_exit_tasks(v_sep.id);
end;
$$;

-------------------------------------------------------------------------------
-- Start, accept, withdraw, cancel
-------------------------------------------------------------------------------
create or replace function public.submit_resignation(
  p_company uuid,
  p_last_day date,
  p_reason_category text,
  p_reason_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_today date := private.company_today(p_company);
  v_approver uuid;
  v_notice int;
  v_id uuid;
begin
  select * into v_emp from public.employees where id = public.my_employee_id(p_company);
  if v_emp.id is null then
    raise exception 'You have no employee record in this company' using errcode = '42501';
  end if;
  if p_last_day is null or p_last_day < v_today then
    raise exception 'Choose a last working day from today on' using errcode = 'P0001';
  end if;
  v_approver := public.approver_for(v_emp.id);
  if v_approver is null then
    raise exception 'There is no one to accept your resignation yet; ask HR' using errcode = 'P0001', hint = 'no_approver';
  end if;
  select coalesce(v_emp.notice_days, s.default_notice_days, 30) into v_notice from public.exit_settings s where s.company_id = p_company;
  v_notice := coalesce(v_notice, v_emp.notice_days, 30);
  begin
    insert into public.separations (company_id, employee_id, type, submitted_on, reason_category, reason_text, notice_days,
                                    requested_last_day, approver_id, epf_exit_reason)
    values (p_company, v_emp.id, 'resignation', v_today, p_reason_category, nullif(trim(p_reason_text), ''), v_notice,
            p_last_day, v_approver, 'C')
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already have an open resignation' using errcode = 'P0001', hint = 'open_separation';
  end;
  perform private.notify(p_company, (select user_id from public.memberships where id = v_approver),
    'exit.submitted', 'A resignation is waiting for you', '/exits/' || v_id);
  return v_id;
end;
$$;

-- An admin records any type of separation; it is accepted at once with the given last day.
create or replace function public.record_separation(
  p_employee uuid,
  p_type text,
  p_submitted_on date,
  p_last_day date,
  p_reason_category text,
  p_reason_text text default null,
  p_notice_days int default null,
  p_shortfall_action text default null,
  p_shortfall_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_notice int;
  v_short int;
  v_id uuid;
begin
  select * into v_emp from public.employees where id = p_employee;
  perform private.require_exit_admin(v_emp.company_id);
  if v_emp.id = public.my_employee_id(v_emp.company_id) then
    raise exception 'Someone else must record your own exit' using errcode = '42501', hint = 'self_approval';
  end if;
  if p_last_day is null or p_submitted_on is null or p_last_day < v_emp.join_date then
    raise exception 'Give the date and a last day after the join date' using errcode = 'P0001';
  end if;
  select coalesce(p_notice_days, v_emp.notice_days, s.default_notice_days, 30) into v_notice
  from public.exit_settings s where s.company_id = v_emp.company_id;
  v_notice := coalesce(v_notice, 30);
  v_short := case when p_type in ('death', 'retirement', 'end_of_contract', 'mutual') then 0
                  else private.notice_shortfall(v_notice, p_submitted_on, p_last_day) end;
  if v_short > 0 and p_type <> 'termination' and coalesce(p_shortfall_action, 'recover') = 'waive' and p_shortfall_note is null then
    raise exception 'Say why the notice shortfall is waived' using errcode = 'P0001';
  end if;
  begin
    insert into public.separations (company_id, employee_id, type, submitted_on, reason_category, reason_text, notice_days,
                                    requested_last_day, approved_last_day, notice_shortfall_days, shortfall_action, shortfall_note,
                                    status, decided_by, decided_at, epf_exit_reason)
    values (v_emp.company_id, v_emp.id, p_type, p_submitted_on, p_reason_category, nullif(trim(p_reason_text), ''), v_notice,
            p_last_day, p_last_day, v_short,
            case when v_short > 0 and p_type <> 'termination' then coalesce(p_shortfall_action, 'recover') end,
            nullif(trim(p_shortfall_note), ''), 'accepted', auth.uid(), now(), private.default_epf_reason(p_type))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This person already has an open separation' using errcode = 'P0001', hint = 'open_separation';
  end;
  perform private.start_exit(v_id);
  return v_id;
end;
$$;

create or replace function public.accept_separation(
  p_separation uuid,
  p_last_day date,
  p_shortfall_action text default null,
  p_note text default null,
  p_replacement_manager uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
  v_short int;
  v_admin boolean;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  if v_sep.id is null then
    raise exception 'Resignation not found' using errcode = 'P0002';
  end if;
  v_admin := public.is_company_admin(v_sep.company_id);
  if v_sep.employee_id = public.my_employee_id(v_sep.company_id) then
    raise exception 'You cannot accept your own resignation' using errcode = '42501', hint = 'self_approval';
  end if;
  if not v_admin and (v_sep.approver_id is null or v_sep.approver_id <> private.my_membership(v_sep.company_id)) then
    raise exception 'Only the approver or an admin can accept this' using errcode = '42501';
  end if;
  if v_sep.status <> 'submitted' then
    raise exception 'This resignation is not waiting for a decision' using errcode = 'P0001';
  end if;
  if p_last_day is null or p_last_day < v_sep.submitted_on then
    raise exception 'The last day cannot be before the resignation date' using errcode = 'P0001';
  end if;
  v_short := private.notice_shortfall(v_sep.notice_days, v_sep.submitted_on, p_last_day);
  if v_short > 0 and coalesce(p_shortfall_action, 'recover') in ('waive', 'adjust_leave') and not v_admin then
    raise exception 'Only an admin can waive or adjust a notice shortfall' using errcode = '42501';
  end if;
  if v_short > 0 and p_shortfall_action = 'waive' and nullif(trim(p_note), '') is null then
    raise exception 'Say why the notice shortfall is waived' using errcode = 'P0001';
  end if;
  if p_replacement_manager is not null and p_replacement_manager = v_sep.employee_id then
    raise exception 'Choose someone else as the new manager' using errcode = 'P0001';
  end if;
  update public.separations
  set status = 'accepted', approved_last_day = p_last_day, notice_shortfall_days = v_short,
      shortfall_action = case when v_short > 0 then coalesce(p_shortfall_action, 'recover') end,
      shortfall_note = case when v_short > 0 then nullif(trim(p_note), '') end,
      decision_note = nullif(trim(p_note), ''), decided_by = auth.uid(), decided_at = now(),
      replacement_manager_id = p_replacement_manager
  where id = v_sep.id;
  perform private.start_exit(v_sep.id);
  perform private.notify(v_sep.company_id, private.employee_user(v_sep.employee_id), 'exit.accepted',
    'Your resignation is accepted: last working day ' || to_char(p_last_day, 'DD Mon YYYY'), '/exit');
  perform private.notify_admins(v_sep.company_id, 'exit.accepted', 'A resignation was accepted', '/exits/' || v_sep.id);
end;
$$;

-- Change the last day of an accepted separation (admins), before the settlement is approved and the person left.
create or replace function public.change_last_day(p_separation uuid, p_last_day date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  perform private.require_exit_admin(v_sep.company_id);
  if v_sep.status <> 'accepted' or v_sep.exited_at is not null
     or exists (select 1 from public.fnf_statements f where f.separation_id = v_sep.id and f.status in ('approved', 'paid')) then
    raise exception 'The last day can no longer change' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Give a reason' using errcode = 'P0001';
  end if;
  if p_last_day is null or p_last_day < v_sep.submitted_on then
    raise exception 'The last day cannot be before the resignation date' using errcode = 'P0001';
  end if;
  update public.separations
  set approved_last_day = p_last_day, decision_note = trim(p_reason),
      notice_shortfall_days = case when type in ('death', 'retirement', 'end_of_contract', 'mutual') then 0
                                   else private.notice_shortfall(notice_days, submitted_on, p_last_day) end
  where id = v_sep.id;
  update public.separations set shortfall_action = case when notice_shortfall_days > 0 and type <> 'termination'
                                                        then coalesce(shortfall_action, 'recover') end
  where id = v_sep.id;
  update public.exit_tasks t set due_on = p_last_day + coalesce(i.due_offset_days, 0)
  from public.exit_template_items i where t.separation_id = v_sep.id and i.id = t.template_item_id;
  perform private.start_exit(v_sep.id);
end;
$$;

create or replace function public.withdraw_separation(p_separation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  if v_sep.id is null or v_sep.employee_id is distinct from public.my_employee_id(v_sep.company_id) then
    raise exception 'Resignation not found' using errcode = 'P0002';
  end if;
  if v_sep.status <> 'submitted' then
    raise exception 'An accepted resignation can only be cancelled by HR' using errcode = 'P0001', hint = 'already_accepted';
  end if;
  update public.separations set status = 'withdrawn' where id = v_sep.id;
end;
$$;

create or replace function public.cancel_separation(p_separation uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  perform private.require_exit_admin(v_sep.company_id);
  if v_sep.status not in ('submitted', 'accepted') or v_sep.exited_at is not null then
    raise exception 'This separation can no longer be cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.fnf_statements f where f.separation_id = v_sep.id and f.status in ('approved', 'paid')) then
    raise exception 'The final settlement is approved; it cannot be cancelled' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Give a reason' using errcode = 'P0001';
  end if;
  update public.separations set status = 'cancelled', cancel_reason = trim(p_reason) where id = v_sep.id;
  update public.fnf_statements set status = 'cancelled' where separation_id = v_sep.id;
end;
$$;

-------------------------------------------------------------------------------
-- Checklist, interview, clearance
-------------------------------------------------------------------------------
create or replace function public.refresh_exit_tasks(p_separation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.separations s where s.id = p_separation
                 and (public.is_company_admin(s.company_id) or s.id in (select private.my_visible_separation_ids()))) then
    return;
  end if;
  perform private.refresh_exit_tasks(p_separation);
end;
$$;

create or replace function public.update_exit_task(p_task uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.exit_tasks;
  v_sep public.separations;
  v_admin boolean;
begin
  select * into v_task from public.exit_tasks where id = p_task for update;
  select * into v_sep from public.separations where id = v_task.separation_id;
  if v_task.id is null then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  v_admin := public.is_company_admin(v_task.company_id);
  if not v_admin and not (
    (v_task.owner = 'employee' and v_task.employee_id = public.my_employee_id(v_task.company_id))
    or (v_task.owner = 'manager' and v_task.employee_id <> coalesce(public.my_employee_id(v_task.company_id), gen_random_uuid())
        and v_sep.id in (select private.my_visible_separation_ids()))) then
    raise exception 'This task is not yours to update' using errcode = '42501';
  end if;
  if v_task.auto is not null then
    raise exception 'This task closes itself when its condition is met' using errcode = 'P0001', hint = 'auto_task';
  end if;
  if v_sep.status <> 'accepted' then
    raise exception 'The checklist is closed' using errcode = 'P0001';
  end if;
  if p_status not in ('pending', 'done', 'not_applicable') then
    raise exception 'Unknown status' using errcode = 'P0001';
  end if;
  if p_status = 'not_applicable' and (not v_admin or nullif(trim(p_note), '') is null) then
    raise exception 'Only an admin can mark a task not applicable, with a note' using errcode = 'P0001';
  end if;
  update public.exit_tasks
  set status = p_status, note = coalesce(nullif(trim(p_note), ''), note),
      done_at = case when p_status = 'pending' then null else now() end,
      done_by = case when p_status = 'pending' then null else auth.uid() end
  where id = p_task;
end;
$$;

create or replace function public.save_exit_interview(p_separation uuid, p_answers jsonb, p_conducted_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
begin
  select * into v_sep from public.separations where id = p_separation;
  perform private.require_exit_admin(v_sep.company_id);
  insert into public.exit_interviews (company_id, separation_id, answers, conducted_on)
  values (v_sep.company_id, v_sep.id, p_answers, coalesce(p_conducted_on, private.company_today(v_sep.company_id)))
  on conflict (separation_id) do update set answers = excluded.answers, conducted_on = excluded.conducted_on, conducted_by = auth.uid();
end;
$$;

-- Clearance is complete when every required task is done or not applicable. Automatic tasks cannot be skipped.
create or replace function public.complete_clearance(p_separation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
  v_open text;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  perform private.require_exit_admin(v_sep.company_id);
  if v_sep.status <> 'accepted' then
    raise exception 'This separation is not in clearance' using errcode = 'P0001';
  end if;
  perform private.refresh_exit_tasks(v_sep.id);
  select string_agg(t.title || coalesce(' (' || t.blocker || ')', ''), '; ' order by t.sort) into v_open
  from public.exit_tasks t where t.separation_id = v_sep.id and t.required and t.status = 'pending';
  if v_open is not null then
    raise exception 'These tasks are still open: %', v_open using errcode = 'P0001', hint = 'clearance_open';
  end if;
  update public.separations set cleared_at = now(), cleared_by = auth.uid() where id = v_sep.id;
end;
$$;

-------------------------------------------------------------------------------
-- Full and final settlement
-------------------------------------------------------------------------------
-- Everything the calculation needs, in one deterministic snapshot.
create or replace function public.fnf_inputs(p_statement uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements;
  s public.separations;
  e public.employees;
  v_year int;
  v_paid boolean;
begin
  select * into f from public.fnf_statements where id = p_statement;
  if f.id is null then
    raise exception 'Settlement not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() then
    perform private.require_payroll_admin(f.company_id);
  end if;
  select * into s from public.separations where id = f.separation_id;
  select * into e from public.employees where id = f.employee_id;
  v_year := private.leave_year_of(f.company_id, f.last_day);
  -- The final month's salary is already paid if a regular run for that month is approved and pays this person.
  v_paid := exists (select 1 from public.payroll_items i join public.payroll_runs r on r.id = i.run_id
                    where i.employee_id = e.id and r.kind = 'regular' and r.month = f.final_month
                      and r.status in ('approved', 'paid', 'locked'));
  return jsonb_build_object(
    'statement', jsonb_build_object('id', f.id, 'last_day', f.last_day, 'final_month', f.final_month, 'tds', f.tds),
    'separation', jsonb_build_object('id', s.id, 'type', s.type, 'submitted_on', s.submitted_on, 'notice_days', s.notice_days,
                                     'shortfall_days', coalesce(s.notice_shortfall_days, 0), 'shortfall_action', s.shortfall_action),
    'employee', jsonb_build_object('id', e.id, 'code', e.code, 'join_date', e.join_date, 'employment_type', e.employment_type,
                                   'contract_end', e.contract_end),
    'settings', (select jsonb_build_object('shortfall_basis', x.shortfall_basis, 'encashment_divisor', x.encashment_divisor,
                                           'gratuity_round_half_year', x.gratuity_round_half_year)
                 from public.exit_settings x where x.company_id = f.company_id),
    'salary_paid', v_paid,
    'payroll', private.payroll_inputs_core(f.company_id, f.final_month, null, 'regular', e.id, f.last_day),
    'last_structure', (
      select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'label', c.name, 'type', c.type, 'counts_as_wage', c.counts_as_wage,
                                                   'prorated', c.prorated, 'amount', l.monthly_amount) order by c.sort, c.code), '[]')
      from public.structure_lines l join public.salary_components c on c.id = l.component_id
      where l.structure_id = (select st.id from public.salary_structures st where st.employee_id = e.id and st.effective_from <= f.last_day
                              order by st.effective_from desc limit 1)),
    'leave', (
      select coalesce(jsonb_agg(jsonb_build_object('leave_type_id', t.id, 'code', t.code, 'name', t.name,
                                                   'days', greatest(0, private.ledger_balance(e.id, t.id, v_year) - private.pending_days(e.id, t.id, v_year)))
                                order by t.code), '[]')
      from public.leave_types t where t.company_id = f.company_id and t.encash_on_exit and t.paid),
    'reimbursements', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', 'Expense claim: ' || c.title, 'amount', c.approved_total)
                                order by c.created_at, c.id), '[]')
      from public.expense_claims c where c.employee_id = e.id and c.status in ('approved', 'finance_checked')),
    'advances', (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'label', 'Travel advance: ' || t.purpose, 'amount', a.amount)
                                order by a.issued_on, a.id), '[]')
      from public.advances a join public.travel_requests t on t.id = a.travel_request_id
      where a.employee_id = e.id and a.status = 'open'),
    'asset_recoveries', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'label', 'Asset recovery: ' || x.name || ' (' || x.tag || ')', 'amount', r.amount)
                                order by r.created_at, r.id), '[]')
      from public.asset_recoveries r join public.asset_assignments g on g.id = r.assignment_id join public.assets x on x.id = g.asset_id
      where r.employee_id = e.id and r.decision = 'recover' and r.settle_in = 'final_settlement' and r.settled_in_fnf is null),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'label', i.label, 'side', i.side, 'amount', i.amount, 'reason', i.reason)
                                order by i.created_at, i.id), '[]')
      from public.fnf_items i where i.statement_id = f.id and i.cancelled_at is null)
  );
end;
$$;

create or replace function public.fnf_compute_inputs(p_statement uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := public.fnf_inputs(p_statement);
begin
  return jsonb_build_object('hash', md5(v::text), 'inputs', v);
end;
$$;

create or replace function private.editable_fnf(p_statement uuid)
returns public.fnf_statements
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements;
begin
  select * into f from public.fnf_statements where id = p_statement for update;
  if f.id is null then
    raise exception 'Settlement not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(f.company_id);
  if f.status not in ('draft', 'computed', 'reviewed') then
    raise exception 'This settlement is % and cannot change', f.status using errcode = 'P0001';
  end if;
  return f;
end;
$$;

create or replace function public.add_fnf_item(p_statement uuid, p_label text, p_side text, p_amount numeric, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements := private.editable_fnf(p_statement);
  v_id uuid;
begin
  insert into public.fnf_items (company_id, statement_id, label, side, amount, reason)
  values (f.company_id, f.id, trim(p_label), p_side, p_amount, trim(p_reason)) returning id into v_id;
  update public.fnf_statements set status = 'draft' where id = f.id;
  return v_id;
end;
$$;

create or replace function public.cancel_fnf_item(p_item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements := private.editable_fnf((select statement_id from public.fnf_items where id = p_item));
begin
  update public.fnf_items set cancelled_at = now() where id = p_item and cancelled_at is null;
  update public.fnf_statements set status = 'draft' where id = f.id;
end;
$$;

create or replace function public.set_fnf_tds(p_statement uuid, p_tds numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements := private.editable_fnf(p_statement);
begin
  update public.fnf_statements set tds = coalesce(p_tds, 0), status = 'draft' where id = f.id;
end;
$$;

-- Store a computed settlement. p_lines: [{code, label, side, amount, basis}]; p_totals: {gross_earnings,
-- reimbursements, total_deductions, recover_separately, net, salary_included}; p_snapshot: what the app calculated from.
create or replace function public.save_fnf_compute(p_statement uuid, p_hash text, p_lines jsonb, p_totals jsonb, p_snapshot jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements := private.editable_fnf(p_statement);
begin
  if p_hash is distinct from md5(public.fnf_inputs(f.id)::text) then
    raise exception 'Something changed since the settlement was calculated; calculate again' using errcode = 'P0001', hint = 'stale';
  end if;
  delete from public.fnf_lines where statement_id = f.id;
  insert into public.fnf_lines (company_id, statement_id, code, label, side, amount, basis, sort)
  select f.company_id, f.id, l ->> 'code', l ->> 'label', l ->> 'side', (l ->> 'amount')::numeric, l ->> 'basis', o::int
  from jsonb_array_elements(p_lines) with ordinality as x(l, o);
  update public.fnf_statements
  set status = 'computed', inputs_hash = p_hash, snapshot = p_snapshot,
      salary_included = (p_totals ->> 'salary_included')::boolean,
      gross_earnings = (p_totals ->> 'gross_earnings')::numeric, reimbursements = (p_totals ->> 'reimbursements')::numeric,
      total_deductions = (p_totals ->> 'total_deductions')::numeric,
      recover_separately = (p_totals ->> 'recover_separately')::numeric, net = (p_totals ->> 'net')::numeric,
      computed_by = private.my_membership(f.company_id), computed_at = now(),
      reviewed_by = null, reviewed_at = null
  where id = f.id;
end;
$$;

create or replace function public.review_fnf(p_statement uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements := private.editable_fnf(p_statement);
begin
  if f.status <> 'computed' then
    raise exception 'Calculate the settlement first' using errcode = 'P0001';
  end if;
  update public.fnf_statements set status = 'reviewed', reviewed_by = private.my_membership(f.company_id), reviewed_at = now()
  where id = f.id;
end;
$$;

create or replace function public.approve_fnf(p_statement uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements;
  s public.separations;
  v_me uuid;
  v_inputs jsonb;
  v_year int;
  l record;
begin
  select * into f from public.fnf_statements where id = p_statement for update;
  if f.id is null then
    raise exception 'Settlement not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(f.company_id);
  select * into s from public.separations where id = f.separation_id;
  v_me := private.my_membership(f.company_id);
  if f.employee_id = public.my_employee_id(f.company_id) then
    raise exception 'Someone else must approve your own settlement' using errcode = '42501', hint = 'self_approval';
  end if;
  if f.status <> 'reviewed' then
    raise exception 'Review the settlement before approving it' using errcode = 'P0001';
  end if;
  if s.status <> 'accepted' then
    raise exception 'The separation is not accepted' using errcode = 'P0001';
  end if;
  if (select require_second_approver from public.payroll_settings where company_id = f.company_id) and v_me = f.computed_by then
    raise exception 'Someone other than the person who calculated it must approve' using errcode = '42501', hint = 'second_approver';
  end if;
  if f.net < 0 then
    raise exception 'The net settlement is negative; recover the difference separately or correct it first'
      using errcode = 'P0001', hint = 'negative_net';
  end if;
  v_inputs := public.fnf_inputs(f.id);
  if f.inputs_hash is distinct from md5(v_inputs::text) then
    raise exception 'Something changed since the settlement was calculated; calculate again' using errcode = 'P0001', hint = 'stale';
  end if;

  -- Leave encashed: one debit per leave type, once (the statement can be approved only once).
  v_year := private.leave_year_of(f.company_id, f.last_day);
  for l in
    select (x ->> 'leave_type_id')::uuid as type_id, (x ->> 'days')::numeric as days
    from jsonb_array_elements(coalesce(f.snapshot -> 'encashed', '[]')) x
    where (x ->> 'days')::numeric > 0
  loop
    insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, period, note)
    values (f.company_id, f.employee_id, l.type_id, v_year, -l.days, 'encashment', f.last_day, 'Encashed in the final settlement');
  end loop;

  update public.expense_claims
  set status = 'reimbursed', reimbursed_via = 'final_settlement', reimbursed_amount = approved_total, reimbursed_on = f.last_day
  where id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_inputs -> 'reimbursements') x);
  update public.advances set status = 'recovered', settled_amount = amount, settled_at = now()
  where id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_inputs -> 'advances') x);
  update public.asset_recoveries set settled_in_fnf = f.id
  where id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_inputs -> 'asset_recoveries') x);
  if f.salary_included then
    update public.payroll_adjustments set settled_in_fnf = f.id
    where id in (select (a ->> 'id')::uuid from jsonb_array_elements(v_inputs -> 'payroll' -> 'employees') e,
                 jsonb_array_elements(e -> 'adjustments') a);
  end if;

  update public.fnf_statements set status = 'approved', approved_by = v_me, approved_at = now() where id = f.id;
  insert into public.employee_payroll_locks (employee_id, company_id, locked_through, statement_id)
  values (f.employee_id, f.company_id, (f.final_month + interval '1 month' - interval '1 day')::date, f.id);
  perform private.refresh_exit_tasks(s.id);
end;
$$;

-- Record payment: the wages part first (due in two working days), then the rest after clearance.
create or replace function public.mark_fnf_paid(p_statement uuid, p_part text, p_paid_on date, p_reference text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.fnf_statements;
  s public.separations;
begin
  select * into f from public.fnf_statements where id = p_statement for update;
  perform private.require_payroll_admin(f.company_id);
  select * into s from public.separations where id = f.separation_id;
  if f.status <> 'approved' then
    raise exception 'Approve the settlement first' using errcode = 'P0001';
  end if;
  if p_paid_on is null or nullif(trim(p_reference), '') is null then
    raise exception 'Give the payment date and reference' using errcode = 'P0001';
  end if;
  if p_part = 'wages' then
    update public.fnf_statements set wages_paid_on = p_paid_on, wages_reference = trim(p_reference) where id = f.id;
  elsif p_part = 'all' then
    if s.cleared_at is null then
      raise exception 'Complete the clearance first; you can record the wages payment before it' using errcode = 'P0001', hint = 'clearance_open';
    end if;
    update public.fnf_statements
    set status = 'paid', paid_on = p_paid_on, payment_reference = trim(p_reference),
        wages_paid_on = coalesce(wages_paid_on, p_paid_on), wages_reference = coalesce(wages_reference, trim(p_reference))
    where id = f.id;
    perform private.notify(f.company_id, private.employee_user(f.employee_id), 'exit.fnf_paid',
      'Your full and final settlement is paid', '/exit');
  else
    raise exception 'Unknown payment' using errcode = 'P0001';
  end if;
end;
$$;

-- Close: clearance complete and settlement paid. Sets the retention period.
create or replace function public.close_separation(p_separation uuid, p_rehire_eligible boolean, p_epf_exit_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sep public.separations;
  v_set public.exit_settings;
begin
  select * into v_sep from public.separations where id = p_separation for update;
  perform private.require_exit_admin(v_sep.company_id);
  select * into v_set from public.exit_settings where company_id = v_sep.company_id;
  if v_sep.status <> 'accepted' or v_sep.cleared_at is null then
    raise exception 'Complete the clearance first' using errcode = 'P0001', hint = 'clearance_open';
  end if;
  if not exists (select 1 from public.fnf_statements f where f.separation_id = v_sep.id and f.status = 'paid') then
    raise exception 'Record the settlement payment first' using errcode = 'P0001';
  end if;
  update public.separations
  set status = 'closed', closed_at = now(), rehire_eligible = p_rehire_eligible,
      epf_exit_reason = coalesce(p_epf_exit_reason, epf_exit_reason)
  where id = v_sep.id;
  insert into public.retention_holds (company_id, employee_id, exit_date, erase_after, optional_erase_after, reason)
  values (v_sep.company_id, v_sep.employee_id, v_sep.approved_last_day,
          (v_sep.approved_last_day + make_interval(years => coalesce(v_set.retention_years, 8)))::date,
          (v_sep.approved_last_day + make_interval(months => coalesce(v_set.optional_erase_after_months, 12)))::date,
          'Wage, PF, tax and payroll records kept after exit')
  on conflict (employee_id) do update
    set exit_date = excluded.exit_date, erase_after = excluded.erase_after, optional_erase_after = excluded.optional_erase_after;
end;
$$;

-------------------------------------------------------------------------------
-- The exit-day job (daily): after the last day the person leaves. Running it again changes nothing.
-------------------------------------------------------------------------------
create or replace function private.run_exit_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_mgr uuid;
begin
  for r in
    select s.*, e.membership_id, e.manager_id as leaver_manager, p.email
    from public.separations s
    join public.employees e on e.id = s.employee_id
    join public.memberships m on m.id = e.membership_id
    join public.profiles p on p.id = m.user_id
    where s.status in ('accepted', 'closed') and s.exited_at is null
      and s.approved_last_day < private.company_today(s.company_id)
  loop
    -- Reports move to the replacement chosen at acceptance, else to the leaver's own manager.
    v_mgr := coalesce(r.replacement_manager_id, r.leaver_manager);
    update public.employees set manager_id = case when v_mgr = id then null else v_mgr end
    where manager_id = r.employee_id and company_id = r.company_id;
    update public.employees set exit_date = r.approved_last_day where id = r.employee_id and exit_date is distinct from r.approved_last_day;
    begin
      update public.memberships set status = 'inactive' where id = r.membership_id and status <> 'inactive';
    exception when others then
      -- The last active admin cannot be deactivated: tell the other admins and try again tomorrow.
      perform private.notify_admins(r.company_id, 'exit.not_deactivated',
        'A leaver could not be deactivated: the company needs another active admin', '/exits/' || r.id);
      continue;
    end;
    update public.invitations set revoked_at = now()
    where company_id = r.company_id and lower(email) = lower(r.email) and accepted_at is null and revoked_at is null;
    update public.separations set exited_at = now() where id = r.id;
  end loop;

  -- Reminders: the settlement is due on the last day + 2 working days.
  for r in
    select f.company_id, f.id, f.separation_id, f.wages_due_date, s.approved_last_day
    from public.fnf_statements f join public.separations s on s.id = f.separation_id
    where f.status in ('draft', 'computed', 'reviewed') and s.status = 'accepted'
      and (s.approved_last_day = private.company_today(f.company_id) or f.wages_due_date = private.company_today(f.company_id))
  loop
    perform private.notify_admins(r.company_id, 'exit.fnf_due',
      'A final settlement is due by ' || to_char(r.wages_due_date, 'DD Mon YYYY'), '/exits/' || r.separation_id);
  end loop;
end;
$$;

select cron.schedule('hrms-exit-daily', '45 18 * * *', 'select private.run_exit_jobs()');

-------------------------------------------------------------------------------
-- Retention and erasure of optional personal data
-------------------------------------------------------------------------------
-- Erases photo, emergency contacts, nominees, personal email, blood group, marital status, current address and
-- non-statutory uploads. Keeps payroll, PF, tax, letters, contracts and statutory forms. Returns the storage paths
-- for the server to delete. Logged in erasure_log.
create or replace function public.erase_optional_data(p_employee uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold public.retention_holds;
  v_emp public.employees;
  v_contacts int;
  v_nominees int;
  v_docs jsonb;
  v_items jsonb;
begin
  select * into v_emp from public.employees where id = p_employee;
  perform private.require_exit_admin(v_emp.company_id);
  select * into v_hold from public.retention_holds where employee_id = p_employee for update;
  if v_hold.id is null or v_hold.optional_erase_after > private.company_today(v_emp.company_id) then
    raise exception 'This person''s data is still within its retention period' using errcode = 'P0001';
  end if;
  if v_hold.optional_erased_at is not null then
    raise exception 'Already erased' using errcode = 'P0001';
  end if;
  -- Rows are never deleted: their personal fields are overwritten (the audit log masks them) and the rows archived.
  update public.emergency_contacts set name = 'Erased', relationship = 'Erased', phone = '0000000',
         archived_at = coalesce(archived_at, now())
  where employee_id = p_employee and name <> 'Erased';
  get diagnostics v_contacts = row_count;
  update public.nominees set name = 'Erased', relationship = 'Erased', date_of_birth = null, guardian_name = null,
         archived_at = coalesce(archived_at, now())
  where employee_id = p_employee and name <> 'Erased';
  get diagnostics v_nominees = row_count;
  update public.employee_private
  set personal_email = null, blood_group = null, marital_status = null, address_current = null
  where employee_id = p_employee;
  select coalesce(jsonb_agg(d.storage_path), '[]') into v_docs
  from public.documents d
  where d.employee_id = p_employee and d.archived_at is null
    and d.type in ('photo', 'bgv_report', 'education', 'previous_employment', 'id_proof', 'address_proof', 'aadhaar_masked', 'other');
  update public.documents set archived_at = now()
  where employee_id = p_employee and archived_at is null
    and type in ('photo', 'bgv_report', 'education', 'previous_employment', 'id_proof', 'address_proof', 'aadhaar_masked', 'other');
  if v_emp.photo_path is not null then
    v_docs := v_docs || jsonb_build_array(v_emp.photo_path);
    update public.employees set photo_path = null where id = p_employee;
  end if;
  v_items := jsonb_build_object('emergency_contacts', v_contacts, 'nominees', v_nominees, 'files', jsonb_array_length(v_docs),
                                'fields', jsonb_build_array('personal_email', 'blood_group', 'marital_status', 'address_current'));
  insert into public.erasure_log (company_id, employee_id, items) values (v_emp.company_id, p_employee, v_items);
  update public.retention_holds set optional_erased_at = now() where id = v_hold.id;
  return jsonb_build_object('paths', v_docs, 'items', v_items);
end;
$$;

-------------------------------------------------------------------------------
-- Letters: issue_letter takes the two exit letters too
-------------------------------------------------------------------------------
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
  if p_kind not in ('appointment', 'confirmation', 'relieving', 'experience') then
    raise exception 'Unknown letter' using errcode = 'P0001';
  end if;
  if p_kind in ('relieving', 'experience') and not exists (
    select 1 from public.separations s where s.employee_id = v_emp.id and s.status in ('accepted', 'closed')) then
    raise exception 'Accept the separation before issuing this letter' using errcode = 'P0001';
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
    'onboarding.letter_issued', 'Your ' || p_kind || ' letter is ready',
    case when p_kind in ('relieving', 'experience') then '/exit' else '/welcome' end);
  return v_letter;
end;
$$;

-------------------------------------------------------------------------------
-- Grants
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
  private.my_report_ids(), private.my_visible_asset_ids(), private.my_visible_claim_ids(),
  private.valid_mileage_rates(jsonb), private.valid_company_gstins(jsonb),
  private.my_visible_separation_ids(), private.my_released_fnf_ids()
  to authenticated;

revoke execute on function
  public.submit_resignation(uuid, date, text, text),
  public.record_separation(uuid, text, date, date, text, text, int, text, text),
  public.accept_separation(uuid, date, text, text, uuid), public.change_last_day(uuid, date, text),
  public.withdraw_separation(uuid), public.cancel_separation(uuid, text),
  public.refresh_exit_tasks(uuid), public.update_exit_task(uuid, text, text),
  public.save_exit_interview(uuid, jsonb, date), public.complete_clearance(uuid),
  public.fnf_inputs(uuid), public.fnf_compute_inputs(uuid),
  public.add_fnf_item(uuid, text, text, numeric, text), public.cancel_fnf_item(uuid), public.set_fnf_tds(uuid, numeric),
  public.save_fnf_compute(uuid, text, jsonb, jsonb, jsonb), public.review_fnf(uuid), public.approve_fnf(uuid),
  public.mark_fnf_paid(uuid, text, date, text), public.close_separation(uuid, boolean, text),
  public.erase_optional_data(uuid)
  from public, anon;
grant execute on function
  public.submit_resignation(uuid, date, text, text),
  public.record_separation(uuid, text, date, date, text, text, int, text, text),
  public.accept_separation(uuid, date, text, text, uuid), public.change_last_day(uuid, date, text),
  public.withdraw_separation(uuid), public.cancel_separation(uuid, text),
  public.refresh_exit_tasks(uuid), public.update_exit_task(uuid, text, text),
  public.save_exit_interview(uuid, jsonb, date), public.complete_clearance(uuid),
  public.fnf_inputs(uuid), public.fnf_compute_inputs(uuid),
  public.add_fnf_item(uuid, text, text, numeric, text), public.cancel_fnf_item(uuid), public.set_fnf_tds(uuid, numeric),
  public.save_fnf_compute(uuid, text, jsonb, jsonb, jsonb), public.review_fnf(uuid), public.approve_fnf(uuid),
  public.mark_fnf_paid(uuid, text, date, text), public.close_separation(uuid, boolean, text),
  public.erase_optional_data(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;
