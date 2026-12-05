-- Module 06: Salary and payroll. A correct, repeatable monthly payroll with payslips. Not a tax engine and
-- not a payment system: the app never moves money.
--
-- Rules
-- - The calculation is pure TypeScript (src/features/payroll/calc.ts). The database gathers the inputs
--   (payroll_inputs), checks blockers, stores the results with a snapshot of inputs and rule versions, and
--   enforces the run's states.
-- - draft -> computed -> reviewed -> approved -> paid -> locked. Recompute only from computed or reviewed.
--   After approval nothing changes; reopening an approved, unpaid run needs a reason (audited).
-- - Approval is refused while: any statutory rule used is unverified, any net is negative, the inputs changed
--   since compute, or (with second approval on) the approver is the person who computed.
-- - Approval inserts payroll_month_locks: leave, time entries, absences and punches of that month freeze.
-- - Only admins see salaries. Employees see their own payslip once the run is paid.

create type public.proration_basis as enum ('calendar_days', 'working_days', 'fixed_30');
create type public.component_type as enum ('earning', 'deduction');
create type public.payroll_run_kind as enum ('regular', 'off_cycle');
create type public.payroll_run_status as enum ('draft', 'computed', 'reviewed', 'approved', 'paid', 'locked');
create type public.payroll_line_side as enum ('earning', 'deduction', 'employer');

-------------------------------------------------------------------------------
-- Working days without clipping at join/exit (the month's basis for a joiner). working_days keeps its
-- behaviour and now calls the same code, so there is still one working-day calculation.
-------------------------------------------------------------------------------
create or replace function private.working_days_of(p_employee_id uuid, p_from date, p_to date, p_clip boolean)
returns setof date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_offs jsonb;
begin
  select * into v_emp from public.employees where id = p_employee_id;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  select w.weekly_offs into v_offs from public.work_weeks w where w.id = v_emp.work_week_id;
  if v_offs is null then
    select w.weekly_offs into v_offs from public.work_weeks w where w.company_id = v_emp.company_id and w.is_default;
  end if;
  v_offs := coalesce(v_offs, '{"0": "all", "6": "all"}'::jsonb);

  return query
    select d::date
    from generate_series(
      case when p_clip then greatest(p_from, v_emp.join_date) else p_from end::timestamp,
      case when p_clip then least(p_to, coalesce(v_emp.exit_date, p_to)) else p_to end::timestamp,
      interval '1 day'
    ) as d
    where not private.is_weekly_off(v_offs, d::date)
      and not exists (
        select 1 from public.holidays h
        where h.company_id = v_emp.company_id
          and h.date = d::date
          and (h.state is null or h.state = v_emp.work_state)
      )
    order by 1;
end;
$$;

create or replace function public.working_days(p_employee_id uuid, p_from date, p_to date)
returns setof date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.employees where id = p_employee_id;
  if v_company is null then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() and not public.can_read_company(v_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  return query select * from private.working_days_of(p_employee_id, p_from, p_to, true);
end;
$$;

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.payroll_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  proration_basis public.proration_basis not null default 'calendar_days',
  require_second_approver boolean not null default false,
  -- Default for new salary structures; each structure records its own choice.
  pf_on_full_wages boolean not null default false,
  -- PF establishment code, ESI code, PT registrations...: {"pf_code": "...", "esi_code": "...", "pt": {"MH": "..."}}
  registrations jsonb not null default '{}'::jsonb check (jsonb_typeof(registrations) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.salary_components (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  code text not null check (code ~ '^[A-Z][A-Z0-9_]{1,19}$' and code not in ('PF_EE', 'EPS', 'EPF_ER', 'EDLI', 'PF_ADMIN', 'ESI_EE', 'ESI_ER', 'PT', 'TDS') and code !~ '^ADJ'),
  type public.component_type not null,
  counts_as_wage boolean not null default false,
  prorated boolean not null default true,
  active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

create table public.salary_structures (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  effective_from date not null,
  pf_applicable boolean not null default true,
  eps_eligible boolean not null default true,
  esi_applicable boolean not null default true,
  pf_full_wages boolean not null default false,
  -- Professional tax slab group (no gender is stored): standard, the women's slab where a state has one, or exempt.
  pt_category text not null default 'standard' check (pt_category in ('standard', 'women', 'exempt')),
  monthly_tds numeric(14, 2) not null default 0 check (monthly_tds >= 0),
  note text check (note is null or length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, effective_from),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (created_by, company_id) references public.memberships (id, company_id)
);

create table public.structure_lines (
  structure_id uuid not null,
  company_id uuid not null,
  component_id uuid not null,
  monthly_amount numeric(14, 2) not null check (monthly_amount >= 0),
  primary key (structure_id, component_id),
  foreign key (structure_id, company_id) references public.salary_structures (id, company_id),
  foreign key (component_id, company_id) references public.salary_components (id, company_id)
);

create table public.statutory_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete restrict, -- null = platform default
  type text not null check (type in ('wage_rule', 'pf', 'esi', 'pt')),
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  effective_from date not null,
  values jsonb not null check (jsonb_typeof(values) = 'object'),
  verified_by text check (verified_by is null or length(trim(verified_by)) between 2 and 120), -- the accountant's name
  verified_on date,
  verification_note text check (verification_note is null or length(verification_note) <= 500),
  recorded_by uuid references public.profiles (id), -- who recorded the verification
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type = 'pt') = (state is not null)),
  check ((verified_by is null) = (verified_on is null))
);
create unique index statutory_rules_uniq on public.statutory_rules
  (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), type, coalesce(state, ''), effective_from);

create table public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  kind public.payroll_run_kind not null default 'regular',
  status public.payroll_run_status not null default 'draft',
  inputs_hash text,
  computed_by uuid,
  computed_at timestamptz,
  reviewed_by uuid,
  reviewed_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  paid_on date,
  locked_at timestamptz,
  reopen_reason text check (reopen_reason is null or length(reopen_reason) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (computed_by, company_id) references public.memberships (id, company_id),
  foreign key (reviewed_by, company_id) references public.memberships (id, company_id),
  foreign key (approved_by, company_id) references public.memberships (id, company_id),
  foreign key (created_by, company_id) references public.memberships (id, company_id)
);
create unique index payroll_runs_one_regular on public.payroll_runs (company_id, month) where kind = 'regular';

create table public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  company_id uuid not null,
  employee_id uuid not null,
  paid_days numeric(6, 2) not null default 0,
  lop_days numeric(6, 2) not null default 0,
  basis_days numeric(6, 2) not null default 0,
  gross numeric(14, 2) not null,
  wages numeric(14, 2) not null,
  pf_wage numeric(14, 2) not null default 0,
  deductions numeric(14, 2) not null,
  employer_cost numeric(14, 2) not null,
  net numeric(14, 2) not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (run_id, employee_id),
  unique (id, company_id),
  foreign key (run_id, company_id) references public.payroll_runs (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index payroll_items_employee_idx on public.payroll_items (employee_id);

create table public.payroll_lines (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  company_id uuid not null,
  code text not null check (length(code) between 1 and 20),
  label text not null check (length(label) between 1 and 120),
  side public.payroll_line_side not null,
  amount numeric(14, 2) not null,
  sort int not null default 0,
  foreign key (item_id, company_id) references public.payroll_items (id, company_id)
);
create index payroll_lines_item_idx on public.payroll_lines (item_id);

create table public.payroll_adjustments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  month date not null check (extract(day from month) = 1),
  label text not null check (length(trim(label)) between 2 and 80),
  side text not null check (side in ('earning', 'deduction')),
  amount numeric(14, 2) not null check (amount > 0),
  counts_as_wage boolean not null default false,
  reason text not null check (length(trim(reason)) between 3 and 500),
  paid_in_run uuid, -- set when the run that pays it is approved
  created_by uuid,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (paid_in_run, company_id) references public.payroll_runs (id, company_id),
  foreign key (created_by, company_id) references public.memberships (id, company_id),
  foreign key (cancelled_by, company_id) references public.memberships (id, company_id)
);
create index payroll_adjustments_month_idx on public.payroll_adjustments (company_id, month);

-- ESI coverage is decided at the start of each contribution period (April-September, October-March) and
-- kept to its end, even if wages rise.
create table public.esi_coverage (
  company_id uuid not null,
  employee_id uuid not null,
  period_start date not null check (extract(day from period_start) = 1 and extract(month from period_start) in (4, 10)),
  covered boolean not null,
  wages numeric(14, 2) not null,
  decided_in_run uuid,
  created_at timestamptz not null default now(),
  primary key (employee_id, period_start),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (decided_in_run, company_id) references public.payroll_runs (id, company_id)
);

-------------------------------------------------------------------------------
-- Defaults per company, and platform statutory rules (UNVERIFIED until an accountant confirms them)
-------------------------------------------------------------------------------
create or replace function private.create_payroll_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.payroll_settings (company_id) values (new.id) on conflict do nothing;
  insert into public.salary_components (company_id, name, code, type, counts_as_wage, prorated, sort)
  values (new.id, 'Basic', 'BASIC', 'earning', true, true, 10),
         (new.id, 'House rent allowance', 'HRA', 'earning', false, true, 20),
         (new.id, 'Special allowance', 'SPECIAL', 'earning', false, true, 30)
  on conflict do nothing;
  return null;
end;
$$;

create trigger default_payroll after insert on public.companies
  for each row execute function private.create_payroll_defaults();

insert into public.payroll_settings (company_id) select id from public.companies on conflict do nothing;
insert into public.salary_components (company_id, name, code, type, counts_as_wage, prorated, sort)
select c.id, v.name, v.code, 'earning', v.wage, true, v.sort
from public.companies c
cross join (values ('Basic', 'BASIC', true, 10), ('House rent allowance', 'HRA', false, 20),
                   ('Special allowance', 'SPECIAL', false, 30)) v(name, code, wage, sort)
on conflict do nothing;

insert into public.statutory_rules (company_id, type, state, effective_from, values) values
  (null, 'wage_rule', null, '2000-01-01', '{"max_excluded_share": 0.5}'),
  (null, 'pf', null, '2000-01-01', '{"employee_rate": 0.12, "employer_rate": 0.12, "eps_rate": 0.0833, "ceiling": 15000, "eps_ceiling": 15000, "edli_rate": 0.005, "edli_ceiling": 15000, "admin_rate": 0.005, "admin_minimum": 500}'),
  (null, 'pf', null, '2026-09-17', '{"employee_rate": 0.12, "employer_rate": 0.12, "eps_rate": 0.0833, "ceiling": 25000, "eps_ceiling": 25000, "edli_rate": 0.005, "edli_ceiling": 15000, "admin_rate": 0.005, "admin_minimum": 500}'),
  (null, 'esi', null, '2000-01-01', '{"employee_rate": 0.0075, "employer_rate": 0.0325, "threshold": 21000}'),
  (null, 'pt', 'MH', '2000-01-01', '{"standard": [{"up_to": 7500, "amount": 0}, {"up_to": 10000, "amount": 175}, {"up_to": null, "amount": 200, "february": 300}], "women": [{"up_to": 25000, "amount": 0}, {"up_to": null, "amount": 200, "february": 300}]}');

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
create or replace function private.require_payroll_admin(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_company_admin(p_company) then
    raise exception 'Only an admin can manage payroll' using errcode = '42501';
  end if;
end;
$$;

-- Is this run's payslip visible to its employees?
create or replace function private.run_released(p_run uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.payroll_runs r where r.id = p_run and r.status in ('paid', 'locked'));
$$;

create or replace function private.has_released_item(p_run uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.run_released(p_run) and exists (
    select 1 from public.payroll_items i where i.run_id = p_run and private.is_own_employee(i.employee_id));
$$;

create or replace function private.item_visible(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.payroll_items i
    where i.id = p_item
      and (public.is_company_admin(i.company_id) or (private.is_own_employee(i.employee_id) and private.run_released(i.run_id))));
$$;

-- Was this salary structure used by an approved (or later) run? Then it is history and cannot change.
create or replace function private.structure_used(p_structure uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.payroll_items i join public.payroll_runs r on r.id = i.run_id
    where r.status in ('approved', 'paid', 'locked') and i.snapshot -> 'structure_ids' ? p_structure::text);
$$;

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------
-- Items and lines of a run change only while it is draft, computed or reviewed: a locked run cannot change.
create or replace function private.payroll_items_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid;
  v_status public.payroll_run_status;
begin
  if tg_table_name = 'payroll_items' then
    v_run := coalesce(to_jsonb(new) ->> 'run_id', to_jsonb(old) ->> 'run_id')::uuid;
  else
    select i.run_id into v_run from public.payroll_items i
    where i.id = coalesce(to_jsonb(new) ->> 'item_id', to_jsonb(old) ->> 'item_id')::uuid;
  end if;
  select status into v_status from public.payroll_runs where id = v_run;
  if v_status is not null and v_status not in ('draft', 'computed', 'reviewed') then
    raise exception 'This payroll run is % and cannot change', v_status using errcode = '42501', hint = 'run_frozen';
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function private.payroll_runs_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Payroll runs are kept' using errcode = '42501';
  end if;
  if new.company_id <> old.company_id or new.month <> old.month or new.kind <> old.kind then
    raise exception 'A payroll run cannot move' using errcode = '42501';
  end if;
  if old.status = 'locked' then
    raise exception 'This payroll run is locked' using errcode = '42501', hint = 'run_frozen';
  end if;
  return new;
end;
$$;

create or replace function private.salary_structures_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'structure_id', to_jsonb(old) ->> 'structure_id')::uuid;
begin
  if tg_table_name = 'structure_lines' then
    v_id := coalesce(to_jsonb(new) ->> 'structure_id', to_jsonb(old) ->> 'structure_id')::uuid;
  end if;
  if tg_op <> 'INSERT' or tg_table_name = 'structure_lines' then
    if private.structure_used(v_id) then
      raise exception 'This salary structure was used by an approved payroll; add a new one from a later date'
        using errcode = '42501', hint = 'structure_used';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function private.statutory_rules_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.verified_on is not null or exists (
      select 1 from public.payroll_items i where i.snapshot -> 'rule_ids' ? old.id::text) then
      raise exception 'A verified or used rule is kept; add a newer one instead' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.values is distinct from old.values and (old.verified_on is not null or exists (
      select 1 from public.payroll_items i where i.snapshot -> 'rule_ids' ? old.id::text)) then
    raise exception 'A verified or used rule cannot change; add one with a later effective date' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.payroll_adjustments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.payroll_adjustments := coalesce(new, old);
begin
  if tg_op = 'DELETE' then
    raise exception 'Adjustments are cancelled, never deleted' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'paid_in_run' - 'cancelled_at' - 'cancelled_by') is distinct from
       (to_jsonb(old) - 'paid_in_run' - 'cancelled_at' - 'cancelled_by') then
      raise exception 'An adjustment cannot be edited; cancel it and add a new one' using errcode = '42501';
    end if;
    if old.paid_in_run is not null and new.cancelled_at is not null and old.cancelled_at is null then
      raise exception 'This adjustment was paid; correct it in a later month' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' then
    perform private.raise_if_locked(v_row.company_id, v_row.month, v_row.month);
  end if;
  return new;
end;
$$;

create trigger set_updated_at before update on public.payroll_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.salary_components for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.salary_structures for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.statutory_rules for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.payroll_runs for each row execute function private.set_updated_at();
create trigger guard before insert or update or delete on public.payroll_items for each row execute function private.payroll_items_guard();
create trigger guard before insert or update or delete on public.payroll_lines for each row execute function private.payroll_items_guard();
create trigger guard before update or delete on public.payroll_runs for each row execute function private.payroll_runs_guard();
create trigger guard before update or delete on public.salary_structures for each row execute function private.salary_structures_guard();
create trigger guard before insert or update or delete on public.structure_lines for each row execute function private.salary_structures_guard();
create trigger guard before update or delete on public.statutory_rules for each row execute function private.statutory_rules_guard();
create trigger guard before insert or update or delete on public.payroll_adjustments for each row execute function private.payroll_adjustments_guard();
create trigger no_delete before delete on public.salary_components for each row execute function private.no_delete();
create trigger no_delete before delete on public.esi_coverage for each row execute function private.no_delete();

-- Items and lines are derived (and repeated in the run's snapshot); everything else is audited.
create trigger audit after insert or update on public.payroll_settings for each row execute function private.audit_row();
create trigger audit after insert or update on public.salary_components for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.salary_structures for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.structure_lines for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.statutory_rules for each row execute function private.audit_row();
create trigger audit after insert or update on public.payroll_runs for each row execute function private.audit_row();
create trigger audit after insert or update on public.payroll_adjustments for each row execute function private.audit_row();
create trigger audit after insert on public.esi_coverage for each row execute function private.audit_row();

-------------------------------------------------------------------------------
-- Row-level security: salaries are for admins only; employees see their own released payslips
-------------------------------------------------------------------------------
alter table public.payroll_settings enable row level security;
alter table public.salary_components enable row level security;
alter table public.salary_structures enable row level security;
alter table public.structure_lines enable row level security;
alter table public.statutory_rules enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payroll_items enable row level security;
alter table public.payroll_lines enable row level security;
alter table public.payroll_adjustments enable row level security;
alter table public.esi_coverage enable row level security;

create policy payroll_settings_select on public.payroll_settings for select to authenticated using (public.is_company_admin(company_id));
create policy payroll_settings_update on public.payroll_settings for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy salary_components_select on public.salary_components for select to authenticated using (public.is_company_admin(company_id));
create policy salary_components_insert on public.salary_components for insert to authenticated with check (public.is_company_admin(company_id));
create policy salary_components_update on public.salary_components for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy salary_structures_select on public.salary_structures for select to authenticated using (public.is_company_admin(company_id));
create policy structure_lines_select on public.structure_lines for select to authenticated using (public.is_company_admin(company_id));

-- Platform defaults are public knowledge (rates and ceilings); company overrides are for that company's admins.
create policy statutory_rules_select on public.statutory_rules for select to authenticated
  using (company_id is null or public.is_company_admin(company_id));

create policy payroll_runs_select on public.payroll_runs for select to authenticated
  using (public.is_company_admin(company_id) or private.has_released_item(id));
create policy payroll_items_select on public.payroll_items for select to authenticated
  using (public.is_company_admin(company_id) or (private.is_own_employee(employee_id) and private.run_released(run_id)));
create policy payroll_lines_select on public.payroll_lines for select to authenticated
  using (private.item_visible(item_id));

create policy payroll_adjustments_select on public.payroll_adjustments for select to authenticated using (public.is_company_admin(company_id));
create policy esi_coverage_select on public.esi_coverage for select to authenticated using (public.is_company_admin(company_id));

revoke all on public.payroll_settings, public.salary_components, public.salary_structures, public.structure_lines,
  public.statutory_rules, public.payroll_runs, public.payroll_items, public.payroll_lines, public.payroll_adjustments,
  public.esi_coverage from anon, authenticated;
grant select on public.payroll_settings, public.salary_components, public.salary_structures, public.structure_lines,
  public.statutory_rules, public.payroll_runs, public.payroll_items, public.payroll_lines, public.payroll_adjustments,
  public.esi_coverage to authenticated;
grant update (proration_basis, require_second_approver, pf_on_full_wages, registrations) on public.payroll_settings to authenticated;
grant insert (company_id, name, code, type, counts_as_wage, prorated, sort), update (name, counts_as_wage, prorated, active, sort)
  on public.salary_components to authenticated;

-------------------------------------------------------------------------------
-- Structures and adjustments
-------------------------------------------------------------------------------
-- Save a structure with all its lines, atomically. p_lines: [{"component_id": uuid, "monthly_amount": "15000.00"}]
create or replace function public.save_salary_structure(
  p_employee uuid, p_effective_from date, p_lines jsonb,
  p_pf_applicable boolean, p_eps_eligible boolean, p_esi_applicable boolean, p_pf_full_wages boolean,
  p_pt_category text, p_monthly_tds numeric, p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_company);
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add at least one component' using errcode = 'P0001';
  end if;
  insert into public.salary_structures (company_id, employee_id, effective_from, pf_applicable, eps_eligible, esi_applicable,
                                        pf_full_wages, pt_category, monthly_tds, note, created_by)
  values (v_company, p_employee, p_effective_from, p_pf_applicable, p_eps_eligible, p_esi_applicable, p_pf_full_wages,
          p_pt_category, coalesce(p_monthly_tds, 0), nullif(trim(p_note), ''), private.my_membership(v_company))
  on conflict (employee_id, effective_from) do update
    set pf_applicable = excluded.pf_applicable, eps_eligible = excluded.eps_eligible, esi_applicable = excluded.esi_applicable,
        pf_full_wages = excluded.pf_full_wages, pt_category = excluded.pt_category, monthly_tds = excluded.monthly_tds,
        note = excluded.note
  returning id into v_id;
  delete from public.structure_lines where structure_id = v_id;
  insert into public.structure_lines (structure_id, company_id, component_id, monthly_amount)
  select v_id, v_company, (x ->> 'component_id')::uuid, (x ->> 'monthly_amount')::numeric
  from jsonb_array_elements(p_lines) x
  where (x ->> 'monthly_amount')::numeric > 0;
  if not found then
    raise exception 'Add at least one component with an amount' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create or replace function public.add_payroll_adjustment(
  p_employee uuid, p_month date, p_label text, p_side text, p_amount numeric, p_counts_as_wage boolean, p_reason text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_company);
  if exists (select 1 from public.payroll_runs r where r.company_id = v_company and r.month = p_month
             and r.kind = 'regular' and r.status in ('approved', 'paid', 'locked')) then
    raise exception 'Payroll for this month is approved: add the adjustment to a later month' using errcode = 'P0001',
      hint = 'payroll_locked';
  end if;
  insert into public.payroll_adjustments (company_id, employee_id, month, label, side, amount, counts_as_wage, reason, created_by)
  values (v_company, p_employee, date_trunc('month', p_month)::date, trim(p_label), p_side, p_amount, p_counts_as_wage,
          trim(p_reason), private.my_membership(v_company))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cancel_payroll_adjustment(p_adjustment uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_a public.payroll_adjustments;
begin
  select * into v_a from public.payroll_adjustments where id = p_adjustment for update;
  if not found then
    raise exception 'Adjustment not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_a.company_id);
  update public.payroll_adjustments set cancelled_at = now(), cancelled_by = private.my_membership(v_a.company_id)
  where id = p_adjustment and cancelled_at is null;
end;
$$;

-------------------------------------------------------------------------------
-- Statutory rules
-------------------------------------------------------------------------------
-- Platform defaults (p_company null) are written by a platform admin; a company admin may add overrides.
create or replace function public.save_statutory_rule(
  p_company uuid, p_type text, p_state text, p_effective_from date, p_values jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_company is null then
    if not public.is_platform_admin() then
      raise exception 'Only a platform admin can change the default rules' using errcode = '42501';
    end if;
  else
    perform private.require_payroll_admin(p_company);
  end if;
  insert into public.statutory_rules (company_id, type, state, effective_from, values)
  values (p_company, p_type, nullif(p_state, ''), p_effective_from, p_values)
  on conflict (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), type, coalesce(state, ''), effective_from)
  do update set values = excluded.values
  returning id into v_id;
  return v_id;
end;
$$;

-- Record that an accountant confirmed a rule. Platform rules: a platform admin; company rules: a company admin.
create or replace function public.verify_statutory_rule(p_rule uuid, p_verified_by text, p_verified_on date, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rule public.statutory_rules;
begin
  select * into v_rule from public.statutory_rules where id = p_rule for update;
  if not found then
    raise exception 'Rule not found' using errcode = 'P0002';
  end if;
  if v_rule.company_id is null then
    if not public.is_platform_admin() then
      raise exception 'Only a platform admin can verify a default rule' using errcode = '42501';
    end if;
  else
    perform private.require_payroll_admin(v_rule.company_id);
  end if;
  if length(trim(coalesce(p_verified_by, ''))) < 2 or p_verified_on is null or p_verified_on > current_date then
    raise exception 'Give the name of the person who checked it and the date' using errcode = 'P0001';
  end if;
  update public.statutory_rules
    set verified_by = trim(p_verified_by), verified_on = p_verified_on, verification_note = nullif(trim(p_note), ''),
        recorded_by = auth.uid()
    where id = p_rule;
end;
$$;

-------------------------------------------------------------------------------
-- Runs: inputs, blockers, compute, review, approve, reopen, pay, lock
-------------------------------------------------------------------------------
create or replace function public.create_payroll_run(p_company uuid, p_month date, p_kind public.payroll_run_kind default 'regular')
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_id uuid;
begin
  perform private.require_payroll_admin(p_company);
  if v_month > date_trunc('month', private.company_today(p_company))::date then
    raise exception 'That month has not started yet' using errcode = 'P0001';
  end if;
  begin
    insert into public.payroll_runs (company_id, month, kind, created_by)
    values (p_company, v_month, p_kind, private.my_membership(p_company))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'There is already a regular payroll for this month' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

-- Everything the calculation needs, as one deterministic document (its md5 detects changes before approval).
create or replace function public.payroll_inputs(p_run uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
  v_start date;
  v_end date;
  v_period date;
  v_result jsonb;
begin
  select * into v_run from public.payroll_runs where id = p_run;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() then
    perform private.require_payroll_admin(v_run.company_id);
  end if;
  v_start := v_run.month;
  v_end := (v_run.month + interval '1 month' - interval '1 day')::date;
  v_period := case when extract(month from v_start) between 4 and 9 then make_date(extract(year from v_start)::int, 4, 1)
                   when extract(month from v_start) >= 10 then make_date(extract(year from v_start)::int, 10, 1)
                   else make_date(extract(year from v_start)::int - 1, 10, 1) end;

  with emps as (
    select e.*, greatest(v_start, e.join_date) as eligible_from, least(v_end, coalesce(e.exit_date, v_end)) as eligible_to
    from public.employees e
    where e.company_id = v_run.company_id and e.join_date <= v_end and (e.exit_date is null or e.exit_date >= v_start)
  )
  select jsonb_build_object(
    'run', jsonb_build_object('id', v_run.id, 'month', v_run.month, 'kind', v_run.kind),
    'month_start', v_start, 'month_end', v_end, 'days_in_month', v_end - v_start + 1,
    'esi_period_start', v_period,
    'settings', (select jsonb_build_object('proration_basis', s.proration_basis) from public.payroll_settings s where s.company_id = v_run.company_id),
    'rules', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'type', r.type, 'state', r.state, 'effective_from', r.effective_from,
                                                   'values', r.values) order by r.type, r.state), '[]')
      from (
        select distinct on (x.type, coalesce(x.state, '')) x.*
        from public.statutory_rules x
        where (x.company_id is null or x.company_id = v_run.company_id) and x.effective_from <= v_start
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
          where a.employee_id = e.id and a.month = v_start and a.cancelled_at is null
            and (a.paid_in_run is null or a.paid_in_run = v_run.id)),
        -- A decision made by this run itself is not an input (recomputing makes it again).
        'esi_covered', (select to_jsonb(c.covered) from public.esi_coverage c where c.employee_id = e.id and c.period_start = v_period
                          and c.decided_in_run is distinct from v_run.id)
      ) order by e.code)
      from emps e
      join public.memberships m on m.id = e.membership_id
      join public.profiles p on p.id = m.user_id
      where v_run.kind = 'regular' or exists (
        select 1 from public.payroll_adjustments a where a.employee_id = e.id and a.month = v_start
          and a.cancelled_at is null and (a.paid_in_run is null or a.paid_in_run = v_run.id))
    ), '[]')
  ) into v_result;
  return v_result;
end;
$$;

-- The inputs and their hash from one snapshot: the app calculates from these and sends the hash back with the
-- results, so a change in between (or before approval) is noticed.
create or replace function public.payroll_compute_inputs(p_run uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := public.payroll_inputs(p_run);
begin
  return jsonb_build_object('hash', md5(v::text), 'inputs', v);
end;
$$;

-- What stops a compute: unapproved leave or time in the month, missing structure or bank details, and
-- unreviewed attendance exceptions for companies using punches.
create or replace function public.payroll_blockers(p_run uuid)
returns table (code text, employee_id uuid, detail text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
  v_start date;
  v_end date;
begin
  select * into v_run from public.payroll_runs where id = p_run;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() then
    perform private.require_payroll_admin(v_run.company_id);
  end if;
  v_start := v_run.month;
  v_end := (v_run.month + interval '1 month' - interval '1 day')::date;

  return query
    select 'leave_pending', q.employee_id, 'Leave from ' || q.from_date || ' to ' || q.to_date || ' is waiting for a decision'
    from public.leave_requests q
    where q.company_id = v_run.company_id and q.status = 'submitted' and q.from_date <= v_end and q.to_date >= v_start;
  return query
    select distinct on (t.id) 'time_unapproved', t.employee_id, 'Timesheet for the week of ' || t.week_start || ' is ' || t.status::text
    from public.timesheets t join public.time_entries x on x.timesheet_id = t.id
    where t.company_id = v_run.company_id and t.status <> 'approved' and x.work_date between v_start and v_end;
  if v_run.kind = 'regular' then
    return query
      select 'no_structure', e.id, 'No salary structure in force'
      from public.employees e join public.memberships m on m.id = e.membership_id
      where e.company_id = v_run.company_id and e.join_date <= v_end and (e.exit_date is null or e.exit_date >= v_start)
        and not exists (select 1 from public.salary_structures s where s.employee_id = e.id
                        and s.effective_from <= least(v_end, coalesce(e.exit_date, v_end)));
  end if;
  return query
    select 'no_bank', e.id, 'Bank account or IFSC missing'
    from public.employees e
    left join public.employee_private ep on ep.employee_id = e.id
    where e.company_id = v_run.company_id and e.join_date <= v_end and (e.exit_date is null or e.exit_date >= v_start)
      and (ep.bank_account is null or ep.ifsc is null)
      and (v_run.kind = 'regular' or exists (select 1 from public.payroll_adjustments a where a.employee_id = e.id
                                             and a.month = v_start and a.cancelled_at is null));
  if exists (select 1 from public.attendance_settings s where s.company_id = v_run.company_id and s.attendance_mode = 'punches') then
    return query
      select 'attendance_unreviewed', d.employee_id, 'Attendance on ' || d.date || ' (' || replace(d.status::text, '_', ' ') || ') is not reviewed'
      from public.attendance_days d
      where d.company_id = v_run.company_id and d.date between v_start and v_end and d.is_exception and d.reviewed_at is null;
  end if;
end;
$$;

-- Store a computed run. p_items: [{employee_id, paid_days, lop_days, basis_days, gross, wages, pf_wage, deductions,
-- employer_cost, net, snapshot, lines: [{code, label, side, amount}], esi: {period_start, covered, wages} | null}]
create or replace function public.save_payroll_compute(p_run uuid, p_items jsonb, p_inputs_hash text)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
  v_item uuid;
  v_count int := 0;
  x jsonb;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  if v_run.status not in ('draft', 'computed', 'reviewed') then
    raise exception 'This payroll is % and cannot be recomputed', v_run.status using errcode = 'P0001', hint = 'run_frozen';
  end if;
  if exists (select 1 from public.payroll_blockers(p_run)) then
    raise exception 'Clear the blockers before computing' using errcode = 'P0001', hint = 'blockers';
  end if;
  if p_inputs_hash is distinct from md5(public.payroll_inputs(p_run)::text) then
    raise exception 'The inputs changed while computing; compute again' using errcode = 'P0001', hint = 'stale';
  end if;

  delete from public.payroll_lines l using public.payroll_items i where l.item_id = i.id and i.run_id = p_run;
  delete from public.payroll_items where run_id = p_run;
  for x in select * from jsonb_array_elements(p_items) loop
    insert into public.payroll_items (run_id, company_id, employee_id, paid_days, lop_days, basis_days, gross, wages, pf_wage,
                                      deductions, employer_cost, net, snapshot)
    values (p_run, v_run.company_id, (x ->> 'employee_id')::uuid, (x ->> 'paid_days')::numeric, (x ->> 'lop_days')::numeric,
            (x ->> 'basis_days')::numeric, (x ->> 'gross')::numeric, (x ->> 'wages')::numeric, (x ->> 'pf_wage')::numeric,
            (x ->> 'deductions')::numeric, (x ->> 'employer_cost')::numeric, (x ->> 'net')::numeric, x -> 'snapshot')
    returning id into v_item;
    insert into public.payroll_lines (item_id, company_id, code, label, side, amount, sort)
    select v_item, v_run.company_id, l ->> 'code', l ->> 'label', (l ->> 'side')::public.payroll_line_side, (l ->> 'amount')::numeric, n
    from jsonb_array_elements(x -> 'lines') with ordinality as t(l, n);
    if jsonb_typeof(x -> 'esi') = 'object' then
      insert into public.esi_coverage (company_id, employee_id, period_start, covered, wages, decided_in_run)
      values (v_run.company_id, (x ->> 'employee_id')::uuid, (x -> 'esi' ->> 'period_start')::date,
              (x -> 'esi' ->> 'covered')::boolean, (x -> 'esi' ->> 'wages')::numeric, p_run)
      on conflict (employee_id, period_start) do update set covered = excluded.covered, wages = excluded.wages
        where public.esi_coverage.decided_in_run = p_run;
    end if;
    v_count := v_count + 1;
  end loop;
  update public.payroll_runs
    set status = 'computed', inputs_hash = p_inputs_hash, computed_by = private.my_membership(v_run.company_id),
        computed_at = now(), reviewed_by = null, reviewed_at = null
    where id = p_run;
  return v_count;
end;
$$;

create or replace function public.review_payroll_run(p_run uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  if v_run.status <> 'computed' then
    raise exception 'Only a computed payroll can be marked reviewed' using errcode = 'P0001';
  end if;
  update public.payroll_runs set status = 'reviewed', reviewed_by = private.my_membership(v_run.company_id), reviewed_at = now()
  where id = p_run;
end;
$$;

create or replace function public.approve_payroll_run(p_run uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
  v_me uuid;
  v_unverified text;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  v_me := private.my_membership(v_run.company_id);
  if v_run.status <> 'reviewed' then
    raise exception 'Review the payroll before approving it' using errcode = 'P0001';
  end if;
  if (select require_second_approver from public.payroll_settings where company_id = v_run.company_id) and v_me = v_run.computed_by then
    raise exception 'Someone other than the person who computed it must approve' using errcode = '42501', hint = 'second_approver';
  end if;
  if exists (select 1 from public.payroll_items where run_id = p_run and net < 0) then
    raise exception 'A payslip has a negative net pay; correct it first' using errcode = 'P0001', hint = 'negative_net';
  end if;
  select string_agg(distinct r.type || coalesce(' ' || r.state, '') || ' from ' || r.effective_from, ', ') into v_unverified
  from public.statutory_rules r
  where r.verified_on is null and exists (
    select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'rule_ids' ? r.id::text);
  if v_unverified is not null then
    raise exception 'These statutory rules are not verified by an accountant yet: %', v_unverified
      using errcode = 'P0001', hint = 'unverified_rules';
  end if;
  if v_run.inputs_hash is distinct from md5(public.payroll_inputs(p_run)::text) then
    raise exception 'Leave, time, attendance or salaries changed since this payroll was computed; compute again'
      using errcode = 'P0001', hint = 'stale';
  end if;
  if exists (select 1 from public.payroll_adjustments a
             where a.paid_in_run is not null and a.paid_in_run <> p_run and a.company_id = v_run.company_id
               and exists (select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'adjustment_ids' ? a.id::text)) then
    raise exception 'An adjustment in this payroll was paid by another run; compute again' using errcode = 'P0001', hint = 'stale';
  end if;

  update public.payroll_runs set status = 'approved', approved_by = v_me, approved_at = now() where id = p_run;
  update public.payroll_adjustments a set paid_in_run = p_run
  where a.company_id = v_run.company_id and a.paid_in_run is null
    and exists (select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'adjustment_ids' ? a.id::text);
  if v_run.kind = 'regular' then
    insert into public.payroll_month_locks (company_id, month, locked_by) values (v_run.company_id, v_run.month, auth.uid())
    on conflict do nothing;
  end if;
end;
$$;

create or replace function public.reopen_payroll_run(p_run uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  if v_run.status <> 'approved' then
    raise exception 'Only an approved, unpaid payroll can be reopened' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Say why it is being reopened' using errcode = 'P0001';
  end if;
  update public.payroll_runs
    set status = 'reviewed', reopen_reason = trim(p_reason), approved_by = null, approved_at = null
    where id = p_run;
  update public.payroll_adjustments set paid_in_run = null where paid_in_run = p_run;
  if v_run.kind = 'regular' then
    delete from public.payroll_month_locks where company_id = v_run.company_id and month = v_run.month;
  end if;
end;
$$;

create or replace function public.mark_payroll_paid(p_run uuid, p_paid_on date)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  if v_run.status <> 'approved' then
    raise exception 'Only an approved payroll can be marked paid' using errcode = 'P0001';
  end if;
  if p_paid_on is null or p_paid_on > private.company_today(v_run.company_id) then
    raise exception 'Give the date the salaries were paid' using errcode = 'P0001';
  end if;
  update public.payroll_runs set status = 'paid', paid_on = p_paid_on where id = p_run;
end;
$$;

create or replace function public.lock_payroll_run(p_run uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  if v_run.status <> 'paid' then
    raise exception 'Only a paid payroll can be locked' using errcode = 'P0001';
  end if;
  update public.payroll_runs set status = 'locked', locked_at = now() where id = p_run;
end;
$$;

-------------------------------------------------------------------------------
-- The month lock also freezes attendance punches and days (module 05b already refuses them); time entries,
-- absences and leave already check payroll_month_locks.
-------------------------------------------------------------------------------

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
  private.run_released(uuid), private.has_released_item(uuid), private.item_visible(uuid)
  to authenticated;

revoke execute on function
  public.save_salary_structure(uuid, date, jsonb, boolean, boolean, boolean, boolean, text, numeric, text),
  public.add_payroll_adjustment(uuid, date, text, text, numeric, boolean, text), public.cancel_payroll_adjustment(uuid),
  public.save_statutory_rule(uuid, text, text, date, jsonb), public.verify_statutory_rule(uuid, text, date, text),
  public.create_payroll_run(uuid, date, public.payroll_run_kind), public.payroll_inputs(uuid), public.payroll_compute_inputs(uuid),
  public.payroll_blockers(uuid),
  public.save_payroll_compute(uuid, jsonb, text), public.review_payroll_run(uuid), public.approve_payroll_run(uuid),
  public.reopen_payroll_run(uuid, text), public.mark_payroll_paid(uuid, date), public.lock_payroll_run(uuid)
  from public, anon;
grant execute on function
  public.save_salary_structure(uuid, date, jsonb, boolean, boolean, boolean, boolean, text, numeric, text),
  public.add_payroll_adjustment(uuid, date, text, text, numeric, boolean, text), public.cancel_payroll_adjustment(uuid),
  public.save_statutory_rule(uuid, text, text, date, jsonb), public.verify_statutory_rule(uuid, text, date, text),
  public.create_payroll_run(uuid, date, public.payroll_run_kind), public.payroll_inputs(uuid), public.payroll_compute_inputs(uuid),
  public.payroll_blockers(uuid),
  public.save_payroll_compute(uuid, jsonb, text), public.review_payroll_run(uuid), public.approve_payroll_run(uuid),
  public.reopen_payroll_run(uuid, text), public.mark_payroll_paid(uuid, date), public.lock_payroll_run(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;
