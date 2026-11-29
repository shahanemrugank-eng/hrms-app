-- Module 07: reports, dashboards and hardening.
--
-- Reports are SECURITY DEFINER functions that apply, row by row, the same rule as the screen the data comes
-- from (private.can_see_time_of, private.can_see_leave_of, public.can_manage_project, admin for payroll), so a
-- report never shows more than its screens. Exports of them are audited by the app.
-- Rate limits for sign-in and invitations are counted here (service role only).

-------------------------------------------------------------------------------
-- Rate limits
-------------------------------------------------------------------------------
create table private.rate_limits (
  key text primary key check (length(key) <= 200),
  window_start timestamptz not null,
  count int not null
);

-- One hit on a key. True = allowed; false = over the limit for this window. Old windows restart.
create or replace function public.consume_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if not private.is_trusted() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into private.rate_limits as r (key, window_start, count) values (p_key, now(), 1)
  on conflict (key) do update
    set window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
        count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end
  returning count into v_count;
  return v_count <= p_max;
end;
$$;

-- Is a key over its limit right now? (Reads only: callers count failures, not every attempt.)
create or replace function public.rate_limit_exceeded(p_key text, p_max int, p_window_seconds int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_trusted() and exists (
    select 1 from private.rate_limits r
    where r.key = p_key and r.window_start >= now() - make_interval(secs => p_window_seconds) and r.count >= p_max);
$$;

-- Clear a key (e.g. after a successful sign-in).
create or replace function public.reset_rate_limit(p_key text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from private.rate_limits where key = p_key and private.is_trusted();
$$;

-- Old rows go nightly.
create or replace function private.purge_rate_limits()
returns int
language sql
security definer
set search_path = ''
as $$
  with d as (delete from private.rate_limits where window_start < now() - interval '1 day' returning 1)
  select count(*)::int from d;
$$;

-------------------------------------------------------------------------------
-- Indexes for filters used by screens and reports
-------------------------------------------------------------------------------
create index if not exists attendance_devices_company_idx on public.attendance_devices (company_id);
create index if not exists device_user_map_employee_idx on public.device_user_map (employee_id);
create index if not exists employees_department_idx on public.employees (department_id);
create index if not exists projects_owner_idx on public.projects (owner_id);
create index if not exists payroll_adjustments_employee_idx on public.payroll_adjustments (employee_id, month);
create index if not exists leave_requests_type_idx on public.leave_requests (leave_type_id);
create index if not exists time_entries_category_idx on public.time_entries (category_id) where category_id is not null;
create index if not exists tasks_due_idx on public.tasks (company_id, due_date) where archived_at is null and status <> 'done';

-------------------------------------------------------------------------------
-- Reports
-------------------------------------------------------------------------------
-- Time by project and person: what the caller may see on the time screens.
create or replace function public.report_time(p_company uuid, p_from date, p_to date)
returns table (employee_id uuid, project_id uuid, project_code text, project_name text, category text, minutes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'Choose a range of up to a year' using errcode = 'P0001';
  end if;
  return query
    select t.employee_id, p.id, p.code, p.name, c.name, sum(t.minutes)::bigint
    from public.time_entries t
    left join public.tasks k on k.id = t.task_id
    left join public.projects p on p.id = k.project_id
    left join public.time_categories c on c.id = t.category_id
    where t.company_id = p_company and t.work_date between p_from and p_to
      and private.can_see_time_of(t.employee_id)
    group by t.employee_id, p.id, p.code, p.name, c.name;
end;
$$;

-- Estimate against actual, per task, for projects the caller manages (admin or owner).
create or replace function public.report_estimates(p_company uuid, p_project uuid default null)
returns table (project_id uuid, project_code text, task_id uuid, task_title text, status text, assignee_id uuid,
               estimate_minutes int, logged_minutes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  return query
    select p.id, p.code, k.id, k.title, k.status::text, k.assignee_id, k.estimate_minutes,
           coalesce((select sum(t.minutes) from public.time_entries t where t.task_id = k.id), 0)::bigint
    from public.tasks k join public.projects p on p.id = k.project_id
    where p.company_id = p_company and k.archived_at is null
      and (p_project is null or p.id = p_project)
      and public.can_manage_project(p.id)
    order by p.code, k.created_at;
end;
$$;

-- Attendance and absences per person: what the caller may see on the attendance and time screens.
create or replace function public.report_attendance(p_company uuid, p_from date, p_to date)
returns table (employee_id uuid, present int, half_day int, short int, missing_punch int, no_punch int, leave int,
               worked_minutes bigint, absence_days numeric, unreviewed int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'Choose a range of up to a year' using errcode = 'P0001';
  end if;
  return query
    select e.id,
           count(*) filter (where d.status = 'present')::int,
           count(*) filter (where d.status = 'half_day')::int,
           count(*) filter (where d.status = 'short')::int,
           count(*) filter (where d.status = 'missing_punch')::int,
           count(*) filter (where d.status = 'no_punch')::int,
           count(*) filter (where d.status = 'leave')::int,
           coalesce(sum(d.worked_minutes), 0)::bigint,
           coalesce((select sum(a.fraction) from public.absences a where a.employee_id = e.id and a.revoked_at is null
                     and a.date between p_from and p_to), 0),
           count(*) filter (where d.is_exception and d.reviewed_at is null)::int
    from public.employees e
    left join public.attendance_days d on d.employee_id = e.id and d.date between p_from and p_to
    where e.company_id = p_company and private.can_see_time_of(e.id)
      and e.join_date <= p_to and (e.exit_date is null or e.exit_date >= p_from)
    group by e.id;
end;
$$;

-- Leave balances of everyone whose leave the caller may see.
create or replace function public.report_leave_balances(p_company uuid, p_year int default null)
returns table (employee_id uuid, code text, name text, balance numeric, pending numeric, available numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
begin
  if not public.can_read_company(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  for e in
    select x.id from public.employees x
    where x.company_id = p_company and x.exit_date is null and private.can_see_leave_of(x.id)
    order by x.code
  loop
    return query
      select e.id, b.code, b.name, b.balance, b.pending, b.available
      from public.leave_balances(p_company, e.id, p_year) b;
  end loop;
end;
$$;

-------------------------------------------------------------------------------
-- Admin dashboard
-------------------------------------------------------------------------------
create or replace function public.dashboard_admin(p_company uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.company_today(p_company);
  v_month date := date_trunc('month', private.company_today(p_company))::date;
  v_run public.payroll_runs;
  v_old timestamptz := now() - interval '3 days';
begin
  if not public.is_company_admin(p_company) then
    raise exception 'Only an admin can see this' using errcode = '42501';
  end if;
  -- The newest regular payroll not yet paid, else the newest.
  select * into v_run from public.payroll_runs r where r.company_id = p_company and r.kind = 'regular'
  order by (r.status in ('paid', 'locked')), r.month desc limit 1;
  return jsonb_build_object(
    'headcount', (select count(*) from public.employees e join public.memberships m on m.id = e.membership_id
                  where e.company_id = p_company and m.status = 'active' and (e.exit_date is null or e.exit_date >= v_today)),
    'joiners', (select count(*) from public.employees e where e.company_id = p_company and e.join_date between v_month and v_today),
    'leavers', (select count(*) from public.employees e where e.company_id = p_company and e.exit_date between v_month and (v_month + interval '1 month - 1 day')::date),
    'payroll', case when v_run.id is null then null else jsonb_build_object(
      'id', v_run.id, 'month', v_run.month, 'status', v_run.status,
      'blockers', case when v_run.status in ('draft', 'computed', 'reviewed') then (select count(*) from public.payroll_blockers(v_run.id)) end) end,
    'old_approvals', jsonb_build_object(
      'leave', (select count(*) from public.leave_requests where company_id = p_company and status = 'submitted' and created_at < v_old),
      'timesheets', (select count(*) from public.timesheets where company_id = p_company and status = 'submitted' and submitted_at < v_old),
      'corrections', (select count(*) from public.correction_requests where company_id = p_company and status = 'submitted' and created_at < v_old),
      'punches', (select count(*) from public.punch_requests where company_id = p_company and status = 'submitted' and created_at < v_old))
  );
end;
$$;

-------------------------------------------------------------------------------
-- Data export for one person (privacy requests). Admin only; the app decrypts PAN and bank account and
-- records the export in the audit log.
-------------------------------------------------------------------------------
create or replace function public.export_employee_data(p_employee uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_emp public.employees;
begin
  select * into v_emp from public.employees where id = p_employee;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;
  if not public.is_company_admin(v_emp.company_id) then
    raise exception 'Only an admin can export a person''s data' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p join public.memberships m on m.user_id = p.id where m.id = v_emp.membership_id),
    'membership', (select jsonb_build_object('role', m.role, 'status', m.status, 'joined_at', m.created_at) from public.memberships m where m.id = v_emp.membership_id),
    'employee', to_jsonb(v_emp),
    'private', (select to_jsonb(x) from public.employee_private x where x.employee_id = p_employee),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('type', d.type, 'title', d.title, 'uploaded', d.created_at)), '[]') from public.documents d where d.employee_id = p_employee),
    'leave_requests', (select coalesce(jsonb_agg(to_jsonb(r) order by r.from_date), '[]') from public.leave_requests r where r.employee_id = p_employee),
    'leave_ledger', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at), '[]') from public.leave_ledger l where l.employee_id = p_employee),
    'timesheets', (select coalesce(jsonb_agg(to_jsonb(t) order by t.week_start), '[]') from public.timesheets t where t.employee_id = p_employee),
    'time_entries', (select coalesce(jsonb_agg(jsonb_build_object('date', t.work_date, 'minutes', t.minutes, 'note', t.note) order by t.work_date), '[]') from public.time_entries t where t.employee_id = p_employee),
    'absences', (select coalesce(jsonb_agg(to_jsonb(a) order by a.date), '[]') from public.absences a where a.employee_id = p_employee),
    'attendance_days', (select coalesce(jsonb_agg(jsonb_build_object('date', d.date, 'status', d.status, 'first_in', d.first_in, 'last_out', d.last_out) order by d.date), '[]') from public.attendance_days d where d.employee_id = p_employee),
    'salary_structures', (select coalesce(jsonb_agg(jsonb_build_object('effective_from', s.effective_from,
        'lines', (select jsonb_object_agg(c.code, l.monthly_amount) from public.structure_lines l join public.salary_components c on c.id = l.component_id where l.structure_id = s.id)) order by s.effective_from), '[]')
      from public.salary_structures s where s.employee_id = p_employee),
    'payslips', (select coalesce(jsonb_agg(jsonb_build_object('month', r.month, 'gross', i.gross, 'deductions', i.deductions, 'net', i.net,
        'lines', (select jsonb_agg(jsonb_build_object('label', l.label, 'amount', l.amount) order by l.sort) from public.payroll_lines l where l.item_id = i.id)) order by r.month), '[]')
      from public.payroll_items i join public.payroll_runs r on r.id = i.run_id where i.employee_id = p_employee and r.status in ('approved', 'paid', 'locked'))
  );
end;
$$;

-------------------------------------------------------------------------------
-- Privileges
-------------------------------------------------------------------------------
revoke all on private.rate_limits from public, anon, authenticated;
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

revoke execute on function public.consume_rate_limit(text, int, int), public.reset_rate_limit(text),
  public.rate_limit_exceeded(text, int, int) from public, anon, authenticated;
revoke execute on function
  public.report_time(uuid, date, date), public.report_estimates(uuid, uuid), public.report_attendance(uuid, date, date),
  public.report_leave_balances(uuid, int), public.dashboard_admin(uuid), public.export_employee_data(uuid)
  from public, anon;
grant execute on function
  public.report_time(uuid, date, date), public.report_estimates(uuid, uuid), public.report_attendance(uuid, date, date),
  public.report_leave_balances(uuid, int), public.dashboard_admin(uuid), public.export_employee_data(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;

-- 19:20 UTC: after the other nightly jobs.
select cron.unschedule(jobid) from cron.job where jobname = 'hrms-rate-limit-purge';
select cron.schedule('hrms-rate-limit-purge', '20 19 * * *', 'select private.purge_rate_limits()');
