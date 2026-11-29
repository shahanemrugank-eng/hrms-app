-- Fails if any table in `public` has row-level security disabled.
begin;
select plan(2);

select is_empty(
  $$
    select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
    order by 1
  $$,
  'every table in public has row-level security enabled'
);

-- The safety net works: a new table gets RLS without asking.
create table public.__rls_probe (id int);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.__rls_probe'::regclass),
  'new public tables get row-level security automatically'
);

select * from finish();
rollback;
