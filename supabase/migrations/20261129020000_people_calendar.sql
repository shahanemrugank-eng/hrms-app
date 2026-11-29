-- Module 02: People and calendar.
-- Employee records, reporting lines, private details, documents, announcements,
-- and the working calendar (work weeks and holidays) that leave, time and payroll share.
--
-- Access
-- - Job records, departments, work weeks, holidays, published announcements: everyone in the company
--   (and read-only support).
-- - employee_private and documents: that employee and company admins only. Not managers, not support.
-- - Changes: admins. An employee may change only their own photo (and their phone, on profiles).

-------------------------------------------------------------------------------
-- Module 01 follow-ups
-------------------------------------------------------------------------------
-- Employees change their phone and photo only; names are changed by an admin (server-side).
revoke update (full_name) on public.profiles from authenticated;

-- Hosted Supabase does not grant the service role EXECUTE on new public functions by default
-- (local does). Make it explicit so both behave the same.
grant execute on all functions in schema public to service_role;

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
-- weekly_offs: {"<weekday 0=Sun..6=Sat>": "all" | [occurrences 1..5]}
-- e.g. {"0": "all", "6": [2, 4]} = every Sunday, and the 2nd and 4th Saturday of the month.
create or replace function private.valid_weekly_offs(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) as e(k, v)
       where e.k not in ('0', '1', '2', '3', '4', '5', '6')
          or not (
            (jsonb_typeof(e.v) = 'string' and e.v = '"all"'::jsonb)
            or (
              jsonb_typeof(e.v) = 'array'
              and jsonb_array_length(e.v) between 1 and 5
              and not exists (
                select 1 from jsonb_array_elements(e.v) o
                where jsonb_typeof(o) <> 'number' or o::text not in ('1', '2', '3', '4', '5')
              )
            )
          )
     );
$$;

create or replace function private.is_weekly_off(p_offs jsonb, p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case jsonb_typeof(p_offs -> extract(dow from p_date)::int::text)
    when 'string' then true
    when 'array' then (p_offs -> extract(dow from p_date)::int::text) @> to_jsonb(ceil(extract(day from p_date) / 7.0)::int)
    else false
  end;
$$;

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index departments_name_uniq on public.departments (company_id, lower(name));

create table public.work_weeks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  weekly_offs jsonb not null default '{"0": "all", "6": "all"}'::jsonb check (private.valid_weekly_offs(weekly_offs)),
  hours_per_day numeric(4, 2) not null default 8 check (hours_per_day > 0 and hours_per_day <= 24),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index work_weeks_name_uniq on public.work_weeks (company_id, lower(name));
create unique index work_weeks_one_default on public.work_weeks (company_id) where is_default;

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  date date not null,
  name text not null check (length(trim(name)) between 1 and 120),
  -- null = the whole company; otherwise a two-letter Indian state/UT code (MH, KA, DL…)
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now()
);
create unique index holidays_uniq on public.holidays (company_id, date, coalesce(state, ''));

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  membership_id uuid not null unique,
  code text not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$'),
  department_id uuid,
  designation text check (designation is null or length(designation) <= 100),
  manager_id uuid,
  work_week_id uuid,
  work_state text check (work_state is null or work_state ~ '^[A-Z]{2}$'),
  join_date date not null,
  exit_date date check (exit_date is null or exit_date >= join_date),
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  -- Everything an employee points at must belong to the same company.
  foreign key (membership_id, company_id) references public.memberships (id, company_id),
  foreign key (department_id, company_id) references public.departments (id, company_id),
  foreign key (manager_id, company_id) references public.employees (id, company_id),
  foreign key (work_week_id, company_id) references public.work_weeks (id, company_id),
  check (manager_id is distinct from id),
  check (photo_path is null or photo_path like company_id::text || '/' || id::text || '/%')
);
create unique index employees_code_uniq on public.employees (company_id, upper(code));
create index employees_manager_idx on public.employees (manager_id);

create table public.employee_private (
  employee_id uuid primary key,
  company_id uuid not null,
  date_of_birth date check (date_of_birth is null or date_of_birth between '1900-01-01' and current_date),
  -- AES-256-GCM ciphertext written by the app ("v1:..."); the key never reaches the database.
  pan text check (pan is null or pan like 'v1:%'),
  pan_last4 text check (pan_last4 is null or pan_last4 ~ '^[A-Z0-9]{4}$'),
  bank_account text check (bank_account is null or bank_account like 'v1:%'),
  bank_account_last4 text check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{4}$'),
  ifsc text check (ifsc is null or ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  uan text check (uan is null or uan ~ '^[0-9]{12}$'),
  esi_number text check (esi_number is null or esi_number ~ '^([0-9]{10}|[0-9]{17})$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  type text not null check (type in ('id_proof', 'address_proof', 'offer_letter', 'contract', 'education', 'payslip', 'other')),
  title text not null check (length(trim(title)) between 1 and 120),
  storage_path text not null unique,
  uploaded_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  check (storage_path like company_id::text || '/' || employee_id::text || '/%')
);
create index documents_employee_idx on public.documents (employee_id);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 200),
  body text not null check (length(body) <= 10000),
  published_at timestamptz, -- null = draft
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_company_idx on public.announcements (company_id, published_at desc);

-------------------------------------------------------------------------------
-- Shared building blocks
-------------------------------------------------------------------------------
-- The caller's employee record in a company (null if none, or not an active member).
create or replace function public.my_employee_id(p_company_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.employees e
  join public.memberships m on m.id = e.membership_id
  where e.company_id = p_company_id
    and m.user_id = (select auth.uid())
    and public.is_member(p_company_id);
$$;

-- Is this employee a direct report of the caller?
create or replace function public.manages(p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee_id
      and e.manager_id is not null
      and e.manager_id = public.my_employee_id(e.company_id)
  );
$$;

-- Is this the caller's own employee record?
create or replace function private.is_own_employee(p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    join public.memberships m on m.id = e.membership_id
    where e.id = p_employee_id
      and m.user_id = (select auth.uid())
      and public.is_member(e.company_id)
  );
$$;

create or replace function private.company_today(p_company_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone c.timezone)::date from public.companies c where c.id = p_company_id;
$$;

-- Direct reports who are still with the company (not exited, membership not inactive).
create or replace function private.active_report_count(p_employee_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.employees r
  join public.memberships m on m.id = r.membership_id
  where r.manager_id = p_employee_id
    and m.status <> 'inactive'
    and (r.exit_date is null or r.exit_date >= private.company_today(r.company_id));
$$;

-- The working dates for an employee between two dates (inclusive), in order.
-- Applies their work week (or the company default; Saturday + Sunday off if none),
-- company-wide holidays and holidays of their state, and their join and exit dates.
-- THE one implementation: leave, attendance and payroll all call this.
create or replace function public.working_days(p_employee_id uuid, p_from date, p_to date)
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
  if not private.is_trusted() and not public.can_read_company(v_emp.company_id) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;

  select w.weekly_offs into v_offs from public.work_weeks w where w.id = v_emp.work_week_id;
  if v_offs is null then
    select w.weekly_offs into v_offs from public.work_weeks w where w.company_id = v_emp.company_id and w.is_default;
  end if;
  v_offs := coalesce(v_offs, '{"0": "all", "6": "all"}'::jsonb);

  return query
    select d::date
    from generate_series(
      greatest(p_from, v_emp.join_date)::timestamp,
      least(p_to, coalesce(v_emp.exit_date, p_to))::timestamp,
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

-- Who approves this employee's requests: their active manager; otherwise another active admin;
-- otherwise the company's fallback approver. Never the requester. Returns a membership id,
-- or null when nobody qualifies (callers must then refuse the request with a clear message).
create or replace function public.approver_for(p_employee_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_fallback uuid;
  v_today date;
  v_result uuid;
begin
  select * into v_emp from public.employees where id = p_employee_id;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() and not public.can_read_company(v_emp.company_id) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;

  select c.fallback_approver_id into v_fallback from public.companies c where c.id = v_emp.company_id;
  v_today := private.company_today(v_emp.company_id);

  -- 1. The active manager.
  select m.id into v_result
  from public.employees mgr
  join public.memberships m on m.id = mgr.membership_id
  where mgr.id = v_emp.manager_id
    and m.status = 'active'
    and (mgr.exit_date is null or mgr.exit_date >= v_today)
    and m.id <> v_emp.membership_id;
  if v_result is not null then return v_result; end if;

  -- 2. Another active admin (the longest-standing one, so the answer is stable).
  select m.id into v_result
  from public.memberships m
  where m.company_id = v_emp.company_id
    and m.role = 'admin'
    and m.status = 'active'
    and m.id <> v_emp.membership_id
    and not exists (
      select 1 from public.employees x where x.membership_id = m.id and x.exit_date < v_today
    )
  order by m.created_at, m.id
  limit 1;
  if v_result is not null then return v_result; end if;

  -- 3. The company's fallback approver.
  select m.id into v_result
  from public.memberships m
  where m.id = v_fallback and m.status = 'active' and m.id <> v_emp.membership_id;
  return v_result;
end;
$$;

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------
-- No reporting loops (A -> B -> A), checked under a per-company lock so two concurrent
-- changes cannot together create one.
create or replace function private.employees_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Non-admins may change only their own photo.
  if tg_op = 'UPDATE' and not private.is_trusted() and not public.is_company_admin(old.company_id) then
    if (to_jsonb(new) - 'photo_path' - 'updated_at') is distinct from (to_jsonb(old) - 'photo_path' - 'updated_at') then
      raise exception 'Only an admin can change job details' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.company_id <> old.company_id then
    raise exception 'An employee cannot move to another company' using errcode = '42501';
  end if;

  if new.manager_id is not null and (tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id) then
    perform pg_advisory_xact_lock(hashtextextended('reporting:' || new.company_id::text, 0));
    if exists (
      with recursive chain(id) as (
        select new.manager_id
        union
        select e.manager_id from public.employees e join chain c on e.id = c.id where e.manager_id is not null
      )
      select 1 from chain where id = new.id
    ) then
      raise exception 'This would create a reporting loop' using errcode = '23514', hint = 'reporting_loop';
    end if;
  end if;

  -- Someone with reports cannot leave until their reports have a new manager.
  if tg_op = 'UPDATE' and new.exit_date is not null and new.exit_date is distinct from old.exit_date
     and private.active_report_count(new.id) > 0 then
    raise exception 'Choose a new manager for this person''s reports first' using errcode = '23514', hint = 'has_reports';
  end if;

  return new;
end;
$$;

-- Module 01's membership guard, plus: deactivating someone with reports needs a replacement first.
create or replace function private.memberships_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee uuid;
begin
  if tg_op = 'DELETE' then
    raise exception 'Memberships are deactivated, never deleted' using errcode = '42501';
  end if;

  if new.company_id <> old.company_id or new.user_id <> old.user_id then
    raise exception 'A membership cannot move to another company or user' using errcode = '42501';
  end if;

  -- Keep at least one active admin. Lock the company row so two admins demoting
  -- each other at the same moment cannot both succeed.
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active') then
    perform 1 from public.companies where id = old.company_id for update;
    if not exists (
      select 1 from public.memberships
      where company_id = old.company_id and role = 'admin' and status = 'active' and id <> old.id
    ) then
      raise exception 'A company must keep at least one active admin'
        using errcode = '23514', hint = 'last_admin';
    end if;
  end if;

  if new.status = 'inactive' and old.status <> 'inactive' then
    select e.id into v_employee from public.employees e where e.membership_id = old.id;
    if v_employee is not null and private.active_report_count(v_employee) > 0 then
      raise exception 'Choose a new manager for this person''s reports first'
        using errcode = '23514', hint = 'has_reports';
    end if;
  end if;

  return new;
end;
$$;

create or replace function private.work_weeks_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and old.is_default then
    raise exception 'Make another work week the default first' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.is_default and not new.is_default and not private.is_trusted()
     and current_setting('app.switching_default_work_week', true) is distinct from 'on' then
    raise exception 'Make another work week the default instead' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

-- Every company starts with a default work week.
create or replace function private.create_default_work_week()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.work_weeks (company_id, name, weekly_offs, hours_per_day, is_default)
  values (new.id, 'Standard (Mon–Fri)', '{"0": "all", "6": "all"}', 8, true);
  return null;
end;
$$;

-------------------------------------------------------------------------------
-- Triggers
-------------------------------------------------------------------------------
create trigger set_updated_at before update on public.departments for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.work_weeks for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.employees for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.employee_private for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.announcements for each row execute function private.set_updated_at();

create trigger guard before insert or update on public.employees for each row execute function private.employees_guard();
create trigger guard before update or delete on public.work_weeks for each row execute function private.work_weeks_guard();
create trigger no_delete before delete on public.employees for each row execute function private.no_delete();
create trigger no_delete before delete on public.employee_private for each row execute function private.no_delete();
create trigger no_delete before delete on public.documents for each row execute function private.no_delete();

create trigger default_work_week after insert on public.companies
  for each row execute function private.create_default_work_week();

create trigger audit after insert or update or delete on public.departments for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.work_weeks for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.holidays for each row execute function private.audit_row();
create trigger audit after insert or update on public.employees for each row execute function private.audit_row();
create trigger audit after insert or update on public.employee_private
  for each row execute function private.audit_row('pan', 'bank_account', 'uan', 'esi_number', 'date_of_birth');
create trigger audit after insert or update on public.documents for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.announcements for each row execute function private.audit_row();

-- Existing companies get their default work week too.
insert into public.work_weeks (company_id, name, weekly_offs, hours_per_day, is_default)
select c.id, 'Standard (Mon–Fri)', '{"0": "all", "6": "all"}', 8, true
from public.companies c
where not exists (select 1 from public.work_weeks w where w.company_id = c.id and w.is_default);

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.departments enable row level security;
alter table public.work_weeks enable row level security;
alter table public.holidays enable row level security;
alter table public.employees enable row level security;
alter table public.employee_private enable row level security;
alter table public.documents enable row level security;
alter table public.announcements enable row level security;

-- Company-wide reference data: everyone in the company reads; admins write.
create policy departments_select on public.departments for select to authenticated using (public.can_read_company(company_id));
create policy departments_write on public.departments for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy work_weeks_select on public.work_weeks for select to authenticated using (public.can_read_company(company_id));
create policy work_weeks_write on public.work_weeks for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy holidays_select on public.holidays for select to authenticated using (public.can_read_company(company_id));
create policy holidays_write on public.holidays for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

-- Job records: the directory. Admins edit; employees may update their own row (photo only, by trigger).
create policy employees_select on public.employees for select to authenticated using (public.can_read_company(company_id));
create policy employees_update on public.employees for update to authenticated
  using (public.is_company_admin(company_id) or private.is_own_employee(id))
  with check (public.is_company_admin(company_id) or private.is_own_employee(id));

-- Private details and documents: the employee and admins. Nobody else, not even support.
create policy employee_private_select on public.employee_private for select to authenticated
  using (private.is_own_employee(employee_id) or public.is_company_admin(company_id));
create policy employee_private_insert on public.employee_private for insert to authenticated
  with check (public.is_company_admin(company_id));
create policy employee_private_update on public.employee_private for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy documents_select on public.documents for select to authenticated
  using (private.is_own_employee(employee_id) or public.is_company_admin(company_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (public.is_company_admin(company_id));
create policy documents_update on public.documents for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

-- Announcements: published ones for everyone in the company; drafts for admins.
create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_company_admin(company_id)
    or (public.can_read_company(company_id) and published_at is not null and published_at <= now())
  );
create policy announcements_write on public.announcements for all to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

-------------------------------------------------------------------------------
-- Privileges
-------------------------------------------------------------------------------
revoke all on public.departments, public.work_weeks, public.holidays, public.employees,
  public.employee_private, public.documents, public.announcements
  from anon, authenticated;

grant select on public.departments, public.work_weeks, public.holidays, public.employees,
  public.employee_private, public.documents, public.announcements
  to authenticated;

grant insert (company_id, name), update (name), delete on public.departments to authenticated;
grant insert (company_id, name, weekly_offs, hours_per_day), update (name, weekly_offs, hours_per_day), delete
  on public.work_weeks to authenticated;
grant insert (company_id, date, name, state), update (date, name, state), delete on public.holidays to authenticated;
-- Employees are created by import_employees(); admins edit job fields; employees their photo.
grant update (code, department_id, designation, manager_id, work_week_id, work_state, join_date, exit_date, photo_path)
  on public.employees to authenticated;
grant insert (employee_id, company_id, date_of_birth, pan, pan_last4, bank_account, bank_account_last4, ifsc, uan, esi_number),
  update (date_of_birth, pan, pan_last4, bank_account, bank_account_last4, ifsc, uan, esi_number)
  on public.employee_private to authenticated;
grant insert (company_id, employee_id, type, title, storage_path), update (title, archived_at)
  on public.documents to authenticated;
grant insert (company_id, title, body, published_at), update (title, body, published_at), delete
  on public.announcements to authenticated;

-------------------------------------------------------------------------------
-- RPC functions
-------------------------------------------------------------------------------

-- The directory: job details plus name and email, for anyone who can read the company.
-- (Profiles themselves stay private to their owner and admins; this exposes only name and email.)
create or replace function public.company_directory(p_company_id uuid)
returns table (
  employee_id uuid,
  membership_id uuid,
  code text,
  full_name text,
  email text,
  designation text,
  department_id uuid,
  department text,
  manager_id uuid,
  manager_name text,
  work_state text,
  work_week_id uuid,
  join_date date,
  exit_date date,
  photo_path text,
  membership_status public.membership_status
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_company(p_company_id) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  return query
    select e.id, e.membership_id, e.code, p.full_name, p.email, e.designation, e.department_id, d.name,
           e.manager_id, mp.full_name, e.work_state, e.work_week_id, e.join_date, e.exit_date, e.photo_path, m.status
    from public.employees e
    join public.memberships m on m.id = e.membership_id
    join public.profiles p on p.id = m.user_id
    left join public.departments d on d.id = e.department_id
    left join public.employees me on me.id = e.manager_id
    left join public.memberships mm on mm.id = me.membership_id
    left join public.profiles mp on mp.id = mm.user_id
    where e.company_id = p_company_id
    order by p.full_name, e.code;
end;
$$;

-- Make a work week the company default (exactly one default, switched atomically).
create or replace function public.set_default_work_week(p_work_week_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.work_weeks where id = p_work_week_id;
  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  perform set_config('app.switching_default_work_week', 'on', true);
  update public.work_weeks set is_default = false where company_id = v_company and is_default and id <> p_work_week_id;
  update public.work_weeks set is_default = true where id = p_work_week_id;
  perform set_config('app.switching_default_work_week', 'off', true);
end;
$$;

-- Move all direct reports of one employee to another (before deactivating or exiting a manager).
create or replace function public.reassign_reports(p_from_employee uuid, p_to_employee uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_count int;
begin
  select company_id into v_company from public.employees where id = p_from_employee;
  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if p_to_employee = p_from_employee then
    raise exception 'Choose someone else as the new manager' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.employees e join public.memberships m on m.id = e.membership_id
    where e.id = p_to_employee and e.company_id = v_company and m.status = 'active'
      and (e.exit_date is null or e.exit_date >= private.company_today(v_company))
  ) then
    raise exception 'The new manager must be an active employee of this company' using errcode = '23514';
  end if;

  update public.employees set manager_id = p_to_employee
  where manager_id = p_from_employee and id <> p_to_employee;
  get diagnostics v_count = row_count;
  -- If the new manager reported to the old one, they now report to the old one's manager.
  update public.employees e set manager_id = (select manager_id from public.employees where id = p_from_employee)
  where e.id = p_to_employee and e.manager_id = p_from_employee;
  return v_count;
end;
$$;

-- Reassign reports (if a replacement is given) and deactivate, in one transaction.
create or replace function public.deactivate_member(p_membership_id uuid, p_replacement_employee uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_employee uuid;
begin
  select company_id into v_company from public.memberships where id = p_membership_id;
  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  select id into v_employee from public.employees where membership_id = p_membership_id;
  if v_employee is not null and p_replacement_employee is not null then
    perform public.reassign_reports(v_employee, p_replacement_employee);
  end if;
  update public.memberships set status = 'inactive' where id = p_membership_id;
end;
$$;

-- Create employees from rows (CSV import, or the add form with one row). All or nothing.
-- Each row: {email, full_name?, code, department?, designation?, manager_code?, work_state?, work_week?, join_date}
-- With p_commit = false nothing is written (preview). Either way, the result lists every problem as
-- (row_no, field, message); an empty result with p_commit = true means everything was saved.
-- People without an account must already exist in auth (the server creates them); people with no
-- membership get an 'invited' membership, activated when they accept their invitation.
create or replace function public.import_employees(p_company_id uuid, p_rows jsonb, p_commit boolean)
returns table (row_no int, field text, message text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_errors jsonb := '[]'::jsonb;
  r record;
  v_user uuid;
  v_membership uuid;
  v_status public.membership_status;
  v_dept uuid;
  v_week uuid;
  v_manager uuid;
  v_join date;
  v_emp uuid;
  v_codes text[] := '{}';
  v_emails text[] := '{}';
begin
  if not public.is_company_admin(p_company_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    return query select 0, 'file'::text, 'There are no rows to import'::text;
    return;
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    return query select 0, 'file'::text, 'Import at most 2000 rows at a time'::text;
    return;
  end if;

  begin
    -- Pass 1: create employees (without managers, which may point at later rows).
    for r in
      select (x.ord)::int as n,
             lower(trim(x.v ->> 'email')) as email,
             nullif(trim(x.v ->> 'code'), '') as code,
             nullif(trim(x.v ->> 'department'), '') as department,
             nullif(trim(x.v ->> 'designation'), '') as designation,
             nullif(trim(x.v ->> 'work_state'), '') as work_state,
             nullif(trim(x.v ->> 'work_week'), '') as work_week,
             nullif(trim(x.v ->> 'join_date'), '') as join_date
      from jsonb_array_elements(p_rows) with ordinality as x(v, ord)
    loop
      begin
        if r.email is null or r.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'email', 'message', 'Enter a valid email');
          continue;
        end if;
        if r.email = any (v_emails) then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'email', 'message', 'This email appears twice in the file');
          continue;
        end if;
        v_emails := v_emails || r.email;
        if r.code is null then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'code', 'message', 'Employee code is required');
          continue;
        end if;
        if upper(r.code) = any (v_codes) then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'code', 'message', 'This code appears twice in the file');
          continue;
        end if;
        v_codes := v_codes || upper(r.code);

        v_dept := null;
        if r.department is not null then
          select d.id into v_dept from public.departments d
          where d.company_id = p_company_id and lower(d.name) = lower(r.department);
          if v_dept is null then
            v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'department',
              'message', format('No department called "%s"; add it first', r.department));
            continue;
          end if;
        end if;

        v_week := null;
        if r.work_week is not null then
          select w.id into v_week from public.work_weeks w
          where w.company_id = p_company_id and lower(w.name) = lower(r.work_week);
          if v_week is null then
            v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'work_week',
              'message', format('No work week called "%s"', r.work_week));
            continue;
          end if;
        end if;

        begin
          v_join := r.join_date::date;
        exception when others then
          v_join := null;
        end;
        if v_join is null then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'join_date', 'message', 'Use a date like 2026-04-01');
          continue;
        end if;

        select p.id into v_user from public.profiles p where p.email = r.email;
        if v_user is null then
          if p_commit then
            v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'email', 'message', 'No account for this email');
          end if;
          continue; -- preview: the server creates the account before committing
        end if;

        select m.id, m.status into v_membership, v_status from public.memberships m
        where m.company_id = p_company_id and m.user_id = v_user;
        if v_membership is null then
          insert into public.memberships (company_id, user_id, role, status)
          values (p_company_id, v_user, 'member', 'invited') returning id into v_membership;
        elsif v_status = 'inactive' then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'email',
            'message', 'This person''s account is deactivated; reactivate them first');
          continue;
        elsif exists (select 1 from public.employees e where e.membership_id = v_membership) then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'email', 'message', 'Already an employee');
          continue;
        end if;

        insert into public.employees (company_id, membership_id, code, department_id, designation, work_state, work_week_id, join_date)
        values (p_company_id, v_membership, r.code, v_dept, r.designation, upper(r.work_state), v_week, v_join);
      exception when others then
        v_errors := v_errors || jsonb_build_object('row', r.n, 'field',
          case
            when sqlerrm like '%employees_code_uniq%' then 'code'
            when sqlerrm like '%work_state%' then 'work_state'
            when sqlerrm like '%code%' then 'code'
            when sqlerrm like '%designation%' then 'designation'
            else 'row'
          end,
          'message',
          case
            when sqlerrm like '%employees_code_uniq%' then 'This employee code is already used'
            when sqlerrm like '%work_state%' then 'Use a two-letter state code, e.g. MH'
            when sqlerrm like '%employees_code_check%' then 'Use letters, digits, - or _ (max 20)'
            when sqlerrm like '%designation%' then 'Designation is too long'
            else sqlerrm
          end);
      end;
    end loop;

    -- Pass 2: managers (they may be in the file or already in the company).
    for r in
      select (x.ord)::int as n,
             nullif(trim(x.v ->> 'code'), '') as code,
             nullif(trim(x.v ->> 'manager_code'), '') as manager_code
      from jsonb_array_elements(p_rows) with ordinality as x(v, ord)
      where nullif(trim(x.v ->> 'manager_code'), '') is not null
    loop
      begin
        select e.id into v_emp from public.employees e
        where e.company_id = p_company_id and upper(e.code) = upper(r.code);
        continue when v_emp is null; -- the row itself failed; already reported
        select e.id into v_manager from public.employees e
        where e.company_id = p_company_id and upper(e.code) = upper(r.manager_code);
        if v_manager is null then
          v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'manager_code',
            'message', format('No employee with code "%s"', r.manager_code));
          continue;
        end if;
        update public.employees set manager_id = v_manager where id = v_emp;
      exception when others then
        v_errors := v_errors || jsonb_build_object('row', r.n, 'field', 'manager_code',
          'message', case when sqlerrm like '%loop%' or sqlerrm like '%employees_check%'
                          then 'This would create a reporting loop' else sqlerrm end);
      end;
    end loop;

    -- All or nothing: any problem, or a preview, undoes everything above.
    if jsonb_array_length(v_errors) > 0 or not p_commit then
      raise exception 'rollback' using errcode = 'HR000';
    end if;
  exception when sqlstate 'HR000' then
    null;
  end;

  return query
    select (e ->> 'row')::int, e ->> 'field', e ->> 'message'
    from jsonb_array_elements(v_errors) e
    order by 1, 2;
end;
$$;

-------------------------------------------------------------------------------
-- Function privileges
-------------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
grant execute on function
  private.is_trusted(), private.has_aal2(), private.is_valid_timezone(text),
  private.has_active_admin(uuid), private.can_read_profile(uuid),
  private.valid_weekly_offs(jsonb), private.is_own_employee(uuid)
  to authenticated;

revoke execute on function
  public.my_employee_id(uuid), public.manages(uuid), public.working_days(uuid, date, date),
  public.approver_for(uuid), public.company_directory(uuid), public.set_default_work_week(uuid),
  public.reassign_reports(uuid, uuid), public.deactivate_member(uuid, uuid), public.import_employees(uuid, jsonb, boolean)
  from public, anon;
grant execute on function
  public.my_employee_id(uuid), public.manages(uuid), public.working_days(uuid, date, date),
  public.approver_for(uuid), public.company_directory(uuid), public.set_default_work_week(uuid),
  public.reassign_reports(uuid, uuid), public.deactivate_member(uuid, uuid), public.import_employees(uuid, jsonb, boolean)
  to authenticated;
grant execute on all functions in schema public to service_role;
