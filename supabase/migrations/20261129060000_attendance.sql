-- Module 05b: Attendance from punches (file import, device push, manual fixes) through one pipeline.
--
--   file import ----\
--   device push -----+--> attendance_punches --> attendance_days --> review --> absences (module 05)
--   manual fix -----/
--
-- Rules
-- - Every source goes through private.process_punches: same validation, same duplicate rule, same raw record.
-- - Punches are never edited or deleted. A correction voids a punch or adds a manual one, with a reason.
-- - The same pin, time and device is stored once, however often it arrives.
-- - Unknown pins are kept (employee_id null) and listed; mapping them re-resolves and rebuilds the affected days.
-- - attendance_days is derived (first in, last out) and can always be rebuilt. day_start_time decides which
--   day a punch belongs to, so night work stays on one day.
-- - No punch never creates an absence or a pay cut: an admin reviews the day and may confirm an absence.
-- - Days in a month whose payroll is approved are frozen.
-- - Only pin, time, direction and the mapped file cells are stored: never fingerprint/face templates or photos.
-- - Devices authenticate with a per-device secret (only its hash is stored, in the private schema).

create type public.attendance_mode as enum ('timesheet_only', 'punches');
create type public.device_status as enum ('pending', 'active', 'disabled');
create type public.punch_direction as enum ('in', 'out', 'unknown');
create type public.punch_source as enum ('import', 'device', 'manual');
create type public.attendance_status as enum (
  'present', 'half_day', 'short', 'missing_punch', 'no_punch', 'leave', 'holiday', 'weekly_off'
);

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.attendance_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  attendance_mode public.attendance_mode not null default 'timesheet_only',
  -- Punches before this local time belong to the previous day (night work).
  day_start_time time not null default '04:00',
  full_day_minutes int not null default 480 check (full_day_minutes between 60 and 1440),
  half_day_minutes int not null default 240 check (half_day_minutes between 30 and 1440),
  grace_minutes int not null default 15 check (grace_minutes between 0 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (half_day_minutes < full_day_minutes)
);

create table public.attendance_devices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  serial_number text not null unique check (serial_number ~ '^[A-Za-z0-9._:-]{3,64}$'),
  location text check (location is null or length(location) <= 120),
  timezone text check (timezone is null or private.is_valid_timezone(timezone)), -- null = company time zone
  vendor text check (vendor is null or length(vendor) <= 60),
  model text check (model is null or length(model) <= 60),
  adapter text not null default 'generic' check (adapter in ('generic')),
  status public.device_status not null default 'active',
  allowed_ips cidr[], -- null or empty = any address
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);

-- Secrets and rate-limit counters, out of reach of the API.
create table private.attendance_device_secrets (
  device_id uuid primary key references public.attendance_devices (id) on delete restrict,
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null default now(),
  window_count int not null default 0
);

create table public.device_user_map (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  device_id uuid, -- null = all devices
  device_pin text not null check (device_pin ~ '^[A-Za-z0-9._-]{1,32}$'),
  employee_id uuid not null,
  valid_from date not null default '2000-01-01',
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from),
  foreign key (device_id, company_id) references public.attendance_devices (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index device_user_map_pin_idx on public.device_user_map (company_id, device_pin);

create table public.import_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  file_type text not null check (file_type in ('csv', 'xlsx')),
  -- {layout: "punch"|"day", pin, datetime | date+time, direction, in_values[], out_values[], in, out}
  column_mapping jsonb not null check (jsonb_typeof(column_mapping) = 'object' and column_mapping ? 'layout' and column_mapping ? 'pin'),
  date_format text not null check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create unique index import_templates_name_uniq on public.import_templates (company_id, lower(name));

create table public.punch_imports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  template_id uuid,
  device_id uuid,
  file_name text not null check (length(file_name) between 1 and 255),
  file_hash text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  uploaded_by uuid not null, -- membership
  rows_total int not null default 0,
  rows_added int not null default 0,
  rows_duplicate int not null default 0,
  rows_failed int not null default 0,
  status text not null default 'processing' check (status in ('processing', 'completed', 'completed_with_errors')),
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (template_id, company_id) references public.import_templates (id, company_id),
  foreign key (device_id, company_id) references public.attendance_devices (id, company_id),
  foreign key (uploaded_by, company_id) references public.memberships (id, company_id)
);
create index punch_imports_hash_idx on public.punch_imports (company_id, file_hash);

create table public.attendance_punches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  device_pin text, -- null for manual punches
  employee_id uuid, -- null until the pin is mapped
  punched_at timestamptz not null,
  direction public.punch_direction not null default 'unknown',
  source public.punch_source not null,
  device_id uuid,
  import_id uuid,
  raw jsonb not null default '{}'::jsonb,
  note text check (note is null or length(note) <= 500), -- reason for a manual punch
  created_by uuid, -- membership, for manual punches
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (void_reason is null or length(void_reason) <= 500),
  check ((source = 'manual') = (device_pin is null)),
  check (source <> 'manual' or (employee_id is not null and note is not null)),
  check ((voided_at is null) = (void_reason is null)),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (device_id, company_id) references public.attendance_devices (id, company_id),
  foreign key (import_id, company_id) references public.punch_imports (id, company_id),
  foreign key (created_by, company_id) references public.memberships (id, company_id),
  foreign key (voided_by, company_id) references public.memberships (id, company_id)
);
-- The same pin, time and device once, however often it arrives (file re-uploads, device resends).
create unique index attendance_punches_once on public.attendance_punches
  (company_id, coalesce(device_id, '00000000-0000-0000-0000-000000000000'::uuid), device_pin, punched_at)
  where device_pin is not null;
create index attendance_punches_employee_idx on public.attendance_punches (employee_id, punched_at);
create index attendance_punches_unmapped_idx on public.attendance_punches (company_id, device_pin) where employee_id is null;

create table public.attendance_days (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  date date not null,
  first_in timestamptz,
  last_out timestamptz,
  worked_minutes int not null default 0,
  punch_count int not null default 0,
  status public.attendance_status not null,
  -- No punch, missing punch, short or half day: needs an admin's review before payroll; never an absence by itself.
  is_exception boolean not null default false,
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text check (review_note is null or length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, date),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (reviewed_by, company_id) references public.memberships (id, company_id)
);
create index attendance_days_company_date_idx on public.attendance_days (company_id, date);
create index attendance_days_open_idx on public.attendance_days (company_id, date) where is_exception and reviewed_at is null;

-- A member asks for a missed punch to be added; an admin decides.
create table public.punch_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  punched_at timestamptz not null,
  direction public.punch_direction not null check (direction <> 'unknown'),
  reason text not null check (length(trim(reason)) between 5 and 500),
  status public.correction_status not null default 'submitted',
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  punch_id uuid references public.attendance_punches (id),
  created_at timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (decided_by, company_id) references public.memberships (id, company_id)
);
create unique index punch_requests_one_open on public.punch_requests (employee_id, punched_at) where status = 'submitted';

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
create or replace function private.attendance_config(p_company uuid)
returns public.attendance_settings
language sql
stable
security definer
set search_path = ''
as $$
  select s from public.attendance_settings s where s.company_id = p_company;
$$;

-- The attendance day of an instant: local date after shifting by day_start_time.
create or replace function private.attendance_date(p_at timestamptz, p_tz text, p_day_start time)
returns date
language sql
immutable
set search_path = ''
as $$
  select ((p_at at time zone p_tz) - p_day_start::interval)::date;
$$;

create or replace function private.punch_day(p_company uuid, p_at timestamptz)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select private.attendance_date(p_at, c.timezone, coalesce(s.day_start_time, '04:00'))
  from public.companies c left join public.attendance_settings s on s.company_id = c.id
  where c.id = p_company;
$$;

-- "2026-11-20T09:05:00" is wall-clock time in p_tz; with "Z" or "+05:30" it is already an instant.
create or replace function private.punch_instant(p_text text, p_tz text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_text is null or p_text !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?$' then
    raise exception 'Invalid date or time' using errcode = '22007';
  end if;
  if p_text ~ '(Z|[+-]\d{2}(:?\d{2})?)$' then
    return p_text::timestamptz;
  end if;
  return p_text::timestamp at time zone p_tz;
end;
$$;

-- Which employee a pin means on a day: a device-specific mapping wins over an all-devices one.
create or replace function private.resolve_pin(p_company uuid, p_device uuid, p_pin text, p_day date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.employee_id from public.device_user_map m
  where m.company_id = p_company and m.device_pin = p_pin
    and (m.device_id = p_device or m.device_id is null)
    and p_day >= m.valid_from and (m.valid_to is null or p_day <= m.valid_to)
  order by (m.device_id is null), m.valid_from desc
  limit 1;
$$;

-------------------------------------------------------------------------------
-- Days: derived from punches, rebuildable
-------------------------------------------------------------------------------
create or replace function private.rebuild_attendance(p_employee uuid, p_from date, p_to date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
  v_cfg public.attendance_settings;
  v_tz text;
  v_from date;
  v_to date;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    return;
  end if;
  v_cfg := private.attendance_config(v_emp.company_id);
  v_tz := private.company_tz(v_emp.company_id);
  v_from := greatest(p_from, v_emp.join_date);
  v_to := least(p_to, coalesce(v_emp.exit_date, p_to), private.company_today(v_emp.company_id));

  -- Days that no longer apply (dates outside employment), except in frozen months.
  delete from public.attendance_days d
  where d.employee_id = p_employee and d.date between p_from and p_to
    and (d.date < v_from or d.date > v_to)
    and private.locked_month(d.company_id, d.date, d.date) is null;

  if v_from > v_to then
    return;
  end if;

  insert into public.attendance_days as a
    (company_id, employee_id, date, first_in, last_out, worked_minutes, punch_count, status, is_exception)
  select v_emp.company_id, p_employee, x.day, x.first_in, x.last_out, x.worked, x.n, x.status,
         x.status in ('no_punch', 'missing_punch', 'short', 'half_day')
  from (
    select g.day, agg.first_in, agg.last_out, coalesce(agg.n, 0) as n,
           case when agg.n is not null and agg.last_out > agg.first_in
                then round(extract(epoch from agg.last_out - agg.first_in) / 60)::int else 0 end as worked,
           case
             when agg.n is null and coalesce(lv.fraction, 0) >= 1 then 'leave'
             when agg.n is null and wd.d is null and hol.yes then 'holiday'
             when agg.n is null and wd.d is null then 'weekly_off'
             when agg.n is null then 'no_punch'
             when agg.first_in is null or agg.last_out is null or agg.last_out <= agg.first_in then 'missing_punch'
             when wd.d is null or coalesce(lv.fraction, 0) >= 1 then 'present'
             when extract(epoch from agg.last_out - agg.first_in) / 60
                  >= v_cfg.full_day_minutes * (1 - coalesce(lv.fraction, 0)) - v_cfg.grace_minutes then 'present'
             when extract(epoch from agg.last_out - agg.first_in) / 60
                  >= v_cfg.half_day_minutes - v_cfg.grace_minutes then 'half_day'
             else 'short'
           end::public.attendance_status as status
    from (select d::date as day from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') d) g
    left join (select w as d from public.working_days(p_employee, v_from, v_to) w) wd on wd.d = g.day
    left join lateral (
      select true as yes from public.holidays h
      where h.company_id = v_emp.company_id and h.date = g.day and (h.state is null or h.state = v_emp.work_state)
      limit 1
    ) hol on true
    left join lateral (
      select least(coalesce(sum(r.fraction), 0), 1) as fraction
      from public.leave_request_days r join public.leave_requests q on q.id = r.request_id
      where r.employee_id = p_employee and r.date = g.day and r.live and q.status = 'approved'
    ) lv on true
    left join lateral (
      select count(*) as n,
             min(p.punched_at) filter (where p.direction <> 'out') as first_in,
             max(p.punched_at) filter (where p.direction <> 'in') as last_out
      from public.attendance_punches p
      where p.employee_id = p_employee and p.voided_at is null
        and p.punched_at >= ((g.day + v_cfg.day_start_time)::timestamp at time zone v_tz)
        and p.punched_at < (((g.day + 1) + v_cfg.day_start_time)::timestamp at time zone v_tz)
      having count(*) > 0
    ) agg on true
    where private.locked_month(v_emp.company_id, g.day, g.day) is null
  ) x
  on conflict (employee_id, date) do update
    set first_in = excluded.first_in, last_out = excluded.last_out, worked_minutes = excluded.worked_minutes,
        punch_count = excluded.punch_count, status = excluded.status, is_exception = excluded.is_exception,
        -- A review stands only while the day it reviewed is unchanged.
        reviewed_at = case when (a.status, a.first_in, a.last_out) is not distinct from
                                (excluded.status, excluded.first_in, excluded.last_out) then a.reviewed_at end,
        reviewed_by = case when (a.status, a.first_in, a.last_out) is not distinct from
                                (excluded.status, excluded.first_in, excluded.last_out) then a.reviewed_by end,
        review_note = case when (a.status, a.first_in, a.last_out) is not distinct from
                                (excluded.status, excluded.first_in, excluded.last_out) then a.review_note end
    where (a.status, a.first_in, a.last_out, a.worked_minutes, a.punch_count) is distinct from
          (excluded.status, excluded.first_in, excluded.last_out, excluded.worked_minutes, excluded.punch_count);
end;
$$;

-- Re-resolve every non-manual punch of a pin from the current mappings, then rebuild the affected days.
create or replace function private.remap_pin(p_company uuid, p_pin text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  v_affected jsonb;
  r record;
begin
  -- Collect first: a data-modifying WITH cannot drive a FOR loop.
  with changed as (
    select p.id, p.employee_id as old_emp, x.day,
           private.resolve_pin(p_company, p.device_id, p.device_pin, x.day) as new_emp
    from public.attendance_punches p, lateral (select private.punch_day(p_company, p.punched_at) as day) x
    where p.company_id = p_company and p.device_pin = p_pin and p.source <> 'manual'
      and private.locked_month(p_company, x.day, x.day) is null
  ),
  upd as (
    update public.attendance_punches p set employee_id = c.new_emp
    from changed c where p.id = c.id and c.new_emp is distinct from c.old_emp
    returning c.old_emp, c.new_emp, c.day
  )
  select coalesce(jsonb_agg(jsonb_build_object('e', g.e, 'from', g.d_from, 'to', g.d_to, 'n', g.n)), '[]')
  into v_affected
  from (
    select v.e, min(upd.day) as d_from, max(upd.day) as d_to, count(*) as n
    from upd, lateral (values (upd.old_emp), (upd.new_emp)) v(e)
    where v.e is not null
    group by v.e
  ) g;
  for r in select * from jsonb_array_elements(v_affected) loop
    perform private.rebuild_attendance((r.value ->> 'e')::uuid, (r.value ->> 'from')::date, (r.value ->> 'to')::date);
    v_count := v_count + (r.value ->> 'n')::int;
  end loop;
  return v_count;
end;
$$;

-------------------------------------------------------------------------------
-- The pipeline: every source lands here
-------------------------------------------------------------------------------
-- p_rows: [{"row": 2, "pin": "1001", "time": "2026-11-20T09:05:00", "direction": "in", "cells": {...}}]
-- p_commit false = preview (nothing is written). Returns counts, row errors and unknown pins.
create or replace function private.process_punches(
  p_company uuid, p_device uuid, p_import uuid, p_source public.punch_source, p_rows jsonb, p_commit boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.attendance_settings := private.attendance_config(p_company);
  v_tz text;
  v_added int := 0;
  v_dup int := 0;
  v_failed int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_unknown jsonb := '{}'::jsonb;
  v_touched jsonb := '{}'::jsonb; -- employee -> [min day, max day]
  v_at timestamptz;
  v_day date;
  v_emp uuid;
  v_dir public.punch_direction;
  v_pin text;
  v_raw jsonb;
  v_id uuid;
  r jsonb;
  k text;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Rows must be a list' using errcode = 'P0001';
  end if;
  select coalesce(d.timezone, c.timezone) into v_tz
  from public.companies c left join public.attendance_devices d on d.id = p_device and d.company_id = c.id
  where c.id = p_company;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_pin := trim(r ->> 'pin');
      if v_pin is null or v_pin !~ '^[A-Za-z0-9._-]{1,32}$' then
        raise exception 'Missing or invalid pin' using errcode = '22023';
      end if;
      v_at := private.punch_instant(r ->> 'time', v_tz);
      if v_at > now() + interval '5 minutes' then
        raise exception 'The time is in the future' using errcode = '22023';
      end if;
      v_dir := case lower(coalesce(r ->> 'direction', 'unknown'))
                 when 'in' then 'in' when 'out' then 'out' when 'unknown' then 'unknown' end;
      if v_dir is null then
        raise exception 'Direction must be in, out or unknown' using errcode = '22023';
      end if;
      v_day := private.attendance_date(v_at, private.company_tz(p_company), v_cfg.day_start_time);
      if private.locked_month(p_company, v_day, v_day) is not null then
        raise exception 'Payroll for this month is approved' using errcode = '22023';
      end if;
    exception when sqlstate '22023' or sqlstate '22007' or sqlstate '22008' or sqlstate '22P02' then
      v_failed := v_failed + 1;
      if jsonb_array_length(v_errors) < 200 then
        v_errors := v_errors || jsonb_build_object('row', r -> 'row', 'error',
          case when sqlstate in ('22007', '22008', '22P02') then 'Invalid date or time' else sqlerrm end);
      end if;
      continue;
    end;

    v_emp := private.resolve_pin(p_company, p_device, v_pin, v_day);
    if v_emp is null then
      v_unknown := jsonb_set(v_unknown, array[v_pin], to_jsonb(coalesce((v_unknown ->> v_pin)::int, 0) + 1));
    end if;

    if p_commit then
      -- Only what a punch is: never biometric data, whatever the source sent.
      v_raw := jsonb_strip_nulls(jsonb_build_object(
        'row', r -> 'row', 'time', r ->> 'time', 'direction', r ->> 'direction',
        'cells', case when jsonb_typeof(r -> 'cells') = 'object' and pg_column_size(r -> 'cells') <= 2000
                      then r -> 'cells' end));
      insert into public.attendance_punches (company_id, device_pin, employee_id, punched_at, direction, source,
                                             device_id, import_id, raw)
      values (p_company, v_pin, v_emp, v_at, v_dir, p_source, p_device, p_import, v_raw)
      on conflict (company_id, coalesce(device_id, '00000000-0000-0000-0000-000000000000'::uuid), device_pin, punched_at)
        where device_pin is not null
      do nothing
      returning id into v_id;
      if v_id is null then
        v_dup := v_dup + 1;
      else
        v_added := v_added + 1;
        if v_emp is not null then
          k := v_emp::text;
          v_touched := jsonb_set(v_touched, array[k], jsonb_build_array(
            least(coalesce((v_touched -> k ->> 0)::date, v_day), v_day),
            greatest(coalesce((v_touched -> k ->> 1)::date, v_day), v_day)));
        end if;
      end if;
      v_id := null;
    elsif exists (
      select 1 from public.attendance_punches p
      where p.company_id = p_company and p.device_pin = v_pin and p.punched_at = v_at
        and coalesce(p.device_id, '00000000-0000-0000-0000-000000000000'::uuid)
            = coalesce(p_device, '00000000-0000-0000-0000-000000000000'::uuid)
    ) then
      v_dup := v_dup + 1;
    else
      v_added := v_added + 1;
    end if;
  end loop;

  if p_commit then
    for k in select jsonb_object_keys(v_touched) loop
      perform private.rebuild_attendance(k::uuid, (v_touched -> k ->> 0)::date, (v_touched -> k ->> 1)::date);
    end loop;
  end if;

  return jsonb_build_object(
    'added', v_added, 'duplicate', v_dup, 'failed', v_failed, 'errors', v_errors,
    'unknown_pins', (select coalesce(jsonb_agg(jsonb_build_object('pin', key, 'punches', value::int) order by key), '[]')
                     from jsonb_each_text(v_unknown)));
end;
$$;

-------------------------------------------------------------------------------
-- Guards and triggers
-------------------------------------------------------------------------------
create or replace function private.attendance_punches_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.attendance_punches := coalesce(new, old);
  v_day date := private.punch_day(v_row.company_id, v_row.punched_at);
begin
  if tg_op = 'DELETE' then
    raise exception 'Punches are voided, never deleted' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'employee_id' - 'voided_at' - 'voided_by' - 'void_reason')
       is distinct from (to_jsonb(old) - 'employee_id' - 'voided_at' - 'voided_by' - 'void_reason') then
      raise exception 'A punch cannot be edited; void it and add a manual one' using errcode = '42501';
    end if;
    if old.voided_at is not null and new.voided_at is distinct from old.voided_at then
      raise exception 'A voided punch stays voided' using errcode = '42501';
    end if;
  end if;
  perform private.raise_if_locked(v_row.company_id, v_day, v_day);
  return new;
end;
$$;

create or replace function private.attendance_days_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.attendance_days := coalesce(new, old);
begin
  perform private.raise_if_locked(v_row.company_id, v_row.date, v_row.date);
  return coalesce(new, old);
end;
$$;

-- Mappings may not overlap for the same pin and device scope; a change re-resolves that pin's punches.
create or replace function private.device_user_map_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.device_user_map m
    where m.company_id = new.company_id and m.device_pin = new.device_pin and m.id <> new.id
      and m.device_id is not distinct from new.device_id
      and daterange(m.valid_from, m.valid_to, '[]') && daterange(new.valid_from, new.valid_to, '[]')
  ) then
    raise exception 'This pin is already mapped for these dates' using errcode = '23505';
  end if;
  return new;
end;
$$;

create or replace function private.device_user_map_remap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.remap_pin(new.company_id, new.device_pin);
  if tg_op = 'UPDATE' and old.device_pin <> new.device_pin then
    perform private.remap_pin(old.company_id, old.device_pin);
  end if;
  return null;
end;
$$;

-- New thresholds or day start: recalculate this and last month for everyone.
create or replace function private.attendance_settings_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.company_today(new.company_id);
  e record;
begin
  for e in select id from public.employees where company_id = new.company_id loop
    perform private.rebuild_attendance(e.id, (date_trunc('month', v_today) - interval '1 month')::date, v_today);
  end loop;
  return null;
end;
$$;

create or replace function private.create_attendance_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.attendance_settings (company_id) values (new.id) on conflict do nothing;
  return null;
end;
$$;

create trigger set_updated_at before update on public.attendance_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.attendance_devices for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.device_user_map for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.import_templates for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.attendance_days for each row execute function private.set_updated_at();
create trigger guard before insert or update or delete on public.attendance_punches
  for each row execute function private.attendance_punches_guard();
create trigger guard before insert or update or delete on public.attendance_days
  for each row execute function private.attendance_days_guard();
create trigger guard before insert or update on public.device_user_map
  for each row execute function private.device_user_map_guard();
create trigger remap after insert or update on public.device_user_map
  for each row execute function private.device_user_map_remap();
create trigger rebuild after update on public.attendance_settings
  for each row when ((old.day_start_time, old.full_day_minutes, old.half_day_minutes, old.grace_minutes)
                     is distinct from (new.day_start_time, new.full_day_minutes, new.half_day_minutes, new.grace_minutes))
  execute function private.attendance_settings_rebuild();
create trigger no_delete before delete on public.punch_imports for each row execute function private.no_delete();
create trigger no_delete before delete on public.punch_requests for each row execute function private.no_delete();
create trigger no_delete before delete on public.device_user_map for each row execute function private.no_delete();
create trigger no_delete before delete on public.attendance_devices for each row execute function private.no_delete();
create trigger default_attendance_settings after insert on public.companies
  for each row execute function private.create_attendance_settings();

create trigger audit after insert or update on public.attendance_settings for each row execute function private.audit_row();
create trigger audit after insert on public.attendance_devices for each row execute function private.audit_row();
-- last_seen_at changes on every device call: audit only real changes.
create trigger audit_update after update on public.attendance_devices
  for each row when ((to_jsonb(old) - 'last_seen_at' - 'updated_at') is distinct from (to_jsonb(new) - 'last_seen_at' - 'updated_at'))
  execute function private.audit_row();
create trigger audit after insert or update on public.device_user_map for each row execute function private.audit_row();
create trigger audit after insert or update on public.import_templates for each row execute function private.audit_row();
create trigger audit after insert on public.punch_imports for each row execute function private.audit_row();
-- Punches arrive in thousands; their row is the record. Voids, remaps and manual punches are audited.
create trigger audit after update on public.attendance_punches for each row execute function private.audit_row();
create trigger audit_manual after insert on public.attendance_punches
  for each row when (new.source = 'manual') execute function private.audit_row();
create trigger audit after insert or update on public.punch_requests for each row execute function private.audit_row();

insert into public.attendance_settings (company_id) select id from public.companies on conflict do nothing;

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.attendance_settings enable row level security;
alter table public.attendance_devices enable row level security;
alter table public.device_user_map enable row level security;
alter table public.import_templates enable row level security;
alter table public.punch_imports enable row level security;
alter table public.attendance_punches enable row level security;
alter table public.attendance_days enable row level security;
alter table public.punch_requests enable row level security;

create or replace function private.can_admin_attendance(p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_company_admin(p_company) or public.has_support_access(p_company);
$$;

-- Everyone reads the settings (the mode hides or shows the module); admins change them.
create policy attendance_settings_select on public.attendance_settings for select to authenticated
  using (public.can_read_company(company_id));
create policy attendance_settings_update on public.attendance_settings for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy attendance_devices_select on public.attendance_devices for select to authenticated
  using (private.can_admin_attendance(company_id));
create policy attendance_devices_update on public.attendance_devices for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy device_user_map_select on public.device_user_map for select to authenticated
  using (private.can_admin_attendance(company_id));
create policy device_user_map_insert on public.device_user_map for insert to authenticated
  with check (public.is_company_admin(company_id));
create policy device_user_map_update on public.device_user_map for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy import_templates_select on public.import_templates for select to authenticated
  using (private.can_admin_attendance(company_id));
create policy import_templates_insert on public.import_templates for insert to authenticated
  with check (public.is_company_admin(company_id));
create policy import_templates_update on public.import_templates for update to authenticated
  using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));

create policy punch_imports_select on public.punch_imports for select to authenticated
  using (private.can_admin_attendance(company_id));

-- Member: own punches. Manager: team's days only. Admin and support: everything.
create policy attendance_punches_select on public.attendance_punches for select to authenticated
  using (private.can_admin_attendance(company_id) or (employee_id is not null and private.is_own_employee(employee_id)));

create policy attendance_days_select on public.attendance_days for select to authenticated
  using (private.can_see_time_of(employee_id));

create policy punch_requests_select on public.punch_requests for select to authenticated
  using (private.can_admin_attendance(company_id) or private.is_own_employee(employee_id));

revoke all on public.attendance_settings, public.attendance_devices, public.device_user_map, public.import_templates,
  public.punch_imports, public.attendance_punches, public.attendance_days, public.punch_requests from anon, authenticated;
revoke all on private.attendance_device_secrets from public, anon, authenticated;
grant select on public.attendance_settings, public.attendance_devices, public.device_user_map, public.import_templates,
  public.punch_imports, public.attendance_punches, public.attendance_days, public.punch_requests to authenticated;
grant update (attendance_mode, day_start_time, full_day_minutes, half_day_minutes, grace_minutes)
  on public.attendance_settings to authenticated;
grant update (name, location, timezone, vendor, model, status, allowed_ips) on public.attendance_devices to authenticated;
grant insert (company_id, device_id, device_pin, employee_id, valid_from, valid_to), update (valid_to)
  on public.device_user_map to authenticated;
grant insert (company_id, name, file_type, column_mapping, date_format), update (name, file_type, column_mapping, date_format, active)
  on public.import_templates to authenticated;

-------------------------------------------------------------------------------
-- File import
-------------------------------------------------------------------------------
create or replace function private.require_attendance_admin(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_company_admin(p_company) then
    raise exception 'Only an admin can manage attendance' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.preview_punch_import(p_company uuid, p_device uuid, p_file_hash text, p_rows jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_attendance_admin(p_company);
  if p_device is not null and not exists (select 1 from public.attendance_devices where id = p_device and company_id = p_company) then
    raise exception 'Device not found' using errcode = 'P0002';
  end if;
  if jsonb_array_length(p_rows) > 10000 then
    raise exception 'A file can have at most 10,000 punches' using errcode = 'P0001';
  end if;
  v_result := private.process_punches(p_company, p_device, null, 'import', p_rows, false);
  return v_result || jsonb_build_object('previous_import', (
    select jsonb_build_object('file_name', i.file_name, 'created_at', i.created_at)
    from public.punch_imports i where i.company_id = p_company and i.file_hash = p_file_hash
    order by i.created_at desc limit 1));
end;
$$;

create or replace function public.commit_punch_import(
  p_company uuid, p_device uuid, p_template uuid, p_file_name text, p_file_hash text,
  p_rows jsonb, p_rows_total int, p_rows_failed int
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_import uuid;
  v_result jsonb;
  v_failed int;
begin
  perform private.require_attendance_admin(p_company);
  if jsonb_array_length(p_rows) > 10000 then
    raise exception 'A file can have at most 10,000 punches' using errcode = 'P0001';
  end if;
  insert into public.punch_imports (company_id, template_id, device_id, file_name, file_hash, uploaded_by, rows_total)
  values (p_company, p_template, p_device, left(p_file_name, 255), p_file_hash, private.my_membership(p_company),
          greatest(p_rows_total, jsonb_array_length(p_rows)))
  returning id into v_import;
  v_result := private.process_punches(p_company, p_device, v_import, 'import', p_rows, true);
  v_failed := (v_result ->> 'failed')::int + greatest(p_rows_failed, 0);
  update public.punch_imports
    set rows_added = (v_result ->> 'added')::int, rows_duplicate = (v_result ->> 'duplicate')::int,
        rows_failed = v_failed, status = case when v_failed > 0 then 'completed_with_errors' else 'completed' end
    where id = v_import;
  return v_result || jsonb_build_object('import_id', v_import);
end;
$$;

-------------------------------------------------------------------------------
-- Devices (generic ingestion API)
-------------------------------------------------------------------------------
create or replace function public.register_device(
  p_company uuid, p_name text, p_serial text, p_secret_hash text,
  p_location text default null, p_timezone text default null, p_vendor text default null, p_model text default null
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
  perform private.require_attendance_admin(p_company);
  begin
    insert into public.attendance_devices (company_id, name, serial_number, location, timezone, vendor, model)
    values (p_company, trim(p_name), trim(p_serial), nullif(trim(p_location), ''), nullif(p_timezone, ''),
            nullif(trim(p_vendor), ''), nullif(trim(p_model), ''))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A device with this serial number is already registered' using errcode = 'P0001';
  end;
  insert into private.attendance_device_secrets (device_id, secret_hash) values (v_id, p_secret_hash);
  return v_id;
end;
$$;

create or replace function public.rotate_device_secret(p_device uuid, p_secret_hash text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid;
begin
  select company_id into v_company from public.attendance_devices where id = p_device;
  if v_company is null then
    raise exception 'Device not found' using errcode = 'P0002';
  end if;
  perform private.require_attendance_admin(v_company);
  update private.attendance_device_secrets set secret_hash = p_secret_hash where device_id = p_device;
  perform public.record_audit_event(v_company, 'device.secret_rotated', 'attendance_devices', p_device::text, '{}'::jsonb);
end;
$$;

-- Called by the API route with the service role, never by users. The device's own company is the only
-- company it can write to: no company is taken from the request.
create or replace function public.ingest_device_punches(p_serial text, p_secret_hash text, p_ip inet, p_punches jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_dev public.attendance_devices;
  v_sec private.attendance_device_secrets;
  v_result jsonb;
begin
  if not private.is_trusted() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_dev from public.attendance_devices where serial_number = p_serial;
  select * into v_sec from private.attendance_device_secrets where device_id = v_dev.id for update;
  if v_dev.id is null or v_sec.device_id is null or v_sec.secret_hash <> coalesce(p_secret_hash, '')
     or v_dev.status <> 'active' then
    raise exception 'Unknown, unapproved or disabled device' using errcode = '28000', hint = 'device_rejected';
  end if;
  if coalesce(cardinality(v_dev.allowed_ips), 0) > 0 and (p_ip is null or not p_ip <<= any (v_dev.allowed_ips)) then
    raise exception 'This address may not send for this device' using errcode = '28000', hint = 'ip_rejected';
  end if;
  if jsonb_typeof(p_punches) <> 'array' or jsonb_array_length(p_punches) > 1000 then
    raise exception 'Send a list of at most 1,000 punches' using errcode = 'P0001', hint = 'bad_request';
  end if;
  -- At most 60 calls a minute per device.
  if v_sec.window_start < now() - interval '1 minute' then
    update private.attendance_device_secrets set window_start = now(), window_count = 1 where device_id = v_dev.id;
  elsif v_sec.window_count >= 60 then
    raise exception 'Too many requests' using errcode = 'P0001', hint = 'rate_limited';
  else
    update private.attendance_device_secrets set window_count = window_count + 1 where device_id = v_dev.id;
  end if;

  v_result := private.process_punches(v_dev.company_id, v_dev.id, null, 'device',
    (select coalesce(jsonb_agg(jsonb_build_object('row', n, 'pin', e ->> 'pin', 'time', e ->> 'time',
                                                  'direction', coalesce(e ->> 'direction', 'unknown')) order by n), '[]')
     from jsonb_array_elements(p_punches) with ordinality as t(e, n)),
    true);
  update public.attendance_devices set last_seen_at = now() where id = v_dev.id;
  return v_result - 'unknown_pins' || jsonb_build_object('unknown_pins', jsonb_array_length(v_result -> 'unknown_pins'));
end;
$$;

-------------------------------------------------------------------------------
-- Corrections and review
-------------------------------------------------------------------------------
create or replace function public.add_manual_punch(p_employee uuid, p_time text, p_direction public.punch_direction, p_reason text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_at timestamptz;
  v_day date;
  v_id uuid;
begin
  select company_id into v_company from public.employees where id = p_employee;
  if v_company is null then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  perform private.require_attendance_admin(v_company);
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason' using errcode = 'P0001';
  end if;
  v_at := private.punch_instant(p_time, private.company_tz(v_company));
  if v_at > now() then
    raise exception 'A punch cannot be in the future' using errcode = 'P0001';
  end if;
  v_day := private.punch_day(v_company, v_at);
  insert into public.attendance_punches (company_id, employee_id, punched_at, direction, source, note, created_by)
  values (v_company, p_employee, v_at, p_direction, 'manual', trim(p_reason), private.my_membership(v_company))
  returning id into v_id;
  perform private.rebuild_attendance(p_employee, v_day, v_day);
  return v_id;
end;
$$;

create or replace function public.void_punch(p_punch uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_p public.attendance_punches;
  v_day date;
begin
  select * into v_p from public.attendance_punches where id = p_punch for update;
  if not found then
    raise exception 'Punch not found' using errcode = 'P0002';
  end if;
  perform private.require_attendance_admin(v_p.company_id);
  if v_p.voided_at is not null then
    raise exception 'Already voided' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason' using errcode = 'P0001';
  end if;
  update public.attendance_punches
    set voided_at = now(), voided_by = private.my_membership(v_p.company_id), void_reason = trim(p_reason)
    where id = p_punch;
  if v_p.employee_id is not null then
    v_day := private.punch_day(v_p.company_id, v_p.punched_at);
    perform private.rebuild_attendance(v_p.employee_id, v_day, v_day);
  end if;
end;
$$;

-- Review an exception day; optionally confirm an absence (module 05) at the same time.
create or replace function public.review_attendance_day(p_day uuid, p_note text, p_absence numeric default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_d public.attendance_days;
begin
  select * into v_d from public.attendance_days where id = p_day for update;
  if not found then
    raise exception 'Day not found' using errcode = 'P0002';
  end if;
  perform private.require_attendance_admin(v_d.company_id);
  if length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Add a short note' using errcode = 'P0001';
  end if;
  if p_absence is not null then
    perform public.confirm_absence(v_d.employee_id, v_d.date, p_absence, p_note);
  end if;
  update public.attendance_days
    set reviewed_at = now(), reviewed_by = private.my_membership(v_d.company_id), review_note = trim(p_note)
    where id = p_day;
end;
$$;

create or replace function public.rebuild_attendance(p_company uuid, p_from date, p_to date)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n int := 0;
  e record;
begin
  perform private.require_attendance_admin(p_company);
  if p_to - p_from > 62 then
    raise exception 'Choose at most two months' using errcode = 'P0001';
  end if;
  for e in select id from public.employees where company_id = p_company loop
    perform private.rebuild_attendance(e.id, p_from, p_to);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function public.request_punch(p_company uuid, p_time text, p_direction public.punch_direction, p_reason text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company);
  v_at timestamptz;
  v_day date;
  v_id uuid;
begin
  if v_emp is null then
    raise exception 'You do not have an employee record in this company' using errcode = 'P0001';
  end if;
  v_at := private.punch_instant(p_time, private.company_tz(p_company));
  if v_at > now() then
    raise exception 'A punch cannot be in the future' using errcode = 'P0001';
  end if;
  v_day := private.punch_day(p_company, v_at);
  perform private.raise_if_locked(p_company, v_day, v_day);
  begin
    insert into public.punch_requests (company_id, employee_id, punched_at, direction, reason)
    values (p_company, v_emp, v_at, p_direction, trim(p_reason))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already asked for this punch' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

create or replace function public.decide_punch_request(p_request uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_r public.punch_requests;
  v_me uuid;
  v_punch uuid;
  v_day date;
begin
  select * into v_r from public.punch_requests where id = p_request for update;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  perform private.require_attendance_admin(v_r.company_id);
  v_me := private.my_membership(v_r.company_id);
  if private.is_own_employee(v_r.employee_id) then
    raise exception 'You cannot decide your own request' using errcode = '42501';
  end if;
  if v_r.status <> 'submitted' then
    raise exception 'This request has already been decided' using errcode = 'P0001';
  end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Say why you are declining it' using errcode = 'P0001';
  end if;
  if p_approve then
    insert into public.attendance_punches (company_id, employee_id, punched_at, direction, source, note, created_by)
    values (v_r.company_id, v_r.employee_id, v_r.punched_at, v_r.direction, 'manual', 'Request: ' || v_r.reason, v_me)
    returning id into v_punch;
    v_day := private.punch_day(v_r.company_id, v_r.punched_at);
    perform private.rebuild_attendance(v_r.employee_id, v_day, v_day);
  end if;
  update public.punch_requests
    set status = case when p_approve then 'approved' else 'rejected' end::public.correction_status,
        decided_at = now(), decided_by = v_me, decision_note = nullif(trim(p_note), ''), punch_id = v_punch
    where id = p_request;
end;
$$;

-------------------------------------------------------------------------------
-- Nightly: rebuild the last week (late leave approvals, mappings) and flag silent devices
-------------------------------------------------------------------------------
create or replace function private.run_attendance_nightly(p_as_of date default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_alerts int := 0;
  c record;
  e record;
  d record;
  a record;
begin
  for c in
    select co.id from public.companies co join public.attendance_settings s on s.company_id = co.id
    where co.status = 'active' and s.attendance_mode = 'punches'
  loop
    v_today := coalesce(p_as_of, private.company_today(c.id));
    for e in select id from public.employees where company_id = c.id loop
      perform private.rebuild_attendance(e.id, v_today - 7, v_today - 1);
    end loop;
    -- A device that sent nothing on a day when people were expected at work.
    continue when not exists (
      select 1 from public.attendance_days x where x.company_id = c.id and x.date = v_today - 1
        and x.status not in ('holiday', 'weekly_off', 'leave'));
    for d in
      select * from public.attendance_devices v
      where v.company_id = c.id and v.status = 'active'
        and not exists (select 1 from public.attendance_punches p where p.device_id = v.id
                        and p.punched_at >= ((v_today - 1)::timestamp at time zone private.company_tz(c.id))
                        and p.punched_at < (v_today::timestamp at time zone private.company_tz(c.id)))
    loop
      for a in
        select m.user_id from public.memberships m
        where m.company_id = c.id and m.role = 'admin' and m.status = 'active'
          and not exists (select 1 from public.notifications n where n.user_id = m.user_id
                          and n.type = 'attendance.device_silent' and n.link = '/attendance/devices?silent=' || d.id::text || '&day=' || (v_today - 1)::text)
      loop
        perform private.notify(c.id, a.user_id, 'attendance.device_silent',
          'Device "' || d.name || '" sent no punches on ' || to_char(v_today - 1, 'FMDay DD Mon'),
          '/attendance/devices?silent=' || d.id::text || '&day=' || (v_today - 1)::text);
        v_alerts := v_alerts + 1;
      end loop;
    end loop;
  end loop;
  return v_alerts;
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
  private.can_see_time_of(uuid), private.can_admin_attendance(uuid)
  to authenticated;

revoke execute on function
  public.preview_punch_import(uuid, uuid, text, jsonb),
  public.commit_punch_import(uuid, uuid, uuid, text, text, jsonb, int, int),
  public.register_device(uuid, text, text, text, text, text, text, text), public.rotate_device_secret(uuid, text),
  public.ingest_device_punches(text, text, inet, jsonb),
  public.add_manual_punch(uuid, text, public.punch_direction, text), public.void_punch(uuid, text),
  public.review_attendance_day(uuid, text, numeric), public.rebuild_attendance(uuid, date, date),
  public.request_punch(uuid, text, public.punch_direction, text), public.decide_punch_request(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.preview_punch_import(uuid, uuid, text, jsonb),
  public.commit_punch_import(uuid, uuid, uuid, text, text, jsonb, int, int),
  public.register_device(uuid, text, text, text, text, text, text, text), public.rotate_device_secret(uuid, text),
  public.add_manual_punch(uuid, text, public.punch_direction, text), public.void_punch(uuid, text),
  public.review_attendance_day(uuid, text, numeric), public.rebuild_attendance(uuid, date, date),
  public.request_punch(uuid, text, public.punch_direction, text), public.decide_punch_request(uuid, boolean, text)
  to authenticated;
-- Devices only, through the API route (service role).
grant execute on all functions in schema public to service_role;

-- 00:15 UTC = 05:45 India time, after the default 04:00 day start.
select cron.unschedule(jobid) from cron.job where jobname = 'hrms-attendance-nightly';
select cron.schedule('hrms-attendance-nightly', '15 0 * * *', 'select private.run_attendance_nightly()');
