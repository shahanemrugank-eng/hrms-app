-- Module 03: Leave.
-- Leave types, requests (with one row per day), and a ledger whose sum is the balance.
--
-- Rules (agreed examples: supabase/tests/database/03_balance_examples.test.sql)
-- - Balance = sum of ledger rows; never stored. Available = balance - days in submitted requests.
-- - Days come from working_days(), unless the type counts non-working days ("sandwich").
-- - Leave year: companies.settings.leave_year_start_month (default 1 = January). A request spanning two
--   leave years is split; each year's part needs that year's balance.
-- - Pro-rating: yearly quota x days left in the leave year from joining / days in the year; monthly types
--   accrue from the month of joining. Rounding: nearest 0.5, exact quarters up.
-- - The debit is written at approval, in the same transaction as the status change. Cancelling approved
--   leave writes a reversal. Unpaid types never need a balance and write no ledger rows.
-- - Year end: carry forward up to carry_forward_max, the rest lapses; a negative balance carries forward.
-- - Accrual and year-end jobs are idempotent (unique ledger keys); they run nightly via pg_cron.
-- - No overlapping submitted/approved days for one employee: a partial unique index on request days.
-- - A month whose payroll is approved (payroll_month_locks, written by module 05) is frozen.

-------------------------------------------------------------------------------
-- Types and settings
-------------------------------------------------------------------------------
create type public.leave_accrual as enum ('yearly', 'monthly');
create type public.leave_status as enum ('submitted', 'approved', 'rejected', 'cancelled');
create type public.leave_ledger_kind as enum ('opening', 'accrual', 'debit', 'reversal', 'carry_forward', 'lapse', 'adjustment');

alter table public.companies add constraint companies_leave_year_start_month_check check (
  settings ->> 'leave_year_start_month' is null
  or (settings ->> 'leave_year_start_month') in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12')
);

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.leave_types (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  code text not null check (code ~ '^[A-Z][A-Z0-9_]{0,9}$'),
  paid boolean not null default true,
  annual_quota numeric(5, 1) not null default 0 check (annual_quota >= 0 and annual_quota <= 365 and annual_quota * 2 = round(annual_quota * 2)),
  accrual public.leave_accrual not null default 'yearly',
  carry_forward_max numeric(5, 1) not null default 0 check (carry_forward_max >= 0 and carry_forward_max * 2 = round(carry_forward_max * 2)),
  allow_half_day boolean not null default true,
  allow_negative boolean not null default false,
  count_non_working_days boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index leave_types_code_uniq on public.leave_types (company_id, code);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  leave_type_id uuid not null,
  from_date date not null,
  to_date date not null,
  from_half text not null default 'full' check (from_half in ('full', 'second')),
  to_half text not null default 'full' check (to_half in ('full', 'first')),
  days numeric(5, 1) not null check (days > 0),
  reason text check (reason is null or length(reason) <= 1000),
  status public.leave_status not null default 'submitted',
  approver_id uuid not null, -- membership
  decided_at timestamptz,
  decided_by uuid, -- membership
  decision_note text check (decision_note is null or length(decision_note) <= 1000),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (leave_type_id, company_id) references public.leave_types (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (decided_by, company_id) references public.memberships (id, company_id)
);
create index leave_requests_employee_idx on public.leave_requests (employee_id, from_date);
create index leave_requests_approver_idx on public.leave_requests (approver_id, status);

create table public.leave_request_days (
  request_id uuid not null,
  company_id uuid not null,
  employee_id uuid not null,
  date date not null,
  fraction numeric(2, 1) not null check (fraction in (0.5, 1.0)),
  leave_year int not null,
  -- true while the request is submitted or approved
  live boolean not null default true,
  primary key (request_id, date),
  foreign key (request_id, company_id) references public.leave_requests (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
-- No overlapping submitted or approved days for one employee.
create unique index leave_request_days_no_overlap on public.leave_request_days (employee_id, date) where live;

create table public.leave_ledger (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  employee_id uuid not null,
  leave_type_id uuid not null,
  leave_year int not null,
  delta numeric(5, 1) not null check (delta <> 0 and delta * 2 = round(delta * 2)),
  kind public.leave_ledger_kind not null,
  -- The accrual month, or the start of the leave year (opening/accrual/carry/lapse); makes jobs idempotent.
  period date,
  request_id uuid,
  note text check (note is null or length(note) <= 500),
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (leave_type_id, company_id) references public.leave_types (id, company_id),
  foreign key (request_id, company_id) references public.leave_requests (id, company_id),
  check ((kind in ('debit', 'reversal')) = (request_id is not null)),
  check (kind not in ('opening', 'accrual', 'carry_forward', 'lapse') or period is not null),
  check (kind <> 'adjustment' or note is not null)
);
create index leave_ledger_balance_idx on public.leave_ledger (employee_id, leave_type_id, leave_year);
create unique index leave_ledger_credit_once on public.leave_ledger (employee_id, leave_type_id, leave_year, period)
  where kind in ('opening', 'accrual');
create unique index leave_ledger_year_end_once on public.leave_ledger (employee_id, leave_type_id, leave_year, kind, period)
  where kind in ('carry_forward', 'lapse');
create unique index leave_ledger_debit_once on public.leave_ledger (request_id, leave_year) where kind = 'debit';
create unique index leave_ledger_reversal_once on public.leave_ledger (request_id, leave_year) where kind = 'reversal';

-- Written by payroll (module 05) when a month's payroll is approved. Leave in that month is frozen.
create table public.payroll_month_locks (
  company_id uuid not null references public.companies (id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  locked_at timestamptz not null default now(),
  locked_by uuid references public.profiles (id),
  primary key (company_id, month)
);

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
create or replace function private.round_half(x numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select floor(x * 2 + 0.5) / 2;
$$;

create or replace function private.leave_year_start_month(p_company uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce((c.settings ->> 'leave_year_start_month')::int, 1) from public.companies c where c.id = p_company;
$$;

-- The leave year a date belongs to, named by the calendar year it starts in.
create or replace function private.leave_year_of(p_company uuid, p_date date)
returns int
language sql
stable
set search_path = ''
as $$
  select case when extract(month from p_date)::int >= m then extract(year from p_date)::int
              else extract(year from p_date)::int - 1 end
  from (select private.leave_year_start_month(p_company) as m) s;
$$;

create or replace function private.leave_year_start(p_company uuid, p_year int)
returns date
language sql
stable
set search_path = ''
as $$
  select make_date(p_year, private.leave_year_start_month(p_company), 1);
$$;

create or replace function private.ledger_balance(p_employee uuid, p_type uuid, p_year int)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(delta), 0) from public.leave_ledger
  where employee_id = p_employee and leave_type_id = p_type and leave_year = p_year;
$$;

create or replace function private.pending_days(p_employee uuid, p_type uuid, p_year int)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(d.fraction), 0)
  from public.leave_request_days d
  join public.leave_requests r on r.id = d.request_id
  where r.employee_id = p_employee and r.leave_type_id = p_type and r.status = 'submitted' and d.leave_year = p_year;
$$;

-- The caller's active membership in a company (null for admins without two-step sign-in).
create or replace function private.my_membership(p_company uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.memberships m
  where m.company_id = p_company and m.user_id = (select auth.uid()) and public.is_member(p_company);
$$;

-- The first month in a date range whose payroll is approved, if any.
create or replace function private.locked_month(p_company uuid, p_from date, p_to date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select min(l.month) from public.payroll_month_locks l
  where l.company_id = p_company and l.month between date_trunc('month', p_from)::date and p_to;
$$;

create or replace function private.raise_if_locked(p_company uuid, p_from date, p_to date)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_month date := private.locked_month(p_company, p_from, p_to);
begin
  if v_month is not null then
    raise exception 'Payroll for % is approved, so leave in that month cannot change. Ask an admin for a payroll adjustment.',
      to_char(v_month, 'FMMonth YYYY') using errcode = 'P0001', hint = 'payroll_locked';
  end if;
end;
$$;

-- Can the caller see this employee's leave? Themselves, their manager, admins.
create or replace function private.can_see_leave_of(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_own_employee(p_employee)
      or public.manages(p_employee)
      or exists (select 1 from public.employees e where e.id = p_employee and public.is_company_admin(e.company_id));
$$;

-------------------------------------------------------------------------------
-- Days a request would take
-------------------------------------------------------------------------------
-- One row per counted day: the date, 1 or 0.5, and its leave year. Used for previews and by apply_leave.
-- p_from_half: 'full' or 'second' (start after lunch); p_to_half: 'full' or 'first' (end at lunch).
create or replace function public.leave_days(
  p_employee uuid,
  p_type uuid,
  p_from date,
  p_to date,
  p_from_half text default 'full',
  p_to_half text default 'full'
)
returns table (day date, fraction numeric, leave_year int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_type public.leave_types;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() and not public.can_read_company(v_emp.company_id) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  select * into v_type from public.leave_types where id = p_type and company_id = v_emp.company_id;
  if not found then
    raise exception 'Unknown leave type' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'The end date is before the start date' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'Apply for at most one year at a time' using errcode = 'P0001';
  end if;
  if coalesce(p_from_half, '') not in ('full', 'second') or coalesce(p_to_half, '') not in ('full', 'first') then
    raise exception 'Invalid half-day choice' using errcode = 'P0001';
  end if;
  if (p_from_half <> 'full' or p_to_half <> 'full') and not v_type.allow_half_day then
    raise exception 'Half days are not allowed for this leave type' using errcode = 'P0001';
  end if;
  if p_from = p_to and p_from_half = 'second' and p_to_half = 'first' then
    raise exception 'For a single day, choose either the first or the second half' using errcode = 'P0001';
  end if;

  return query
    with d as (
      select w as day from public.working_days(p_employee, p_from, p_to) w
      where not v_type.count_non_working_days
      union all
      select g::date
      from generate_series(
        greatest(p_from, v_emp.join_date)::timestamp,
        least(p_to, coalesce(v_emp.exit_date, p_to))::timestamp,
        interval '1 day'
      ) g
      where v_type.count_non_working_days
    )
    select d.day,
           (case when (d.day = p_from and p_from_half = 'second') or (d.day = p_to and p_to_half = 'first')
                 then 0.5 else 1.0 end)::numeric,
           private.leave_year_of(v_emp.company_id, d.day)
    from d
    order by d.day;
end;
$$;

-------------------------------------------------------------------------------
-- Balances
-------------------------------------------------------------------------------
create or replace function public.leave_balances(p_company uuid, p_employee uuid default null, p_year int default null)
returns table (
  leave_type_id uuid,
  code text,
  name text,
  paid boolean,
  balance numeric,
  pending numeric,
  available numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp uuid := coalesce(p_employee, public.my_employee_id(p_company));
  v_year int := coalesce(p_year, private.leave_year_of(p_company, private.company_today(p_company)));
begin
  if v_emp is null or not exists (select 1 from public.employees where id = v_emp and company_id = p_company) then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not private.is_trusted() and not private.can_see_leave_of(v_emp) then
    raise exception 'You cannot see this person''s leave' using errcode = '42501';
  end if;
  return query
    select t.id, t.code, t.name, t.paid,
           private.ledger_balance(v_emp, t.id, v_year),
           private.pending_days(v_emp, t.id, v_year),
           private.ledger_balance(v_emp, t.id, v_year) - private.pending_days(v_emp, t.id, v_year)
    from public.leave_types t
    where t.company_id = p_company and t.active
    order by t.paid desc, t.code;
end;
$$;

-------------------------------------------------------------------------------
-- Apply, decide, cancel
-------------------------------------------------------------------------------
create or replace function public.apply_leave(
  p_company uuid,
  p_type uuid,
  p_from date,
  p_to date,
  p_from_half text default 'full',
  p_to_half text default 'full',
  p_reason text default null,
  p_employee uuid default null -- an admin applying for someone else
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mine uuid := public.my_employee_id(p_company);
  v_emp uuid := coalesce(p_employee, v_mine);
  v_type public.leave_types;
  v_days numeric;
  v_approver uuid;
  v_request uuid;
  v_available numeric;
  r record;
begin
  if v_emp is null then
    raise exception 'You do not have an employee record in this company' using errcode = 'P0001';
  end if;
  if v_emp is distinct from v_mine and not public.is_company_admin(p_company) then
    raise exception 'Only an admin can apply on someone else''s behalf' using errcode = '42501';
  end if;
  if not exists (select 1 from public.employees where id = v_emp and company_id = p_company) then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  select * into v_type from public.leave_types where id = p_type and company_id = p_company and active;
  if not found then
    raise exception 'This leave type is not available' using errcode = 'P0001';
  end if;
  perform private.raise_if_locked(p_company, p_from, p_to);

  -- One request at a time per person and type, so two at once cannot both spend the same balance.
  perform pg_advisory_xact_lock(hashtextextended('leave:' || v_emp::text || ':' || p_type::text, 0));

  if to_regclass('pg_temp.leave_apply_days') is null then
    create temp table leave_apply_days (day date, fraction numeric, leave_year int) on commit drop;
  end if;
  delete from pg_temp.leave_apply_days where true; -- the API refuses DELETE without WHERE
  insert into pg_temp.leave_apply_days
    select * from public.leave_days(v_emp, p_type, p_from, p_to, p_from_half, p_to_half);
  select sum(fraction) into v_days from pg_temp.leave_apply_days;
  if coalesce(v_days, 0) = 0 then
    raise exception 'There are no working days in these dates' using errcode = 'P0001';
  end if;

  -- Overlaps first: the clearer message. (The unique index on request days is the real guarantee.)
  if exists (
    select 1 from public.leave_request_days d join pg_temp.leave_apply_days n on n.day = d.date
    where d.employee_id = v_emp and d.live
  ) then
    raise exception 'You already have leave on some of these days' using errcode = 'P0001', hint = 'overlap';
  end if;

  if v_type.paid and not v_type.allow_negative then
    for r in select leave_year, sum(fraction) as needed from pg_temp.leave_apply_days group by leave_year order by leave_year loop
      v_available := private.ledger_balance(v_emp, p_type, r.leave_year) - private.pending_days(v_emp, p_type, r.leave_year);
      if v_available < r.needed then
        raise exception 'Not enough % for leave year %: % available, % needed', v_type.name,
          case when private.leave_year_start_month(p_company) = 1 then r.leave_year::text
               else r.leave_year::text || '–' || right((r.leave_year + 1)::text, 2) end,
          v_available, r.needed
          using errcode = 'P0001', hint = 'insufficient_balance';
      end if;
    end loop;
  end if;

  v_approver := public.approver_for(v_emp);
  if v_approver is null then
    raise exception 'Nobody can approve this request yet. Ask an admin to set a fallback approver.'
      using errcode = 'P0001', hint = 'no_approver';
  end if;

  insert into public.leave_requests (company_id, employee_id, leave_type_id, from_date, to_date, from_half, to_half, days, reason, approver_id)
  values (p_company, v_emp, p_type, p_from, p_to, p_from_half, p_to_half, v_days, nullif(trim(p_reason), ''), v_approver)
  returning id into v_request;

  begin
    insert into public.leave_request_days (request_id, company_id, employee_id, date, fraction, leave_year)
    select v_request, p_company, v_emp, day, fraction, leave_year from pg_temp.leave_apply_days;
  exception when unique_violation then
    raise exception 'You already have leave on some of these days' using errcode = 'P0001', hint = 'overlap';
  end;

  return v_request;
end;
$$;

create or replace function public.decide_leave(p_request uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req public.leave_requests;
  v_type public.leave_types;
  v_me uuid;
  v_requester uuid;
  r record;
begin
  select * into v_req from public.leave_requests where id = p_request for update;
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
    raise exception 'This request has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;

  if p_approve then
    perform private.raise_if_locked(v_req.company_id, v_req.from_date, v_req.to_date);
    select * into v_type from public.leave_types where id = v_req.leave_type_id;
    if v_type.paid then
      -- The debit, in the same transaction as the status change. The unique index makes it once-only.
      insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, request_id)
      select v_req.company_id, v_req.employee_id, v_req.leave_type_id, d.leave_year, -sum(d.fraction), 'debit', v_req.id
      from public.leave_request_days d where d.request_id = v_req.id
      group by d.leave_year;
      if not v_type.allow_negative then
        for r in select distinct leave_year from public.leave_request_days where request_id = v_req.id loop
          if private.ledger_balance(v_req.employee_id, v_req.leave_type_id, r.leave_year) < 0 then
            raise exception 'The balance is no longer enough to approve this request' using errcode = 'P0001',
              hint = 'insufficient_balance';
          end if;
        end loop;
      end if;
    end if;
    update public.leave_requests
      set status = 'approved', decided_at = now(), decided_by = v_me, decision_note = nullif(trim(p_note), '')
      where id = v_req.id;
  else
    update public.leave_requests
      set status = 'rejected', decided_at = now(), decided_by = v_me, decision_note = nullif(trim(p_note), '')
      where id = v_req.id;
    update public.leave_request_days set live = false where request_id = v_req.id;
  end if;
end;
$$;

create or replace function public.cancel_leave(p_request uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_req public.leave_requests;
  v_admin boolean;
begin
  select * into v_req from public.leave_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_admin := public.is_company_admin(v_req.company_id);
  if not (private.is_own_employee(v_req.employee_id) or v_admin) then
    raise exception 'You cannot cancel this request' using errcode = '42501';
  end if;
  if v_req.status not in ('submitted', 'approved') then
    raise exception 'This request is already closed' using errcode = 'P0001';
  end if;
  if v_req.status = 'approved' and not v_admin and v_req.from_date <= private.company_today(v_req.company_id) then
    raise exception 'Leave that has started can only be cancelled by an admin' using errcode = 'P0001', hint = 'started';
  end if;
  if v_req.status = 'approved' then
    perform private.raise_if_locked(v_req.company_id, v_req.from_date, v_req.to_date);
    insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, request_id)
    select company_id, employee_id, leave_type_id, leave_year, -delta, 'reversal', request_id
    from public.leave_ledger where request_id = v_req.id and kind = 'debit';
  end if;
  update public.leave_requests set status = 'cancelled', cancelled_at = now() where id = v_req.id;
  update public.leave_request_days set live = false where request_id = v_req.id;
end;
$$;

-------------------------------------------------------------------------------
-- Admin adjustments and jobs
-------------------------------------------------------------------------------
create or replace function public.adjust_leave_balance(p_employee uuid, p_type uuid, p_year int, p_delta numeric, p_note text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null or not (private.is_trusted() or public.is_company_admin(v_company)) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if not exists (select 1 from public.leave_types where id = p_type and company_id = v_company and paid) then
    raise exception 'Choose a paid leave type' using errcode = 'P0001';
  end if;
  if p_delta is null or p_delta = 0 or p_delta * 2 <> round(p_delta * 2) then
    raise exception 'Adjust by a non-zero number of whole or half days' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'A note explaining the adjustment is required' using errcode = 'P0001';
  end if;
  perform private.raise_if_locked(v_company, private.leave_year_start(v_company, p_year),
    (private.leave_year_start(v_company, p_year + 1) - 1));
  insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, note)
  values (v_company, p_employee, p_type, p_year, p_delta, 'adjustment', trim(p_note));
end;
$$;

-- Credit leave up to p_as_of (default: today in the company's time zone). Idempotent.
create or replace function public.run_leave_accrual(p_company uuid, p_as_of date default null)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.company_today(p_company);
  v_as_of date := coalesce(p_as_of, v_today);
  v_year int := private.leave_year_of(p_company, v_as_of);
  v_start date := private.leave_year_start(p_company, v_year);
  v_end date := (private.leave_year_start(p_company, v_year + 1) - 1);
  v_count int := 0;
  v_n int;
  v_first date;
  v_last date;
  v_from date;
  k int;
  t record;
  e record;
begin
  if not (private.is_trusted() or public.is_company_admin(p_company)) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if not private.is_trusted() and v_as_of > v_today then
    raise exception 'Leave cannot be credited ahead of time' using errcode = 'P0001';
  end if;

  for t in select * from public.leave_types where company_id = p_company and active and paid and annual_quota > 0 loop
    for e in
      select x.* from public.employees x join public.memberships m on m.id = x.membership_id
      where x.company_id = p_company and m.status <> 'inactive'
        and x.join_date <= v_as_of and (x.exit_date is null or x.exit_date >= v_start)
    loop
      if t.accrual = 'yearly' then
        v_from := greatest(v_start, e.join_date);
        insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, period, created_by)
        select p_company, e.id, t.id, v_year, amount, kind, v_start, null
        from (
          select case when v_from = v_start then t.annual_quota
                      else private.round_half(t.annual_quota * (v_end - v_from + 1) / (v_end - v_start + 1)) end as amount,
                 (case when v_from = v_start then 'accrual' else 'opening' end)::public.leave_ledger_kind as kind
        ) a
        where amount > 0
        on conflict do nothing;
        get diagnostics v_n = row_count;
        v_count := v_count + v_n;
      else
        -- Monthly: credit the difference of rounded running totals, from the month of joining.
        v_first := date_trunc('month', greatest(v_start, e.join_date))::date;
        v_last := date_trunc('month', least(v_as_of, coalesce(e.exit_date, v_as_of)))::date;
        k := 0;
        while v_first + make_interval(months => k) <= v_last loop
          insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, period, created_by)
          select p_company, e.id, t.id, v_year, amount, 'accrual', (v_first + make_interval(months => k))::date, null
          from (
            select private.round_half(t.annual_quota * (k + 1) / 12) - private.round_half(t.annual_quota * k / 12) as amount
          ) a
          where amount > 0
          on conflict do nothing;
          get diagnostics v_n = row_count;
          v_count := v_count + v_n;
          k := k + 1;
        end loop;
      end if;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- Close a leave year: carry forward up to the cap, lapse the rest; carry a negative balance. Idempotent.
create or replace function public.run_leave_year_end(p_company uuid, p_closing_year int)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_next date := private.leave_year_start(p_company, p_closing_year + 1);
  v_count int := 0;
  v_balance numeric;
  v_carry numeric;
  r record;
begin
  if not (private.is_trusted() or public.is_company_admin(p_company)) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if not private.is_trusted() and p_closing_year >= private.leave_year_of(p_company, private.company_today(p_company)) then
    raise exception 'That leave year has not ended yet' using errcode = 'P0001';
  end if;

  for r in
    select distinct l.employee_id, l.leave_type_id, t.carry_forward_max
    from public.leave_ledger l join public.leave_types t on t.id = l.leave_type_id
    where l.company_id = p_company and l.leave_year = p_closing_year and t.paid
  loop
    continue when exists (
      select 1 from public.leave_ledger x
      where x.employee_id = r.employee_id and x.leave_type_id = r.leave_type_id and x.leave_year = p_closing_year
        and x.kind in ('carry_forward', 'lapse') and x.period = v_next
    );
    v_balance := private.ledger_balance(r.employee_id, r.leave_type_id, p_closing_year);
    continue when v_balance = 0;
    v_carry := case when v_balance > 0 then least(v_balance, r.carry_forward_max) else v_balance end;

    if v_carry <> 0 then
      insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, period, created_by)
      values (p_company, r.employee_id, r.leave_type_id, p_closing_year, -v_carry, 'carry_forward', v_next, null),
             (p_company, r.employee_id, r.leave_type_id, p_closing_year + 1, v_carry, 'carry_forward', v_next, null)
      on conflict do nothing;
      v_count := v_count + 2;
    end if;
    if v_balance > v_carry then
      insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, period, created_by)
      values (p_company, r.employee_id, r.leave_type_id, p_closing_year, -(v_balance - v_carry), 'lapse', v_next, null)
      on conflict do nothing;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Nightly: for every active company, close last leave year (idempotent) and credit up to today.
create or replace function private.run_leave_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_year int;
begin
  for c in select id from public.companies where status = 'active' loop
    begin
      v_year := private.leave_year_of(c.id, private.company_today(c.id));
      perform public.run_leave_year_end(c.id, v_year - 1);
      perform public.run_leave_accrual(c.id, null);
    exception when others then
      raise warning 'leave jobs failed for company %: %', c.id, sqlerrm;
    end;
  end loop;
end;
$$;

-------------------------------------------------------------------------------
-- Team calendar and approvals inbox
-------------------------------------------------------------------------------
-- Who is off between two dates. No leave type or reason (they can be private, e.g. sick leave).
-- Admins see everyone; others see their department, their manager, their reports and fellow reports.
create or replace function public.team_leave(p_company uuid, p_from date, p_to date)
returns table (employee_id uuid, full_name text, day date, fraction numeric, status public.leave_status)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.employees;
  v_admin boolean := public.is_company_admin(p_company);
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  if p_to - p_from > 92 then
    raise exception 'Choose at most three months' using errcode = 'P0001';
  end if;
  select * into v_me from public.employees where id = public.my_employee_id(p_company);
  return query
    select e.id, p.full_name, d.date, d.fraction, r.status
    from public.leave_request_days d
    join public.leave_requests r on r.id = d.request_id
    join public.employees e on e.id = d.employee_id
    join public.memberships m on m.id = e.membership_id
    join public.profiles p on p.id = m.user_id
    where d.company_id = p_company and d.live and d.date between p_from and p_to
      and (
        v_admin
        or e.id = v_me.id
        or (v_me.department_id is not null and e.department_id = v_me.department_id)
        or e.id = v_me.manager_id
        or e.manager_id = v_me.id
        or (v_me.manager_id is not null and e.manager_id = v_me.manager_id)
      )
    order by d.date, p.full_name;
end;
$$;

-------------------------------------------------------------------------------
-- Guards and triggers
-------------------------------------------------------------------------------
create or replace function private.leave_ledger_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The leave ledger is append-only; write an adjustment instead' using errcode = '42501';
end;
$$;

-- The leave year cannot move once leave has been recorded (it would re-file existing balances).
create or replace function private.companies_leave_year_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.settings ->> 'leave_year_start_month') is distinct from (old.settings ->> 'leave_year_start_month')
     and exists (select 1 from public.leave_ledger where company_id = new.id) then
    raise exception 'The leave year cannot change once leave has been recorded' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger set_updated_at before update on public.leave_types for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.leave_requests for each row execute function private.set_updated_at();
create trigger ledger_append_only before update or delete on public.leave_ledger
  for each row execute function private.leave_ledger_immutable();
create trigger no_delete before delete on public.leave_types for each row execute function private.no_delete();
create trigger no_delete before delete on public.leave_requests for each row execute function private.no_delete();
create trigger leave_year_guard before update of settings on public.companies
  for each row execute function private.companies_leave_year_guard();

create trigger audit after insert or update on public.leave_types for each row execute function private.audit_row();
create trigger audit after insert or update on public.leave_requests for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.payroll_month_locks for each row execute function private.audit_row();

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.leave_types enable row level security;
alter table public.leave_requests enable row level security;
alter table public.leave_request_days enable row level security;
alter table public.leave_ledger enable row level security;
alter table public.payroll_month_locks enable row level security;

create policy leave_types_select on public.leave_types for select to authenticated using (public.can_read_company(company_id));
create policy leave_types_insert on public.leave_types for insert to authenticated with check (public.is_company_admin(company_id));
create policy leave_types_update on public.leave_types for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

-- Requests: the employee, their approver, their manager and admins. Changes only through the functions above.
create policy leave_requests_select on public.leave_requests for select to authenticated
  using (private.can_see_leave_of(employee_id) or approver_id = private.my_membership(company_id));
create policy leave_request_days_select on public.leave_request_days for select to authenticated
  using (private.can_see_leave_of(employee_id));
create policy leave_ledger_select on public.leave_ledger for select to authenticated
  using (private.can_see_leave_of(employee_id));
create policy payroll_month_locks_select on public.payroll_month_locks for select to authenticated
  using (public.can_read_company(company_id));

revoke all on public.leave_types, public.leave_requests, public.leave_request_days, public.leave_ledger,
  public.payroll_month_locks from anon, authenticated;
grant select on public.leave_types, public.leave_requests, public.leave_request_days, public.leave_ledger,
  public.payroll_month_locks to authenticated;
grant insert (company_id, name, code, paid, annual_quota, accrual, carry_forward_max, allow_half_day, allow_negative,
              count_non_working_days, active),
      update (name, paid, annual_quota, accrual, carry_forward_max, allow_half_day, allow_negative, count_non_working_days, active)
  on public.leave_types to authenticated;

-------------------------------------------------------------------------------
-- Function privileges
-------------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
grant execute on function
  private.is_trusted(), private.has_aal2(), private.is_valid_timezone(text),
  private.has_active_admin(uuid), private.can_read_profile(uuid),
  private.valid_weekly_offs(jsonb), private.is_own_employee(uuid),
  private.can_see_leave_of(uuid), private.my_membership(uuid)
  to authenticated;

revoke execute on function
  public.leave_days(uuid, uuid, date, date, text, text), public.leave_balances(uuid, uuid, int),
  public.apply_leave(uuid, uuid, date, date, text, text, text, uuid), public.decide_leave(uuid, boolean, text),
  public.cancel_leave(uuid), public.adjust_leave_balance(uuid, uuid, int, numeric, text),
  public.run_leave_accrual(uuid, date), public.run_leave_year_end(uuid, int), public.team_leave(uuid, date, date)
  from public, anon;
grant execute on function
  public.leave_days(uuid, uuid, date, date, text, text), public.leave_balances(uuid, uuid, int),
  public.apply_leave(uuid, uuid, date, date, text, text, text, uuid), public.decide_leave(uuid, boolean, text),
  public.cancel_leave(uuid), public.adjust_leave_balance(uuid, uuid, int, numeric, text),
  public.run_leave_accrual(uuid, date), public.run_leave_year_end(uuid, int), public.team_leave(uuid, date, date)
  to authenticated;
grant execute on all functions in schema public to service_role;

-------------------------------------------------------------------------------
-- Nightly jobs: 19:00 UTC = 00:30 India time. Accrual and year end are idempotent, so re-runs are harmless.
-------------------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'hrms-leave-nightly';
select cron.schedule('hrms-leave-nightly', '0 19 * * *', 'select private.run_leave_jobs()');
