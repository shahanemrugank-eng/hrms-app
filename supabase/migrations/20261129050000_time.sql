-- Module 05: Time management.
-- Weekly timesheets of time per task (or category), a running timer, corrections, and admin-confirmed absences.
--
-- Rules
-- - An entry is a task or a category (exactly one), 1-1440 minutes; a day's total is at most 1440. No future dates.
-- - Tasks only in projects the employee belongs to, and not in closed projects.
-- - Weeks run Monday-Sunday: draft -> submitted -> approved | returned. Only draft/returned weeks can be edited;
--   enforced by a trigger, so a direct database call as the user is refused too.
-- - Entries older than 7 days need an approved correction, which reopens that week until it is resubmitted.
-- - One running timer; on stop it is split at midnight in the company's time zone; over 12 hours needs review.
-- - Expected time: work week hours on working days (holidays and weekly offs expect none), less approved leave.
-- - A missing day sends a reminder the next morning. It never creates an absence: only an admin confirms one,
--   and never on approved leave. Payroll (module 06) reads absences.
-- - Months whose payroll is approved (payroll_month_locks) are frozen for entries and absences.

create type public.timesheet_status as enum ('draft', 'submitted', 'approved', 'returned');
create type public.correction_status as enum ('submitted', 'approved', 'rejected');

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.time_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index time_categories_name_uniq on public.time_categories (company_id, lower(name));

create table public.timesheets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  week_start date not null check (extract(isodow from week_start) = 1),
  status public.timesheet_status not null default 'draft',
  approver_id uuid, -- membership, set on submit
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by uuid, -- membership
  decision_note text check (decision_note is null or length(decision_note) <= 1000),
  -- An approved correction reopens the week (including entries older than 7 days) until it is resubmitted.
  correction_open boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, week_start),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (decided_by, company_id) references public.memberships (id, company_id)
);
create index timesheets_approver_idx on public.timesheets (approver_id, status);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  timesheet_id uuid not null,
  employee_id uuid not null,
  work_date date not null,
  task_id uuid,
  category_id uuid,
  minutes int not null check (minutes between 1 and 1440),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((task_id is null) <> (category_id is null)),
  foreign key (timesheet_id, company_id) references public.timesheets (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (task_id, company_id) references public.tasks (id, company_id),
  foreign key (category_id, company_id) references public.time_categories (id, company_id)
);
-- One cell per task/category and day.
create unique index time_entries_cell_uniq on public.time_entries (employee_id, work_date, coalesce(task_id, category_id));
create index time_entries_timesheet_idx on public.time_entries (timesheet_id);
create index time_entries_task_idx on public.time_entries (task_id) where task_id is not null;
create index time_entries_company_date_idx on public.time_entries (company_id, work_date);

create table public.timers (
  employee_id uuid primary key,
  company_id uuid not null,
  task_id uuid,
  category_id uuid,
  started_at timestamptz not null default now(),
  check ((task_id is null) <> (category_id is null)),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (task_id, company_id) references public.tasks (id, company_id),
  foreign key (category_id, company_id) references public.time_categories (id, company_id)
);

create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  week_start date not null check (extract(isodow from week_start) = 1),
  reason text not null check (length(trim(reason)) between 5 and 1000),
  status public.correction_status not null default 'submitted',
  approver_id uuid not null,
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (decision_note is null or length(decision_note) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (decided_by, company_id) references public.memberships (id, company_id)
);
create unique index correction_requests_one_open on public.correction_requests (employee_id, week_start) where status = 'submitted';

create table public.absences (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  date date not null,
  fraction numeric(2, 1) not null check (fraction in (0.5, 1.0)),
  reason text not null check (length(trim(reason)) between 3 and 500),
  confirmed_by uuid not null, -- membership (an admin)
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text check (revoke_reason is null or length(revoke_reason) <= 500),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (confirmed_by, company_id) references public.memberships (id, company_id),
  foreign key (revoked_by, company_id) references public.memberships (id, company_id)
);
create unique index absences_one_per_day on public.absences (employee_id, date) where revoked_at is null;
create index absences_company_date_idx on public.absences (company_id, date);

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
-- Split [p_start, p_end) into minutes per calendar day in the given time zone.
create or replace function private.split_by_day(p_start timestamptz, p_end timestamptz, p_tz text)
returns table (work_date date, minutes int)
language sql
immutable
set search_path = ''
as $$
  with bounds as (
    select (p_start at time zone p_tz) as s, (p_end at time zone p_tz) as e
  ),
  days as (
    select generate_series(s::date, e::date, interval '1 day')::date as day, s, e from bounds where e > s
  )
  select day,
         round(extract(epoch from (least(e, (day + 1)::timestamp) - greatest(s, day::timestamp))) / 60)::int
  from days
  where least(e, (day + 1)::timestamp) > greatest(s, day::timestamp)
    and round(extract(epoch from (least(e, (day + 1)::timestamp) - greatest(s, day::timestamp))) / 60) > 0
  order by day;
$$;

create or replace function private.company_tz(p_company uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select timezone from public.companies where id = p_company;
$$;

-- Expected minutes per day: work week hours on working days, less approved leave.
create or replace function public.expected_minutes(p_employee uuid, p_from date, p_to date)
returns table (day date, minutes int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_hours numeric;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() and not (private.is_own_employee(p_employee) or public.manages(p_employee)
      or public.is_company_admin(v_emp.company_id) or public.has_support_access(v_emp.company_id)) then
    raise exception 'You cannot see this person''s time' using errcode = '42501';
  end if;
  if p_to - p_from > 92 then
    raise exception 'Choose at most three months' using errcode = 'P0001';
  end if;
  select w.hours_per_day into v_hours from public.work_weeks w where w.id = v_emp.work_week_id;
  if v_hours is null then
    select w.hours_per_day into v_hours from public.work_weeks w where w.company_id = v_emp.company_id and w.is_default;
  end if;
  v_hours := coalesce(v_hours, 8);

  return query
    select g::date,
           case when wd.d is null then 0
                else round(v_hours * 60 * (1 - coalesce(lv.fraction, 0)))::int end
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
    left join (select w as d from public.working_days(p_employee, p_from, p_to) w) wd on wd.d = g::date
    left join lateral (
      select least(coalesce(sum(x.fraction), 0), 1) as fraction -- least() ignores nulls: coalesce first
      from public.leave_request_days x join public.leave_requests r on r.id = x.request_id
      where x.employee_id = p_employee and x.date = g::date and x.live and r.status = 'approved'
    ) lv on true
    order by 1;
end;
$$;

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------
create or replace function private.time_entries_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.time_entries := coalesce(new, old);
  v_sheet public.timesheets;
  v_today date := private.company_today(v_row.company_id);
  v_total int;
  v_project public.projects;
begin
  -- Only the employee themselves (or trusted server code) writes their time.
  if not private.is_trusted() and not private.is_own_employee(v_row.employee_id) then
    raise exception 'You can only log your own time' using errcode = '42501';
  end if;
  select * into v_sheet from public.timesheets where id = v_row.timesheet_id;
  if tg_op = 'UPDATE' and (new.timesheet_id <> old.timesheet_id or new.employee_id <> old.employee_id
      or new.work_date <> old.work_date or new.company_id <> old.company_id) then
    raise exception 'Move time by deleting and re-adding it' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and new.work_date > private.company_today(new.company_id) then
    raise exception 'Time cannot be logged for a future date' using errcode = '23514';
  end if;
  if v_sheet.employee_id <> v_row.employee_id then
    raise exception 'The entry and timesheet belong to different people' using errcode = '23514';
  end if;
  if v_row.work_date not between v_sheet.week_start and v_sheet.week_start + 6 then
    raise exception 'The date is outside this timesheet''s week' using errcode = '23514';
  end if;

  if not private.is_trusted() then
    if v_sheet.status = 'approved' then
      raise exception 'This week is approved and locked' using errcode = '23514', hint = 'week_locked';
    elsif v_sheet.status = 'submitted' then
      raise exception 'This week is submitted. Withdraw it to make changes.' using errcode = '23514', hint = 'week_submitted';
    end if;
    if v_row.work_date < v_today - 7 and not v_sheet.correction_open then
      raise exception 'Entries older than 7 days need an approved correction request' using errcode = '23514',
        hint = 'needs_correction';
    end if;
  end if;
  perform private.raise_if_locked(v_row.company_id, v_row.work_date, v_row.work_date);

  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.task_id is not null then
    select p.* into v_project from public.tasks t join public.projects p on p.id = t.project_id where t.id = new.task_id;
    if not exists (select 1 from public.project_members pm where pm.project_id = v_project.id and pm.employee_id = new.employee_id) then
      raise exception 'You can only log time on tasks in your projects' using errcode = '23514';
    end if;
    if v_project.status = 'closed' and (tg_op = 'INSERT' or new.task_id is distinct from old.task_id or new.minutes > old.minutes) then
      raise exception 'This project is closed' using errcode = '23514';
    end if;
  elsif tg_op = 'INSERT' and not exists (select 1 from public.time_categories c where c.id = new.category_id and c.active) then
    raise exception 'This category is not available' using errcode = '23514';
  end if;

  -- At most 24 hours a day, checked under a per-person lock so concurrent saves cannot exceed it.
  perform pg_advisory_xact_lock(hashtextextended('time:' || new.employee_id::text, 0));
  select coalesce(sum(minutes), 0) into v_total
  from public.time_entries
  where employee_id = new.employee_id and work_date = new.work_date and id <> new.id;
  if v_total + new.minutes > 1440 then
    raise exception 'A day cannot have more than 24 hours' using errcode = '23514', hint = 'day_limit';
  end if;
  return new;
end;
$$;

-- Timesheet status only changes through the functions below (users have no update grant); this keeps
-- approver and timestamps honest even for trusted code.
create or replace function private.timesheets_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.employee_id <> old.employee_id or new.week_start <> old.week_start or new.company_id <> old.company_id) then
    raise exception 'A timesheet cannot move' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.timers_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
begin
  if new.task_id is not null then
    select p.* into v_project from public.tasks t join public.projects p on p.id = t.project_id where t.id = new.task_id;
    if not exists (select 1 from public.project_members pm where pm.project_id = v_project.id and pm.employee_id = new.employee_id) then
      raise exception 'You can only time tasks in your projects' using errcode = '23514';
    end if;
    if v_project.status = 'closed' then
      raise exception 'This project is closed' using errcode = '23514';
    end if;
  elsif not exists (select 1 from public.time_categories c where c.id = new.category_id and c.active) then
    raise exception 'This category is not available' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function private.absences_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.absences := coalesce(new, old);
begin
  perform private.raise_if_locked(v_row.company_id, v_row.date, v_row.date);
  if tg_op = 'DELETE' then
    raise exception 'Absences are revoked, never deleted' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'revoked_at' - 'revoked_by' - 'revoke_reason')
                          is distinct from (to_jsonb(old) - 'revoked_at' - 'revoked_by' - 'revoke_reason') then
    raise exception 'An absence cannot be changed; revoke it and confirm a new one' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Default categories for every company.
create or replace function private.create_default_time_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.time_categories (company_id, name)
  values (new.id, 'Meeting'), (new.id, 'Training'), (new.id, 'Admin')
  on conflict do nothing;
  return null;
end;
$$;

create trigger set_updated_at before update on public.time_categories for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.timesheets for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.time_entries for each row execute function private.set_updated_at();
create trigger guard before insert or update or delete on public.time_entries for each row execute function private.time_entries_guard();
create trigger guard before update on public.timesheets for each row execute function private.timesheets_guard();
create trigger guard before insert or update on public.timers for each row execute function private.timers_guard();
create trigger guard before insert or update or delete on public.absences for each row execute function private.absences_guard();
create trigger no_delete before delete on public.timesheets for each row execute function private.no_delete();
create trigger no_delete before delete on public.correction_requests for each row execute function private.no_delete();
create trigger default_time_categories after insert on public.companies
  for each row execute function private.create_default_time_categories();

create trigger audit after insert or update on public.time_categories for each row execute function private.audit_row();
create trigger audit after insert or update on public.timesheets for each row execute function private.audit_row();
create trigger audit after insert or update on public.correction_requests for each row execute function private.audit_row();
create trigger audit after insert or update on public.absences for each row execute function private.audit_row();

insert into public.time_categories (company_id, name)
select c.id, n from public.companies c cross join (values ('Meeting'), ('Training'), ('Admin')) v(n)
on conflict do nothing;

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.time_categories enable row level security;
alter table public.timesheets enable row level security;
alter table public.time_entries enable row level security;
alter table public.timers enable row level security;
alter table public.correction_requests enable row level security;
alter table public.absences enable row level security;

-- Who can see someone's time: themselves, their manager, admins, read-only support; plus the approver of a sheet.
create or replace function private.can_see_time_of(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_own_employee(p_employee)
      or public.manages(p_employee)
      or exists (select 1 from public.employees e where e.id = p_employee
                 and (public.is_company_admin(e.company_id) or public.has_support_access(e.company_id)));
$$;

create policy time_categories_select on public.time_categories for select to authenticated using (public.can_read_company(company_id));
create policy time_categories_insert on public.time_categories for insert to authenticated with check (public.is_company_admin(company_id));
create policy time_categories_update on public.time_categories for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy timesheets_select on public.timesheets for select to authenticated
  using (private.can_see_time_of(employee_id) or approver_id = private.my_membership(company_id));

create policy time_entries_select on public.time_entries for select to authenticated
  using (private.can_see_time_of(employee_id)
         or exists (select 1 from public.timesheets s where s.id = timesheet_id and s.approver_id = private.my_membership(s.company_id)));
-- Only the employee writes their own entries; the guard trigger decides whether the week is editable.
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (private.is_own_employee(employee_id));
create policy time_entries_update on public.time_entries for update to authenticated
  using (private.is_own_employee(employee_id)) with check (private.is_own_employee(employee_id));
create policy time_entries_delete on public.time_entries for delete to authenticated
  using (private.is_own_employee(employee_id));

create policy timers_select on public.timers for select to authenticated using (private.is_own_employee(employee_id));

create policy correction_requests_select on public.correction_requests for select to authenticated
  using (private.can_see_time_of(employee_id) or approver_id = private.my_membership(company_id));

create policy absences_select on public.absences for select to authenticated
  using (private.can_see_time_of(employee_id));

revoke all on public.time_categories, public.timesheets, public.time_entries, public.timers,
  public.correction_requests, public.absences from anon, authenticated;
grant select on public.time_categories, public.timesheets, public.time_entries, public.timers,
  public.correction_requests, public.absences to authenticated;
grant insert (company_id, name), update (name, active) on public.time_categories to authenticated;
grant insert (company_id, timesheet_id, employee_id, work_date, task_id, category_id, minutes, note),
      update (minutes, note, task_id, category_id), delete
  on public.time_entries to authenticated;

-------------------------------------------------------------------------------
-- Timesheet flow
-------------------------------------------------------------------------------
-- The caller's timesheet for a week (created as a draft if needed).
create or replace function public.my_timesheet(p_company uuid, p_week_start date)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company);
  v_id uuid;
begin
  if v_emp is null then
    raise exception 'You do not have an employee record in this company' using errcode = 'P0001';
  end if;
  if extract(isodow from p_week_start) <> 1 then
    raise exception 'A week starts on Monday' using errcode = 'P0001';
  end if;
  if p_week_start > private.company_today(p_company) then
    raise exception 'That week has not started yet' using errcode = 'P0001';
  end if;
  insert into public.timesheets (company_id, employee_id, week_start)
  values (p_company, v_emp, p_week_start)
  on conflict (employee_id, week_start) do nothing;
  select id into v_id from public.timesheets where employee_id = v_emp and week_start = p_week_start;
  return v_id;
end;
$$;

create or replace function public.submit_timesheet(p_timesheet uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sheet public.timesheets;
  v_approver uuid;
begin
  select * into v_sheet from public.timesheets where id = p_timesheet for update;
  if not found or not private.is_own_employee(v_sheet.employee_id) then
    raise exception 'You cannot submit this timesheet' using errcode = '42501';
  end if;
  if v_sheet.status not in ('draft', 'returned') then
    raise exception 'This week is already submitted' using errcode = 'P0001';
  end if;
  v_approver := public.approver_for(v_sheet.employee_id);
  if v_approver is null then
    raise exception 'Nobody can approve this timesheet yet. Ask an admin to set a fallback approver.'
      using errcode = 'P0001', hint = 'no_approver';
  end if;
  update public.timesheets
    set status = 'submitted', approver_id = v_approver, submitted_at = now(), decided_at = null, decided_by = null,
        correction_open = false
    where id = p_timesheet;
end;
$$;

create or replace function public.withdraw_timesheet(p_timesheet uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sheet public.timesheets;
begin
  select * into v_sheet from public.timesheets where id = p_timesheet for update;
  if not found or not private.is_own_employee(v_sheet.employee_id) then
    raise exception 'You cannot withdraw this timesheet' using errcode = '42501';
  end if;
  if v_sheet.status <> 'submitted' then
    raise exception 'Only a submitted week can be withdrawn' using errcode = 'P0001';
  end if;
  update public.timesheets set status = 'draft', submitted_at = null where id = p_timesheet;
end;
$$;

create or replace function public.decide_timesheet(p_timesheet uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sheet public.timesheets;
  v_me uuid;
  v_requester uuid;
begin
  select * into v_sheet from public.timesheets where id = p_timesheet for update;
  if not found then
    raise exception 'Timesheet not found' using errcode = 'P0002';
  end if;
  v_me := private.my_membership(v_sheet.company_id);
  select membership_id into v_requester from public.employees where id = v_sheet.employee_id;
  if v_me is null or not (v_sheet.approver_id = v_me or public.is_company_admin(v_sheet.company_id)) then
    raise exception 'You cannot decide this timesheet' using errcode = '42501';
  end if;
  if v_me = v_requester then
    raise exception 'You cannot approve your own timesheet' using errcode = '42501';
  end if;
  if v_sheet.status <> 'submitted' then
    raise exception 'This timesheet has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Say why you are returning it' using errcode = 'P0001';
  end if;
  update public.timesheets
    set status = case when p_approve then 'approved' else 'returned' end::public.timesheet_status,
        decided_at = now(), decided_by = v_me, decision_note = nullif(trim(p_note), '')
    where id = p_timesheet;
end;
$$;

-- Ask to change an approved week, or a week older than 7 days.
create or replace function public.request_time_correction(p_company uuid, p_week_start date, p_reason text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company);
  v_approver uuid;
  v_id uuid;
begin
  if v_emp is null then
    raise exception 'You do not have an employee record in this company' using errcode = 'P0001';
  end if;
  if extract(isodow from p_week_start) <> 1 or p_week_start > private.company_today(p_company) then
    raise exception 'Choose a past week' using errcode = 'P0001';
  end if;
  perform private.raise_if_locked(p_company, p_week_start, p_week_start + 6);
  v_approver := public.approver_for(v_emp);
  if v_approver is null then
    raise exception 'Nobody can approve this request yet. Ask an admin to set a fallback approver.' using errcode = 'P0001';
  end if;
  begin
    insert into public.correction_requests (company_id, employee_id, week_start, reason, approver_id)
    values (p_company, v_emp, p_week_start, trim(p_reason), v_approver)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already have an open correction request for this week' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

create or replace function public.decide_time_correction(p_request uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req public.correction_requests;
  v_me uuid;
  v_requester uuid;
begin
  select * into v_req from public.correction_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_me := private.my_membership(v_req.company_id);
  select membership_id into v_requester from public.employees where id = v_req.employee_id;
  if v_me is null or not (v_req.approver_id = v_me or public.is_company_admin(v_req.company_id)) then
    raise exception 'You cannot decide this request' using errcode = '42501';
  end if;
  if v_me = v_requester then
    raise exception 'You cannot decide your own request' using errcode = '42501';
  end if;
  if v_req.status <> 'submitted' then
    raise exception 'This request has already been decided' using errcode = 'P0001';
  end if;
  update public.correction_requests
    set status = case when p_approve then 'approved' else 'rejected' end::public.correction_status,
        decided_at = now(), decided_by = v_me, decision_note = nullif(trim(p_note), '')
    where id = p_request;
  if p_approve then
    perform private.raise_if_locked(v_req.company_id, v_req.week_start, v_req.week_start + 6);
    insert into public.timesheets (company_id, employee_id, week_start, status, correction_open)
    values (v_req.company_id, v_req.employee_id, v_req.week_start, 'draft', true)
    on conflict (employee_id, week_start) do update
      set status = 'draft', correction_open = true, submitted_at = null;
  end if;
end;
$$;

-- Save grid changes in one transaction: all cells or none. Runs as the caller (SECURITY INVOKER), so
-- row-level security and the entry guard apply exactly as for direct writes.
-- p_cells: [{"task_id"|"category_id": uuid, "work_date": "2026-11-23", "minutes": 90 (0 = clear), "note": "..."}]
create or replace function public.save_time_cells(p_timesheet uuid, p_cells jsonb)
returns int
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_sheet public.timesheets;
  v_count int := 0;
  c record;
begin
  select * into v_sheet from public.timesheets where id = p_timesheet;
  if not found then
    raise exception 'Timesheet not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_cells) <> 'array' or jsonb_array_length(p_cells) > 500 then
    raise exception 'Send at most 500 cells' using errcode = 'P0001';
  end if;
  for c in
    select * from jsonb_to_recordset(p_cells) as x(task_id uuid, category_id uuid, work_date date, minutes int, note text)
  loop
    if (c.task_id is null) = (c.category_id is null) then
      raise exception 'Each cell needs a task or a category' using errcode = 'P0001';
    end if;
    if coalesce(c.minutes, 0) = 0 then
      delete from public.time_entries
      where timesheet_id = p_timesheet and work_date = c.work_date
        and coalesce(task_id, category_id) = coalesce(c.task_id, c.category_id);
    else
      insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, category_id, minutes, note)
      values (v_sheet.company_id, p_timesheet, v_sheet.employee_id, c.work_date, c.task_id, c.category_id, c.minutes,
              nullif(trim(c.note), ''))
      on conflict (employee_id, work_date, coalesce(task_id, category_id))
      do update set minutes = excluded.minutes, note = excluded.note
      where public.time_entries.minutes is distinct from excluded.minutes
         or public.time_entries.note is distinct from excluded.note;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-------------------------------------------------------------------------------
-- Timer
-------------------------------------------------------------------------------
create or replace function public.start_timer(p_company uuid, p_task uuid default null, p_category uuid default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company);
begin
  if v_emp is null then
    raise exception 'You do not have an employee record in this company' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.timers where employee_id = v_emp) then
    raise exception 'A timer is already running. Stop it first.' using errcode = 'P0001', hint = 'timer_running';
  end if;
  insert into public.timers (employee_id, company_id, task_id, category_id) values (v_emp, p_company, p_task, p_category);
end;
$$;

-- What stopping now would log: minutes per day, split at midnight in the company's time zone.
create or replace function public.timer_preview(p_company uuid)
returns table (work_date date, minutes int)
language sql
stable
security definer
set search_path = ''
as $$
  select s.work_date, s.minutes
  from public.timers t, private.split_by_day(t.started_at, now(), private.company_tz(t.company_id)) s
  where t.employee_id = public.my_employee_id(p_company);
$$;

-- Stop and log. Over 12 hours, the caller must pass the reviewed minutes per day (each at most what ran).
-- p_segments: [{"work_date": "2026-11-26", "minutes": 90}, ...]
create or replace function public.stop_timer(p_company uuid, p_segments jsonb default null)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_timer public.timers;
  v_total int;
  v_logged int := 0;
  v_sheet uuid;
  r record;
begin
  select * into v_timer from public.timers where employee_id = public.my_employee_id(p_company) for update;
  if not found then
    raise exception 'No timer is running' using errcode = 'P0001';
  end if;

  if to_regclass('pg_temp.timer_split') is null then
    create temp table timer_split (work_date date, minutes int) on commit drop;
  end if;
  delete from pg_temp.timer_split where true; -- the API refuses DELETE without WHERE
  insert into pg_temp.timer_split
    select * from private.split_by_day(v_timer.started_at, now(), private.company_tz(v_timer.company_id));
  select coalesce(sum(minutes), 0) into v_total from pg_temp.timer_split;

  if p_segments is null then
    if v_total > 720 then
      raise exception 'This timer ran for more than 12 hours. Review the time before saving.' using errcode = 'P0001',
        hint = 'timer_review';
    end if;
  else
    -- Reviewed: may only reduce what actually ran on each day.
    if exists (
      select 1 from jsonb_to_recordset(p_segments) as x(work_date date, minutes int)
      left join pg_temp.timer_split s on s.work_date = x.work_date
      where s.work_date is null or x.minutes < 0 or x.minutes > s.minutes
    ) then
      raise exception 'Reviewed time cannot be more than the timer ran on each day' using errcode = 'P0001';
    end if;
    delete from pg_temp.timer_split where true;
    insert into pg_temp.timer_split
      select x.work_date, x.minutes from jsonb_to_recordset(p_segments) as x(work_date date, minutes int) where x.minutes > 0;
  end if;

  for r in select * from pg_temp.timer_split order by work_date loop
    v_sheet := public.my_timesheet(p_company, (r.work_date - (extract(isodow from r.work_date)::int - 1)));
    -- Add to the existing cell for that task/category and day, or create it. The guard applies all rules.
    update public.time_entries
      set minutes = minutes + r.minutes
      where employee_id = v_timer.employee_id and work_date = r.work_date
        and coalesce(task_id, category_id) = coalesce(v_timer.task_id, v_timer.category_id);
    if not found then
      insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, category_id, minutes)
      values (v_timer.company_id, v_sheet, v_timer.employee_id, r.work_date, v_timer.task_id, v_timer.category_id, r.minutes);
    end if;
    v_logged := v_logged + r.minutes;
  end loop;

  delete from public.timers where employee_id = v_timer.employee_id;
  return v_logged;
end;
$$;

create or replace function public.discard_timer(p_company uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.timers where employee_id = public.my_employee_id(p_company);
$$;

-------------------------------------------------------------------------------
-- Missing days, reminders and absences
-------------------------------------------------------------------------------
-- Working days with less logged than expected, for the caller's reports (admins: everyone).
create or replace function public.missing_days(p_company uuid, p_from date, p_to date)
returns table (employee_id uuid, full_name text, day date, expected int, logged int, absence boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_company_admin(p_company) or public.has_support_access(p_company);
  v_me uuid := public.my_employee_id(p_company);
  e record;
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  if p_to - p_from > 62 then
    raise exception 'Choose at most two months' using errcode = 'P0001';
  end if;
  for e in
    select x.id, p.full_name from public.employees x
    join public.memberships m on m.id = x.membership_id and m.status = 'active'
    join public.profiles p on p.id = m.user_id
    where x.company_id = p_company and (v_admin or x.manager_id = v_me)
  loop
    return query
      select e.id, e.full_name, x.day, x.minutes,
             coalesce((select sum(t.minutes) from public.time_entries t where t.employee_id = e.id and t.work_date = x.day), 0)::int,
             exists (select 1 from public.absences a where a.employee_id = e.id and a.date = x.day and a.revoked_at is null)
      from public.expected_minutes(e.id, p_from, least(p_to, private.company_today(p_company) - 1)) x
      where x.minutes > 0
        and not exists (select 1 from public.time_entries t where t.employee_id = e.id and t.work_date = x.day);
  end loop;
end;
$$;

-- Morning job: remind everyone who logged nothing on yesterday's working day. Never creates an absence.
-- p_as_of: "today" (default: each company's today); the day checked is the day before.
create or replace function private.run_time_reminders(p_as_of date default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  v_day date;
  c record;
  e record;
begin
  for c in select id from public.companies where status = 'active' loop
    v_day := coalesce(p_as_of, private.company_today(c.id)) - 1;
    for e in
      select x.id, m.user_id from public.employees x
      join public.memberships m on m.id = x.membership_id and m.status = 'active'
      where x.company_id = c.id
    loop
      continue when (select coalesce(sum(minutes), 0) from public.expected_minutes(e.id, v_day, v_day)) = 0;
      continue when exists (select 1 from public.time_entries t where t.employee_id = e.id and t.work_date = v_day);
      continue when exists (
        select 1 from public.notifications n
        where n.user_id = e.user_id and n.type = 'time.missing_day' and n.link = '/time?date=' || v_day::text
      );
      perform private.notify(c.id, e.user_id, 'time.missing_day',
        'You have not logged time for ' || to_char(v_day, 'FMDay DD Mon'), '/time?date=' || v_day::text);
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

create or replace function public.confirm_absence(p_employee uuid, p_date date, p_fraction numeric, p_reason text)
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
  if v_company is null or not public.is_company_admin(v_company) then
    raise exception 'Only an admin can confirm an absence' using errcode = '42501';
  end if;
  if p_date > private.company_today(v_company) then
    raise exception 'An absence cannot be in the future' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.leave_request_days d join public.leave_requests r on r.id = d.request_id
    where d.employee_id = p_employee and d.date = p_date and d.live and r.status = 'approved'
  ) then
    raise exception 'This day is approved leave' using errcode = '23514';
  end if;
  begin
    insert into public.absences (company_id, employee_id, date, fraction, reason, confirmed_by)
    values (v_company, p_employee, p_date, p_fraction, trim(p_reason), private.my_membership(v_company))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'An absence is already confirmed for this day' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

create or replace function public.revoke_absence(p_absence uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_abs public.absences;
begin
  select * into v_abs from public.absences where id = p_absence for update;
  if not found or not public.is_company_admin(v_abs.company_id) then
    raise exception 'Only an admin can revoke an absence' using errcode = '42501';
  end if;
  if v_abs.revoked_at is not null then
    raise exception 'Already revoked' using errcode = 'P0001';
  end if;
  update public.absences
    set revoked_at = now(), revoked_by = private.my_membership(v_abs.company_id), revoke_reason = nullif(trim(p_reason), '')
    where id = p_absence;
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
  private.valid_weekly_offs(jsonb), private.is_own_employee(uuid),
  private.can_see_leave_of(uuid), private.my_membership(uuid), private.task_project(uuid),
  private.can_see_time_of(uuid)
  to authenticated;

revoke execute on function
  public.expected_minutes(uuid, date, date), public.my_timesheet(uuid, date), public.submit_timesheet(uuid),
  public.withdraw_timesheet(uuid), public.decide_timesheet(uuid, boolean, text),
  public.request_time_correction(uuid, date, text), public.decide_time_correction(uuid, boolean, text),
  public.start_timer(uuid, uuid, uuid), public.timer_preview(uuid), public.stop_timer(uuid, jsonb), public.discard_timer(uuid),
  public.missing_days(uuid, date, date), public.confirm_absence(uuid, date, numeric, text), public.revoke_absence(uuid, text),
  public.save_time_cells(uuid, jsonb)
  from public, anon;
grant execute on function
  public.expected_minutes(uuid, date, date), public.my_timesheet(uuid, date), public.submit_timesheet(uuid),
  public.withdraw_timesheet(uuid), public.decide_timesheet(uuid, boolean, text),
  public.request_time_correction(uuid, date, text), public.decide_time_correction(uuid, boolean, text),
  public.start_timer(uuid, uuid, uuid), public.timer_preview(uuid), public.stop_timer(uuid, jsonb), public.discard_timer(uuid),
  public.missing_days(uuid, date, date), public.confirm_absence(uuid, date, numeric, text), public.revoke_absence(uuid, text),
  public.save_time_cells(uuid, jsonb)
  to authenticated;
grant execute on all functions in schema public to service_role;

-- 03:30 UTC = 09:00 India time: the morning reminder for yesterday.
select cron.unschedule(jobid) from cron.job where jobname = 'hrms-time-reminders';
select cron.schedule('hrms-time-reminders', '30 3 * * *', 'select private.run_time_reminders()');
