-- Module 01: Platform and access.
-- Companies, people, memberships, invitations, support grants, audit log and notifications,
-- with row-level security that keeps every company's data to itself.
--
-- Access model
-- - A user's role in a company comes from an ACTIVE membership in an ACTIVE company.
-- - Admin powers (company admin and platform admin) require two-step sign-in (JWT aal = aal2).
--   Without it, an admin is treated as having no access at all; the app sends them to set up MFA.
-- - Platform admins read company data only through an active, unexpired support grant, and only read.
-- - "Trusted" = the service role or a direct database connection (migrations, scripts).

-------------------------------------------------------------------------------
-- Types
-------------------------------------------------------------------------------
create type public.company_status as enum ('active', 'suspended');
create type public.member_role as enum ('admin', 'manager', 'member');
create type public.membership_status as enum ('invited', 'active', 'inactive');

-------------------------------------------------------------------------------
-- Small private helpers
-------------------------------------------------------------------------------
grant usage on schema private to authenticated;

-- True for the service role and direct connections, false for API users (anon, authenticated).
-- Uses the `role` setting, which SECURITY DEFINER does not change, so it is safe inside definer functions.
create or replace function private.is_trusted()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('role', true), ''), 'none') not in ('authenticated', 'anon');
$$;

create or replace function private.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

create or replace function private.has_aal2()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  status public.company_status not null default 'active',
  timezone text not null default 'Asia/Kolkata' check (private.is_valid_timezone(timezone)),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  fallback_approver_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null default '' check (length(full_name) <= 120),
  email text not null,
  phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  role public.member_role not null default 'member',
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id),
  -- lets other tables reference "a membership of this same company"
  unique (id, company_id)
);
create index memberships_user_idx on public.memberships (user_id);

alter table public.companies
  add constraint companies_fallback_approver_fk
  foreign key (fallback_approver_id, id) references public.memberships (id, company_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.member_role not null default 'member',
  -- sha256 (hex) of the token in the link. The token itself is never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id),
  revoked_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '7 days')
);
create unique index invitations_one_open_per_email
  on public.invitations (company_id, email)
  where accepted_at is null and revoked_at is null;

create table public.support_grants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  granted_by uuid not null default auth.uid() references public.profiles (id),
  reason text not null check (length(trim(reason)) between 5 and 500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id),
  check (expires_at > created_at and expires_at <= created_at + interval '72 hours')
);
create index support_grants_company_idx on public.support_grants (company_id, expires_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  company_id uuid references public.companies (id) on delete restrict, -- null = platform event
  actor_id uuid references public.profiles (id),
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_company_idx on public.audit_log (company_id, created_at desc);
create index audit_log_platform_idx on public.audit_log (created_at desc) where company_id is null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  type text not null check (type ~ '^[a-z_]+(\.[a-z_]+)*$'),
  title text not null check (length(title) between 1 and 200),
  link text check (link is null or link ~ '^/([^/\\]|$)'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-------------------------------------------------------------------------------
-- Access helpers (used by policies and by later modules)
-------------------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_aal2()
     and exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

-- The caller's role in an active company, or null.
-- An admin without two-step sign-in gets null (no access) rather than a lesser role.
create or replace function public.my_role(p_company_id uuid)
returns public.member_role
language sql
stable
security definer
set search_path = ''
as $$
  select case when m.role = 'admin' and not private.has_aal2() then null else m.role end
  from public.memberships m
  join public.companies c on c.id = m.company_id
  where m.company_id = p_company_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
    and c.status = 'active';
$$;

create or replace function public.is_member(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role(p_company_id) is not null;
$$;

create or replace function public.is_company_admin(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role(p_company_id) is not distinct from 'admin';
$$;

-- Read-only support access for a platform admin, through an active grant.
create or replace function public.has_support_access(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_platform_admin()
     and exists (
       select 1 from public.support_grants g
       where g.company_id = p_company_id
         and g.revoked_at is null
         and g.expires_at > now()
     );
$$;

-- Can the caller read this company's data (member, or support access)?
create or replace function public.can_read_company(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member(p_company_id) or public.has_support_access(p_company_id);
$$;

create or replace function private.has_active_admin(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships
    where company_id = p_company_id and role = 'admin' and status = 'active'
  );
$$;

-- Profiles are visible to their owner and to admins (or support) of a company the person belongs to.
create or replace function private.can_read_profile(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = (select auth.uid())
      or exists (
        select 1 from public.memberships m
        where m.user_id = p_user_id
          and (public.is_company_admin(m.company_id) or public.has_support_access(m.company_id))
      );
$$;

-------------------------------------------------------------------------------
-- Audit
-------------------------------------------------------------------------------
-- Low-level writer, for use inside SQL functions (same transaction as the change).
create or replace function private.audit(
  p_company_id uuid,
  p_action text,
  p_entity text,
  p_entity_id text,
  p_before jsonb default null,
  p_after jsonb default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (company_id, actor_id, action, entity, entity_id, before, after)
  values (p_company_id, (select auth.uid()), p_action, p_entity, p_entity_id, p_before, p_after);
$$;

create or replace function private.mask(p_row jsonb, p_columns text[])
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  col text;
begin
  if p_row is null then return null; end if;
  foreach col in array coalesce(p_columns, '{}') loop
    if p_row ? col and p_row ->> col is not null then
      p_row := jsonb_set(p_row, array[col], to_jsonb('[masked]'::text));
    end if;
  end loop;
  return p_row;
end;
$$;

-- Row trigger: records every insert, update and delete of the table it is attached to.
-- Trigger arguments = column names to mask, e.g. execute function private.audit_row('token_hash').
-- Actions by a platform admin in a company they do not belong to are platform events (company_id null).
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_row jsonb;
  v_company uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_before := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_after := to_jsonb(new); end if;

  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return null; -- nothing changed
  end if;

  v_row := coalesce(v_after, v_before);
  v_company := case when tg_table_name = 'companies' then (v_row ->> 'id')::uuid
                    else (v_row ->> 'company_id')::uuid end;

  if v_company is not null
     and public.is_platform_admin()
     and not exists (
       select 1 from public.memberships m
       where m.company_id = v_company and m.user_id = (select auth.uid())
     ) then
    v_company := null;
  end if;

  insert into public.audit_log (company_id, actor_id, action, entity, entity_id, before, after)
  values (
    v_company,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'user_id'),
    private.mask(v_before, tg_argv),
    private.mask(v_after, tg_argv)
  );
  return null;
end;
$$;

-- The audit log is append-only for everyone, including the service role.
create or replace function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_immutable();

-- App-level events with no row change (e.g. "support.viewed"). Called by `audit()` in src/lib/audit.ts.
create or replace function public.record_audit_event(
  p_company_id uuid,
  p_action text,
  p_entity text,
  p_entity_id text default null,
  p_details jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_action !~ '^[a-z_]+(\.[a-z_]+)+$' then
    raise exception 'Invalid audit action' using errcode = '22023';
  end if;
  if p_company_id is null and not public.is_platform_admin() then
    raise exception 'Only platform admins record platform events' using errcode = '42501';
  end if;
  if p_company_id is not null and not public.can_read_company(p_company_id) then
    raise exception 'No access to this company' using errcode = '42501';
  end if;
  perform private.audit(p_company_id, p_action, p_entity, p_entity_id, null, p_details);
end;
$$;

-------------------------------------------------------------------------------
-- Guards
-------------------------------------------------------------------------------
create or replace function private.companies_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then return new; end if;

  if new.status is distinct from old.status and not public.is_platform_admin() then
    raise exception 'Only a platform admin can suspend or reactivate a company' using errcode = '42501';
  end if;

  if public.is_platform_admin() and not public.is_company_admin(old.id)
     and (new.timezone, new.settings, new.fallback_approver_id)
         is distinct from (old.timezone, old.settings, old.fallback_approver_id) then
    raise exception 'Platform admins can change only the name and status of a company' using errcode = '42501';
  end if;

  if new.fallback_approver_id is not null and not exists (
    select 1 from public.memberships m
    where m.id = new.fallback_approver_id and m.company_id = new.id and m.status = 'active'
  ) then
    raise exception 'Fallback approver must be an active member of this company' using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.memberships_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  return new;
end;
$$;

create or replace function private.invitations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked invitation cannot be restored' using errcode = '42501';
  end if;
  if old.accepted_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'An accepted invitation cannot be revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.support_grants_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.granted_by := coalesce((select auth.uid()), new.granted_by);
    return new;
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked grant cannot be restored' using errcode = '42501';
  end if;
  if new.revoked_at is not null and old.revoked_at is null then
    new.revoked_by := coalesce((select auth.uid()), new.revoked_by);
  end if;
  return new;
end;
$$;

create or replace function private.no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are never deleted', tg_table_name using errcode = '42501';
end;
$$;

-------------------------------------------------------------------------------
-- Profiles follow auth.users
-------------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-------------------------------------------------------------------------------
-- Triggers
-------------------------------------------------------------------------------
create trigger set_updated_at before update on public.companies
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();

create trigger guard before update on public.companies
  for each row execute function private.companies_guard();
create trigger guard before update or delete on public.memberships
  for each row execute function private.memberships_guard();
create trigger guard before update on public.invitations
  for each row execute function private.invitations_guard();
create trigger guard before insert or update on public.support_grants
  for each row execute function private.support_grants_guard();

create trigger no_delete before delete on public.companies for each row execute function private.no_delete();
create trigger no_delete before delete on public.profiles for each row execute function private.no_delete();
create trigger no_delete before delete on public.invitations for each row execute function private.no_delete();
create trigger no_delete before delete on public.support_grants for each row execute function private.no_delete();

create trigger audit after insert or update or delete on public.companies
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.platform_admins
  for each row execute function private.audit_row();
create trigger audit after insert or update on public.memberships
  for each row execute function private.audit_row();
create trigger audit after insert or update on public.invitations
  for each row execute function private.audit_row('token_hash');
create trigger audit after insert or update on public.support_grants
  for each row execute function private.audit_row();

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.support_grants enable row level security;
alter table public.audit_log enable row level security;
alter table public.notifications enable row level security;

-- companies
create policy companies_select on public.companies for select to authenticated
  using (public.can_read_company(id) or public.is_platform_admin());
create policy companies_insert on public.companies for insert to authenticated
  with check (public.is_platform_admin() and status = 'active');
create policy companies_update on public.companies for update to authenticated
  using (public.is_company_admin(id) or public.is_platform_admin())
  with check (public.is_company_admin(id) or public.is_platform_admin());

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (private.can_read_profile(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- platform_admins: you can see whether you are one, nothing more
create policy platform_admins_select on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- memberships
create policy memberships_select on public.memberships for select to authenticated
  using (
    (user_id = (select auth.uid()) and public.is_member(company_id))
    or public.is_company_admin(company_id)
    or public.has_support_access(company_id)
  );
create policy memberships_update on public.memberships for update to authenticated
  using (public.is_company_admin(company_id))
  with check (public.is_company_admin(company_id));

-- invitations
create policy invitations_select on public.invitations for select to authenticated
  using (
    public.is_company_admin(company_id)
    or (public.is_platform_admin() and invited_by = (select auth.uid()))
  );
create policy invitations_insert on public.invitations for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and (
      public.is_company_admin(company_id)
      or (
        public.is_platform_admin()
        and role = 'admin'
        and not private.has_active_admin(company_id)
        and exists (select 1 from public.companies c where c.id = company_id and c.status = 'active')
      )
    )
  );
create policy invitations_update on public.invitations for update to authenticated
  using (
    public.is_company_admin(company_id)
    or (public.is_platform_admin() and invited_by = (select auth.uid()))
  )
  with check (
    public.is_company_admin(company_id)
    or (public.is_platform_admin() and invited_by = (select auth.uid()))
  );

-- support_grants: company admins manage; platform admins see which grants exist
create policy support_grants_select on public.support_grants for select to authenticated
  using (public.is_company_admin(company_id) or public.is_platform_admin());
create policy support_grants_insert on public.support_grants for insert to authenticated
  with check (public.is_company_admin(company_id) and revoked_at is null);
create policy support_grants_update on public.support_grants for update to authenticated
  using (public.is_company_admin(company_id))
  with check (public.is_company_admin(company_id));

-- audit_log: read-only; company admins see their company, platform admins see platform events
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    (company_id is not null and public.is_company_admin(company_id))
    or (company_id is null and public.is_platform_admin())
  );

-- notifications: your own
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (company_id is null or public.is_member(company_id)));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid()) and (company_id is null or public.is_member(company_id)))
  with check (user_id = (select auth.uid()));

-------------------------------------------------------------------------------
-- Table privileges: nothing by default, then exactly what the policies need.
-- Column lists stop users changing columns they should not (ids, timestamps, emails).
-------------------------------------------------------------------------------
revoke all on public.companies, public.profiles, public.platform_admins, public.memberships,
  public.invitations, public.support_grants, public.audit_log, public.notifications
  from anon, authenticated;

grant select on public.companies, public.profiles, public.platform_admins, public.memberships,
  public.invitations, public.support_grants, public.audit_log, public.notifications
  to authenticated;

grant insert (name, slug, timezone, settings) on public.companies to authenticated;
grant update (name, timezone, settings, fallback_approver_id, status) on public.companies to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant update (role, status) on public.memberships to authenticated;
grant insert (company_id, email, role, token_hash, invited_by) on public.invitations to authenticated;
grant update (revoked_at) on public.invitations to authenticated;
grant insert (company_id, reason, expires_at) on public.support_grants to authenticated;
grant update (revoked_at) on public.support_grants to authenticated;
grant update (read_at) on public.notifications to authenticated;

-------------------------------------------------------------------------------
-- RPC functions for flows that span tables
-------------------------------------------------------------------------------

-- Companies the caller belongs to (active memberships), including suspended ones so the UI can explain.
create or replace function public.my_companies()
returns table (
  company_id uuid,
  name text,
  slug text,
  company_status public.company_status,
  timezone text,
  role public.member_role
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.slug, c.status, c.timezone, m.role
  from public.memberships m
  join public.companies c on c.id = m.company_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
  order by c.name;
$$;

-- What an invitation link is for. Safe to call before signing in: it needs the secret token.
create or replace function public.get_invitation(p_token text)
returns table (
  company_name text,
  email text,
  role public.member_role,
  state text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name, i.email, i.role,
         case
           when i.revoked_at is not null then 'revoked'
           when i.accepted_at is not null then 'used'
           when i.expires_at <= now() then 'expired'
           when c.status <> 'active' then 'company_suspended'
           else 'valid'
         end
  from public.invitations i
  join public.companies c on c.id = i.company_id
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Accept an invitation as the signed-in user. Single use; the email must match.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_inv public.invitations;
begin
  if v_uid is null then
    raise exception 'Sign in to accept this invitation' using errcode = '42501';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_uid;

  select * into v_inv from public.invitations
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  for update;

  if not found or v_inv.revoked_at is not null then
    raise exception 'This invitation is not valid' using errcode = 'P0001', hint = 'invalid';
  elsif v_inv.accepted_at is not null then
    raise exception 'This invitation has already been used' using errcode = 'P0001', hint = 'used';
  elsif v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = 'P0001', hint = 'expired';
  elsif v_email is distinct from v_inv.email then
    raise exception 'This invitation is for a different email address' using errcode = 'P0001', hint = 'email';
  elsif not exists (select 1 from public.companies where id = v_inv.company_id and status = 'active') then
    raise exception 'This company is suspended' using errcode = 'P0001', hint = 'suspended';
  end if;

  insert into public.memberships (company_id, user_id, role, status)
  values (v_inv.company_id, v_uid, v_inv.role, 'active')
  on conflict (company_id, user_id) do update set role = excluded.role, status = 'active';

  update public.invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;

  return v_inv.company_id;
end;
$$;

-- Platform console: companies with user counts. Counts only; no company data.
create or replace function public.platform_company_overview()
returns table (
  id uuid,
  name text,
  slug text,
  status public.company_status,
  created_at timestamptz,
  active_users bigint,
  active_admins bigint,
  open_invitations bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform admins only' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.slug, c.status, c.created_at,
           (select count(*) from public.memberships m where m.company_id = c.id and m.status = 'active'),
           (select count(*) from public.memberships m
              where m.company_id = c.id and m.status = 'active' and m.role = 'admin'),
           (select count(*) from public.invitations i
              where i.company_id = c.id and i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
    from public.companies c
    order by c.name;
end;
$$;

-- In-app notification, written inside SQL flows. The app uses notify() in src/lib/notify.ts.
create or replace function private.notify(
  p_company_id uuid,
  p_user_id uuid,
  p_type text,
  p_title text,
  p_link text default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (company_id, user_id, type, title, link)
  values (p_company_id, p_user_id, p_type, p_title, p_link)
  returning id;
$$;

-------------------------------------------------------------------------------
-- Function privileges
-------------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to service_role;
grant execute on function
  private.is_trusted(), private.has_aal2(), private.is_valid_timezone(text),
  private.has_active_admin(uuid), private.can_read_profile(uuid)
  to authenticated;

revoke execute on function
  public.is_platform_admin(), public.my_role(uuid), public.is_member(uuid), public.is_company_admin(uuid),
  public.has_support_access(uuid), public.can_read_company(uuid),
  public.record_audit_event(uuid, text, text, text, jsonb),
  public.my_companies(), public.get_invitation(text), public.accept_invitation(text),
  public.platform_company_overview()
  from public, anon;

grant execute on function
  public.is_platform_admin(), public.my_role(uuid), public.is_member(uuid), public.is_company_admin(uuid),
  public.has_support_access(uuid), public.can_read_company(uuid),
  public.record_audit_event(uuid, text, text, text, jsonb),
  public.my_companies(), public.get_invitation(text), public.accept_invitation(text),
  public.platform_company_overview()
  to authenticated;

grant execute on function public.get_invitation(text) to anon;
