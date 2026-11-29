-- Invitations are single use, expire in 7 days, and only admins send them.
begin;
\ir ../helpers/setup.psql
select plan(15);

select tests.logout();
insert into public.invitations (company_id, email, role, token_hash, invited_by) values
  (tests.id('a'), 'invitee@test.local', 'manager', tests.token_hash('good'), tests.id('a_admin')),
  (tests.id('a'), 'other@test.local', 'member', tests.token_hash('wrong-email'), tests.id('a_admin'));
insert into public.invitations (company_id, email, role, token_hash, invited_by, created_at, expires_at) values
  (tests.id('b'), 'invitee@test.local', 'member', tests.token_hash('old'), tests.id('b_admin'),
   now() - interval '8 days', now() - interval '1 day');

select throws_ok(
  $$ insert into public.invitations (company_id, email, token_hash, expires_at)
     values (tests.id('a'), 'x@test.local', tests.token_hash('x'), now() + interval '8 days') $$,
  '23514', null, 'an invitation cannot last longer than 7 days');

set local role anon;
select is((select state from public.get_invitation('good')), 'valid', 'anyone holding the link can preview it');
select is_empty($$ select * from public.get_invitation('nonsense') $$, 'an unknown token shows nothing');

select tests.login('invitee', 'aal1');
select throws_ok($$ select public.accept_invitation('old') $$, 'P0001', 'This invitation has expired',
  'an expired invitation fails');
select throws_ok($$ select public.accept_invitation('wrong-email') $$, 'P0001',
  'This invitation is for a different email address', 'an invitation for someone else fails');
select is(public.accept_invitation('good'), tests.id('a'), 'a valid invitation is accepted');
select is(public.my_role(tests.id('a'))::text, 'manager', 'the invitee becomes a manager of A');
select throws_ok($$ select public.accept_invitation('good') $$, 'P0001', 'This invitation has already been used',
  'a reused invitation fails');

-- Who may invite.
select tests.login('a_member');
select throws_ok(
  $$ insert into public.invitations (company_id, email, role, token_hash, invited_by)
     values (tests.id('a'), 'm@test.local', 'admin', tests.token_hash('m'), tests.id('a_member')) $$,
  '42501', null, 'a member cannot invite');
select tests.login('a_admin');
select lives_ok(
  $$ insert into public.invitations (company_id, email, role, token_hash, invited_by)
     values (tests.id('a'), 'n@test.local', 'member', tests.token_hash('n'), tests.id('a_admin')) $$,
  'an admin can invite');
select lives_ok(
  $$ update public.invitations set revoked_at = now() where token_hash = tests.token_hash('n') $$,
  'an admin can revoke an invitation');
select tests.login('invitee');
select throws_ok($$ select public.accept_invitation('n') $$, 'P0001', 'This invitation is not valid',
  'a revoked invitation fails');

-- Platform admin invites the first admin only.
select tests.logout();
insert into public.companies (name, slug) values ('Initech', 'initech');
insert into tests.ids select 'c', id from public.companies where slug = 'initech';
select tests.login('platform');
select lives_ok(
  $$ insert into public.invitations (company_id, email, role, token_hash, invited_by)
     values (tests.id('c'), 'boss@test.local', 'admin', tests.token_hash('c1'), tests.id('platform')) $$,
  'a platform admin can invite the first admin of a new company');
select throws_ok(
  $$ insert into public.invitations (company_id, email, role, token_hash, invited_by)
     values (tests.id('a'), 'sneaky@test.local', 'admin', tests.token_hash('c2'), tests.id('platform')) $$,
  '42501', null, 'a platform admin cannot add admins to a company that has one');

select tests.logout();
select ok(
  (select after ->> 'token_hash' from public.audit_log
   where action = 'invitations.insert' and entity_id = (select id::text from public.invitations where token_hash = tests.token_hash('c1'))
  ) = '[masked]',
  'the token hash is masked in the audit log');

select * from finish();
rollback;
