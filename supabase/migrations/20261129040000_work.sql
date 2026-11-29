-- Module 04: Work assignment and tracking.
-- Projects, members, tasks, comments and attachments. Simple on purpose: no Gantt, sprints or dependencies.
--
-- Access
-- - Admins manage every project. Managers create projects and manage those they own. Only admins move ownership.
-- - Project members (and the owner, and admins) see the project, its tasks, comments and attachments.
-- - The owner or an admin creates tasks and sets assignee, due date and estimate.
-- - The assignee changes status (and the blocked reason). Members comment as themselves.
-- - Closed projects take no new tasks (module 05: no new time either). Tasks are archived, never deleted.

create type public.project_status as enum ('active', 'on_hold', 'closed');
create type public.task_status as enum ('todo', 'in_progress', 'in_review', 'done', 'blocked');
create type public.task_priority as enum ('low', 'medium', 'high');

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 120),
  code text not null check (code ~ '^[A-Z][A-Z0-9]{1,9}$'),
  description text check (description is null or length(description) <= 5000),
  owner_id uuid not null,
  status public.project_status not null default 'active',
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  unique (id, company_id),
  foreign key (owner_id, company_id) references public.employees (id, company_id)
);
create unique index projects_code_uniq on public.projects (company_id, code);

create table public.project_members (
  project_id uuid not null,
  company_id uuid not null,
  employee_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (project_id, employee_id),
  foreign key (project_id, company_id) references public.projects (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);
create index project_members_employee_idx on public.project_members (employee_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  project_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 10000),
  assignee_id uuid,
  created_by uuid,
  status public.task_status not null default 'todo',
  blocked_reason text check (blocked_reason is null or length(blocked_reason) <= 500),
  priority public.task_priority not null default 'medium',
  due_date date,
  estimate_minutes int check (estimate_minutes is null or (estimate_minutes > 0 and estimate_minutes <= 100000)),
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (project_id, company_id) references public.projects (id, company_id),
  foreign key (assignee_id, company_id) references public.employees (id, company_id),
  foreign key (created_by, company_id) references public.employees (id, company_id),
  check (status <> 'blocked' or length(trim(coalesce(blocked_reason, ''))) > 0),
  check ((status = 'done') = (completed_at is not null))
);
create index tasks_project_idx on public.tasks (project_id, status);
create index tasks_assignee_idx on public.tasks (assignee_id, due_date) where archived_at is null;

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  author_id uuid not null,
  body text not null check (length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (task_id, company_id) references public.tasks (id, company_id),
  foreign key (author_id, company_id) references public.employees (id, company_id)
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  task_id uuid not null,
  storage_path text not null unique,
  name text not null check (length(trim(name)) between 1 and 200),
  size bigint not null check (size > 0 and size <= 10485760),
  content_type text not null check (content_type in (
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  )),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (task_id, company_id) references public.tasks (id, company_id),
  foreign key (uploaded_by, company_id) references public.employees (id, company_id),
  check (storage_path like company_id::text || '/' || task_id::text || '/%')
);
create index task_attachments_task_idx on public.task_attachments (task_id);

-------------------------------------------------------------------------------
-- Access helpers
-------------------------------------------------------------------------------
-- Admin of the company, or the project's owner.
create or replace function public.can_manage_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project
      and (public.is_company_admin(p.company_id)
           or (p.owner_id = public.my_employee_id(p.company_id)))
  );
$$;

-- Can the caller see this project (member, owner, admin, or read-only support)?
create or replace function public.can_see_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_manage_project(p_project)
      or exists (
        select 1 from public.project_members pm
        where pm.project_id = p_project and pm.employee_id = public.my_employee_id(pm.company_id)
      )
      or exists (select 1 from public.projects p where p.id = p_project and public.has_support_access(p.company_id));
$$;

create or replace function private.task_project(p_task uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select project_id from public.tasks where id = p_task;
$$;

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------
create or replace function private.projects_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then return new; end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id and not public.is_company_admin(old.company_id) then
    raise exception 'Only an admin can change a project''s owner' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.code is distinct from old.code then
    raise exception 'A project code cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- The owner is always a member.
create or replace function private.projects_owner_is_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.project_members (project_id, company_id, employee_id)
  values (new.id, new.company_id, new.owner_id)
  on conflict do nothing;
  return null;
end;
$$;

create or replace function private.project_members_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.projects p where p.id = old.project_id and p.owner_id = old.employee_id) then
      raise exception 'The owner cannot leave their project' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.tasks t
      where t.project_id = old.project_id and t.assignee_id = old.employee_id
        and t.status <> 'done' and t.archived_at is null
    ) then
      raise exception 'Reassign this person''s open tasks first' using errcode = '23514', hint = 'has_open_tasks';
    end if;
    return old;
  end if;
  return new;
end;
$$;

-- Who may change which task fields, and the status rules.
create or replace function private.tasks_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager boolean := private.is_trusted() or public.can_manage_project(new.project_id);
  v_me uuid := public.my_employee_id(new.company_id);
  v_status public.project_status;
begin
  if tg_op = 'INSERT' then
    select status into v_status from public.projects where id = new.project_id;
    if v_status = 'closed' then
      raise exception 'This project is closed' using errcode = '23514', hint = 'project_closed';
    end if;
    if not v_manager then
      raise exception 'Only the project owner or an admin creates tasks' using errcode = '42501';
    end if;
    new.created_by := coalesce(new.created_by, v_me);
  else
    if new.project_id <> old.project_id or new.company_id <> old.company_id then
      raise exception 'A task cannot move to another project' using errcode = '42501';
    end if;
    if not v_manager then
      -- The assignee may change status and the blocked reason; nobody else may change anything.
      if old.assignee_id is distinct from v_me or v_me is null then
        raise exception 'Only the assignee can update this task' using errcode = '42501';
      end if;
      if (to_jsonb(new) - 'status' - 'blocked_reason' - 'completed_at' - 'updated_at')
         is distinct from (to_jsonb(old) - 'status' - 'blocked_reason' - 'completed_at' - 'updated_at') then
        raise exception 'Only the project owner or an admin can change the assignee, dates or estimate' using errcode = '42501';
      end if;
    end if;
  end if;

  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) and not exists (
    select 1 from public.project_members pm where pm.project_id = new.project_id and pm.employee_id = new.assignee_id
  ) then
    raise exception 'The assignee must be a member of the project' using errcode = '23514';
  end if;

  -- Done sets completed_at; reopening clears it. Leaving "blocked" clears the reason.
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  if new.status <> 'blocked' then
    new.blocked_reason := null;
  end if;
  return new;
end;
$$;

create or replace function private.task_children_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.my_employee_id(new.company_id);
begin
  if private.is_trusted() then return new; end if;
  -- (JSON access: PL/pgSQL would fail on NEW.<field> for the table that lacks it.)
  if (to_jsonb(new) ->> case tg_table_name when 'task_comments' then 'author_id' else 'uploaded_by' end)::uuid
     is distinct from v_me then
    raise exception 'You can only comment or upload as yourself' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger set_updated_at before update on public.projects for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.tasks for each row execute function private.set_updated_at();
create trigger guard before insert or update on public.projects for each row execute function private.projects_guard();
create trigger owner_is_member after insert or update of owner_id on public.projects
  for each row execute function private.projects_owner_is_member();
create trigger guard before delete on public.project_members for each row execute function private.project_members_guard();
create trigger guard before insert or update on public.tasks for each row execute function private.tasks_guard();
create trigger guard before insert on public.task_comments for each row execute function private.task_children_guard();
create trigger guard before insert on public.task_attachments for each row execute function private.task_children_guard();
create trigger no_delete before delete on public.projects for each row execute function private.no_delete();
create trigger no_delete before delete on public.tasks for each row execute function private.no_delete();
create trigger no_delete before delete on public.task_comments for each row execute function private.no_delete();
create trigger no_delete before delete on public.task_attachments for each row execute function private.no_delete();

create trigger audit after insert or update on public.projects for each row execute function private.audit_row();
create trigger audit after insert or delete on public.project_members for each row execute function private.audit_row();
create trigger audit after insert or update on public.tasks for each row execute function private.audit_row();

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_attachments enable row level security;

-- Admin/owner are judged from the row's own columns (not by looking the project up), so INSERT ... RETURNING
-- works: functions in a policy cannot yet see a row inserted by the same statement.
create policy projects_select on public.projects for select to authenticated
  using (
    public.is_company_admin(company_id)
    or owner_id = public.my_employee_id(company_id)
    or public.has_support_access(company_id)
    or public.can_see_project(id)
  );
create policy projects_insert on public.projects for insert to authenticated
  with check (
    public.is_company_admin(company_id)
    or (public.my_role(company_id) = 'manager' and owner_id = public.my_employee_id(company_id))
  );
create policy projects_update on public.projects for update to authenticated
  using (public.is_company_admin(company_id) or owner_id = public.my_employee_id(company_id))
  with check (public.is_company_admin(company_id) or owner_id = public.my_employee_id(company_id));

create policy project_members_select on public.project_members for select to authenticated
  using (public.can_see_project(project_id));
create policy project_members_insert on public.project_members for insert to authenticated
  with check (public.can_manage_project(project_id));
create policy project_members_delete on public.project_members for delete to authenticated
  using (public.can_manage_project(project_id));

create policy tasks_select on public.tasks for select to authenticated using (public.can_see_project(project_id));
create policy tasks_insert on public.tasks for insert to authenticated with check (public.can_manage_project(project_id));
create policy tasks_update on public.tasks for update to authenticated
  using (public.can_see_project(project_id) and public.is_member(company_id))
  with check (public.can_see_project(project_id) and public.is_member(company_id));

create policy task_comments_select on public.task_comments for select to authenticated
  using (public.can_see_project(private.task_project(task_id)));
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (public.is_member(company_id) and public.can_see_project(private.task_project(task_id)));

create policy task_attachments_select on public.task_attachments for select to authenticated
  using (public.can_see_project(private.task_project(task_id)));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (public.is_member(company_id) and public.can_see_project(private.task_project(task_id)));
create policy task_attachments_update on public.task_attachments for update to authenticated
  using (public.can_manage_project(private.task_project(task_id)) or uploaded_by = public.my_employee_id(company_id))
  with check (public.can_manage_project(private.task_project(task_id)) or uploaded_by = public.my_employee_id(company_id));

revoke all on public.projects, public.project_members, public.tasks, public.task_comments, public.task_attachments
  from anon, authenticated;
grant select on public.projects, public.project_members, public.tasks, public.task_comments, public.task_attachments
  to authenticated;
grant insert (company_id, name, code, description, owner_id, status, start_date, end_date),
      update (name, description, owner_id, status, start_date, end_date)
  on public.projects to authenticated;
grant insert (project_id, company_id, employee_id), delete on public.project_members to authenticated;
grant insert (company_id, project_id, title, description, assignee_id, status, priority, due_date, estimate_minutes),
      update (title, description, assignee_id, status, blocked_reason, priority, due_date, estimate_minutes, archived_at)
  on public.tasks to authenticated;
grant insert (company_id, task_id, author_id, body) on public.task_comments to authenticated;
grant insert (company_id, task_id, storage_path, name, size, content_type, uploaded_by), update (archived_at)
  on public.task_attachments to authenticated;

-------------------------------------------------------------------------------
-- RPC: my tasks are plain selects; workload for managers
-------------------------------------------------------------------------------
-- Open tasks and estimated hours per person, across the projects the caller manages (admins: all).
create or replace function public.team_workload(p_company uuid)
returns table (employee_id uuid, full_name text, open_tasks bigint, overdue_tasks bigint, estimate_minutes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_member(p_company) and not public.has_support_access(p_company) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  return query
    select e.id, p.full_name,
           count(t.id),
           count(t.id) filter (where t.due_date < private.company_today(p_company)),
           coalesce(sum(t.estimate_minutes), 0)::bigint
    from public.tasks t
    join public.employees e on e.id = t.assignee_id
    join public.memberships m on m.id = e.membership_id
    join public.profiles p on p.id = m.user_id
    where t.company_id = p_company and t.status <> 'done' and t.archived_at is null
      and public.can_manage_project(t.project_id)
    group by e.id, p.full_name
    order by sum(t.estimate_minutes) desc nulls last, p.full_name;
end;
$$;

-- Nightly: remind assignees in-app the day before a task is due (once per task and day).
create or replace function private.run_task_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select t.id, t.company_id, t.title, m.user_id
    from public.tasks t
    join public.projects pr on pr.id = t.project_id
    join public.companies c on c.id = t.company_id and c.status = 'active'
    join public.employees e on e.id = t.assignee_id
    join public.memberships m on m.id = e.membership_id and m.status = 'active'
    where t.status <> 'done' and t.archived_at is null and pr.status <> 'closed'
      and t.due_date = private.company_today(t.company_id) + 1
  loop
    continue when exists (
      select 1 from public.notifications n
      where n.user_id = r.user_id and n.type = 'task.due_soon' and n.link = '/work/tasks/' || r.id
        and n.created_at > now() - interval '20 hours'
    );
    perform private.notify(r.company_id, r.user_id, 'task.due_soon', left('Due tomorrow: ' || r.title, 200), '/work/tasks/' || r.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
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
  private.can_see_leave_of(uuid), private.my_membership(uuid), private.task_project(uuid)
  to authenticated;

revoke execute on function public.can_manage_project(uuid), public.can_see_project(uuid), public.team_workload(uuid)
  from public, anon;
grant execute on function public.can_manage_project(uuid), public.can_see_project(uuid), public.team_workload(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;

-- 19:05 UTC = 00:35 India time, just after the leave job.
select cron.unschedule(jobid) from cron.job where jobname = 'hrms-task-reminders';
select cron.schedule('hrms-task-reminders', '5 19 * * *', 'select private.run_task_reminders()');
