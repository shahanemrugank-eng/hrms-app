-- Local development seed. Runs after migrations on `supabase db reset`.
-- Never put real people's data here. Every password below is: Password123
--
--   super@hrms.local      platform super admin (two-step sign-in set up on first visit)
--   admin@acme.local      Acme admin (two-step sign-in set up on first visit)
--   manager@acme.local    Acme manager
--   member@acme.local     Acme member
--   admin@globex.local    Globex admin
--   member@globex.local   Globex member (also a member of Acme)

do $$
declare
  v_users text[][] := array[
    ['super@hrms.local',     'Sam Super'],
    ['admin@acme.local',     'Asha Admin'],
    ['manager@acme.local',   'Manoj Manager'],
    ['member@acme.local',    'Meera Member'],
    ['admin@globex.local',   'Gita Admin'],
    ['member@globex.local',  'Gopal Member']
  ];
  v_id uuid;
  i int;
  v_acme uuid;
  v_globex uuid;
begin
  for i in 1 .. array_length(v_users, 1) loop
    v_id := gen_random_uuid();
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token
    ) values (
      v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_users[i][1],
      extensions.crypt('Password123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_users[i][2]), now(), now(),
      '', '', '', '', '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email',
            jsonb_build_object('sub', v_id::text, 'email', v_users[i][1], 'email_verified', true), now(), now(), now());
  end loop;

  insert into public.companies (name, slug) values ('Acme Pvt Ltd', 'acme') returning id into v_acme;
  insert into public.companies (name, slug) values ('Globex India', 'globex') returning id into v_globex;

  insert into public.platform_admins (user_id) select id from public.profiles where email = 'super@hrms.local';

  insert into public.memberships (company_id, user_id, role)
  select v_acme, id, case email when 'admin@acme.local' then 'admin' when 'manager@acme.local' then 'manager' else 'member' end::public.member_role
  from public.profiles where email in ('admin@acme.local', 'manager@acme.local', 'member@acme.local', 'member@globex.local');

  insert into public.memberships (company_id, user_id, role)
  select v_globex, id, case email when 'admin@globex.local' then 'admin' else 'member' end::public.member_role
  from public.profiles where email in ('admin@globex.local', 'member@globex.local');

  insert into public.notifications (company_id, user_id, type, title, link)
  select v_acme, id, 'welcome', 'Welcome to HRMS', '/' from public.profiles where email like '%@acme.local';
end $$;
