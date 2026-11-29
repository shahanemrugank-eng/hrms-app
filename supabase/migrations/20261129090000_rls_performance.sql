-- Row-level security that scales. Policies that call a function with a row value (can_see_time_of(employee_id))
-- run that function for every row: with 500 people and a year of data (130,000 time entries) a single screen took
-- seconds and a yearly report minutes. These helpers return the SET of ids the caller may see; a policy written as
-- `employee_id in (select private.x())` computes the set once per query and checks each row with a hash lookup.
-- The rules are unchanged: each helper is the set form of the function named beside it, and every policy below
-- means exactly what it meant before (the database tests check visibility for every role).

-- Companies where I am an active member of an active company (public.is_member).
create or replace function private.my_member_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.company_id from public.memberships m
  where m.user_id = (select auth.uid()) and public.is_member(m.company_id);
$$;

-- Companies where I am an admin (public.is_company_admin, including the two-step sign-in rule).
create or replace function private.my_admin_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.company_id from public.memberships m
  where m.user_id = (select auth.uid()) and public.is_company_admin(m.company_id);
$$;

-- Companies I can read through a support grant (public.has_support_access).
create or replace function private.my_support_company_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.company_id from public.support_grants g
  where public.is_platform_admin() and g.revoked_at is null and g.expires_at > now();
$$;

-- My memberships in companies where I am a member (private.my_membership).
create or replace function private.my_membership_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.memberships m
  where m.user_id = (select auth.uid()) and m.company_id in (select private.my_member_company_ids());
$$;

-- My own employee records (private.is_own_employee).
create or replace function private.my_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.employees e join public.memberships m on m.id = e.membership_id
  where m.user_id = (select auth.uid()) and e.company_id in (select private.my_member_company_ids());
$$;

-- Whose time I may see (private.can_see_time_of): myself, my direct reports, everyone where I am an admin or
-- have support access.
create or replace function private.time_visible_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from private.my_employee_ids() id
  union
  select e.id from public.employees e where e.manager_id in (select private.my_employee_ids())
  union
  select e.id from public.employees e
  where e.company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids());
$$;

-- Whose leave I may see (private.can_see_leave_of): myself, my direct reports, everyone where I am an admin.
create or replace function private.leave_visible_employee_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from private.my_employee_ids() id
  union
  select e.id from public.employees e where e.manager_id in (select private.my_employee_ids())
  union
  select e.id from public.employees e where e.company_id in (select private.my_admin_company_ids());
$$;

-- Timesheets I approve (the approver branch of the time_entries policy).
create or replace function private.my_approver_timesheet_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.timesheets s where s.approver_id in (select private.my_membership_ids());
$$;

-- Payroll items I may see (private.item_visible): all where I am an admin; my own once the run is paid.
create or replace function private.visible_payroll_item_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select i.id from public.payroll_items i where i.company_id in (select private.my_admin_company_ids())
  union
  select i.id from public.payroll_items i join public.payroll_runs r on r.id = i.run_id
  where i.employee_id in (select private.my_employee_ids()) and r.status in ('paid', 'locked');
$$;

-------------------------------------------------------------------------------
-- Policies (same names, same meaning)
-------------------------------------------------------------------------------
drop policy time_entries_select on public.time_entries;
create policy time_entries_select on public.time_entries for select to authenticated
  using (employee_id in (select private.time_visible_employee_ids())
         or timesheet_id in (select private.my_approver_timesheet_ids()));
drop policy time_entries_insert on public.time_entries;
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (employee_id in (select private.my_employee_ids()));
drop policy time_entries_update on public.time_entries;
create policy time_entries_update on public.time_entries for update to authenticated
  using (employee_id in (select private.my_employee_ids())) with check (employee_id in (select private.my_employee_ids()));
drop policy time_entries_delete on public.time_entries;
create policy time_entries_delete on public.time_entries for delete to authenticated
  using (employee_id in (select private.my_employee_ids()));

drop policy timesheets_select on public.timesheets;
create policy timesheets_select on public.timesheets for select to authenticated
  using (employee_id in (select private.time_visible_employee_ids()) or approver_id in (select private.my_membership_ids()));

drop policy correction_requests_select on public.correction_requests;
create policy correction_requests_select on public.correction_requests for select to authenticated
  using (employee_id in (select private.time_visible_employee_ids()) or approver_id in (select private.my_membership_ids()));

drop policy absences_select on public.absences;
create policy absences_select on public.absences for select to authenticated
  using (employee_id in (select private.time_visible_employee_ids()));

drop policy attendance_days_select on public.attendance_days;
create policy attendance_days_select on public.attendance_days for select to authenticated
  using (employee_id in (select private.time_visible_employee_ids()));

drop policy attendance_punches_select on public.attendance_punches;
create policy attendance_punches_select on public.attendance_punches for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_employee_ids()));

drop policy punch_requests_select on public.punch_requests;
create policy punch_requests_select on public.punch_requests for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_employee_ids()));

drop policy leave_requests_select on public.leave_requests;
create policy leave_requests_select on public.leave_requests for select to authenticated
  using (employee_id in (select private.leave_visible_employee_ids()) or approver_id in (select private.my_membership_ids()));

drop policy leave_request_days_select on public.leave_request_days;
create policy leave_request_days_select on public.leave_request_days for select to authenticated
  using (employee_id in (select private.leave_visible_employee_ids()));

drop policy leave_ledger_select on public.leave_ledger;
create policy leave_ledger_select on public.leave_ledger for select to authenticated
  using (employee_id in (select private.leave_visible_employee_ids()));

drop policy payroll_items_select on public.payroll_items;
create policy payroll_items_select on public.payroll_items for select to authenticated
  using (id in (select private.visible_payroll_item_ids()));

drop policy payroll_lines_select on public.payroll_lines;
create policy payroll_lines_select on public.payroll_lines for select to authenticated
  using (item_id in (select private.visible_payroll_item_ids()));

drop policy audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using ((company_id is not null and company_id in (select private.my_admin_company_ids()))
         or (company_id is null and (select public.is_platform_admin())));

drop policy notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (company_id is null or company_id in (select private.my_member_company_ids())));
drop policy notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid()) and (company_id is null or company_id in (select private.my_member_company_ids())))
  with check (user_id = (select auth.uid()));

-------------------------------------------------------------------------------
-- Reports use the same sets.
-------------------------------------------------------------------------------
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
      and t.employee_id in (select private.time_visible_employee_ids())
    group by t.employee_id, p.id, p.code, p.name, c.name;
end;
$$;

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
    with visible as (select private.time_visible_employee_ids() as id),
    days as (
      select d.employee_id,
             count(*) filter (where d.status = 'present')::int as present,
             count(*) filter (where d.status = 'half_day')::int as half_day,
             count(*) filter (where d.status = 'short')::int as short,
             count(*) filter (where d.status = 'missing_punch')::int as missing_punch,
             count(*) filter (where d.status = 'no_punch')::int as no_punch,
             count(*) filter (where d.status = 'leave')::int as leave,
             sum(d.worked_minutes)::bigint as worked,
             count(*) filter (where d.is_exception and d.reviewed_at is null)::int as unreviewed
      from public.attendance_days d
      where d.company_id = p_company and d.date between p_from and p_to
      group by d.employee_id
    ),
    abs as (
      select a.employee_id, sum(a.fraction) as days from public.absences a
      where a.company_id = p_company and a.revoked_at is null and a.date between p_from and p_to
      group by a.employee_id
    )
    select e.id, coalesce(d.present, 0), coalesce(d.half_day, 0), coalesce(d.short, 0), coalesce(d.missing_punch, 0),
           coalesce(d.no_punch, 0), coalesce(d.leave, 0), coalesce(d.worked, 0), coalesce(a.days, 0), coalesce(d.unreviewed, 0)
    from public.employees e
    left join days d on d.employee_id = e.id
    left join abs a on a.employee_id = e.id
    where e.company_id = p_company and e.id in (select id from visible)
      and e.join_date <= p_to and (e.exit_date is null or e.exit_date >= p_from);
end;
$$;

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
  private.leave_visible_employee_ids(), private.my_approver_timesheet_ids(), private.visible_payroll_item_ids()
  to authenticated;
