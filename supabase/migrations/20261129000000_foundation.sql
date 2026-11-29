-- Module 00: Foundation.
-- No business tables. Shared plumbing that every later migration relies on.

-- Internal helpers live in `private`, which the API (PostgREST) does not expose.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to postgres, service_role;

-- Keep `updated_at` columns honest. Attach with:
--   create trigger set_updated_at before update on public.<table>
--     for each row execute function private.set_updated_at();
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Every table in `public` must have row-level security enabled.
-- This event trigger switches RLS on automatically for new tables, as a safety net.
-- The database test `rls_enabled.test.sql` still checks it explicitly.
create or replace function private.enable_rls_on_new_tables()
returns event_trigger
language plpgsql
set search_path = ''
as $$
declare
  obj record;
begin
  for obj in
    select * from pg_event_trigger_ddl_commands()
    where command_tag = 'CREATE TABLE' and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', obj.object_identity);
  end loop;
end;
$$;

drop event trigger if exists enable_rls_on_new_tables;
create event trigger enable_rls_on_new_tables
  on ddl_command_end
  when tag in ('CREATE TABLE')
  execute function private.enable_rls_on_new_tables();

-- Tables are not readable by anon/authenticated unless a migration grants it explicitly.
alter default privileges in schema public revoke all on tables from anon;
