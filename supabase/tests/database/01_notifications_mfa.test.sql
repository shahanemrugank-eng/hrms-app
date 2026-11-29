-- Notifications are private to their owner. Admin powers need two-step sign-in.
begin;
\ir ../helpers/setup.psql
select plan(9);

select tests.login('a_member');
select is((select count(*) from public.notifications)::int, 1, 'a user reads only their own notifications');
update public.notifications set read_at = now();
select ok((select read_at is not null from public.notifications limit 1), 'a user can mark their notification read');
select throws_ok($$ update public.notifications set title = 'changed' $$, '42501', null,
  'a user cannot change notification content');

select tests.login('a_admin');
select is((select count(*) from public.notifications)::int, 0, 'admins cannot read other people''s notifications');

-- Two-step sign-in.
select tests.login('a_admin', 'aal1');
select is(public.my_role(tests.id('a')), null, 'an admin without two-step sign-in has no role');
select is((select count(*) from public.memberships)::int, 0, 'an admin without two-step sign-in reads nothing');
select tests.login('a_member', 'aal1');
select is(public.my_role(tests.id('a'))::text, 'member', 'members do not need two-step sign-in');
select tests.login('platform', 'aal1');
select ok(not public.is_platform_admin(), 'a platform admin without two-step sign-in is not a platform admin');
select tests.login('platform', 'aal2');
select ok(public.is_platform_admin(), 'a platform admin with two-step sign-in is');

select * from finish();
rollback;
