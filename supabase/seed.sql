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

-- Module 02: people and calendar (Acme).
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  v_eng uuid;
  v_ops uuid;
  v_alt uuid;
  e_admin uuid;
  e_manager uuid;
begin
  insert into public.departments (company_id, name) values (v_acme, 'Engineering') returning id into v_eng;
  insert into public.departments (company_id, name) values (v_acme, 'Operations') returning id into v_ops;
  insert into public.work_weeks (company_id, name, weekly_offs, hours_per_day)
  values (v_acme, 'Alternate Saturdays', '{"0": "all", "6": [2, 4]}', 8.5) returning id into v_alt;

  insert into public.employees (company_id, membership_id, code, department_id, designation, work_state, join_date)
  select v_acme, m.id, 'AC001', v_ops, 'Head of People', 'MH', '2023-04-01'
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = v_acme and p.email = 'admin@acme.local' returning id into e_admin;

  insert into public.employees (company_id, membership_id, code, department_id, designation, manager_id, work_state, join_date)
  select v_acme, m.id, 'AC002', v_eng, 'Engineering Manager', e_admin, 'MH', '2024-01-15'
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = v_acme and p.email = 'manager@acme.local' returning id into e_manager;

  insert into public.employees (company_id, membership_id, code, department_id, designation, manager_id, work_week_id, work_state, join_date)
  select v_acme, m.id, 'AC003', v_eng, 'Software Engineer', e_manager, v_alt, 'KA', '2025-06-02'
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = v_acme and p.email = 'member@acme.local';

  insert into public.employees (company_id, membership_id, code, department_id, designation, manager_id, work_state, join_date)
  select v_acme, m.id, 'AC004', v_ops, 'Operations Associate', e_admin, 'MH', '2025-09-01'
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.company_id = v_acme and p.email = 'member@globex.local';

  insert into public.holidays (company_id, date, name, state) values
    (v_acme, '2026-01-26', 'Republic Day', null),
    (v_acme, '2026-03-04', 'Holi', null),
    (v_acme, '2026-05-01', 'Maharashtra Day', 'MH'),
    (v_acme, '2026-08-15', 'Independence Day', null),
    (v_acme, '2026-10-02', 'Gandhi Jayanti', null),
    (v_acme, '2026-11-01', 'Karnataka Rajyotsava', 'KA'),
    (v_acme, '2026-11-08', 'Diwali', null),
    (v_acme, '2026-12-25', 'Christmas', null);

  insert into public.announcements (company_id, title, body, published_at)
  values (v_acme, 'Welcome to the new HR system', E'Leave, people and documents now live here.\nAsk the People team if anything looks wrong.', now());
end $$;

-- Module 03: leave (Acme). Types, credits up to today, and a few requests.
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  v_member uuid := (select e.id from public.employees e where e.code = 'AC003' and e.company_id = v_acme);
  v_ops uuid := (select e.id from public.employees e where e.code = 'AC004' and e.company_id = v_acme);
  v_cl uuid;
  v_el uuid;
  v_mgr_membership uuid := (select e.membership_id from public.employees e where e.code = 'AC002' and e.company_id = v_acme);
  v_admin_membership uuid := (select e.membership_id from public.employees e where e.code = 'AC001' and e.company_id = v_acme);
  r uuid;
begin
  insert into public.leave_types (company_id, name, code, paid, annual_quota, accrual, carry_forward_max, allow_half_day)
  values (v_acme, 'Casual leave', 'CL', true, 12, 'yearly', 0, true) returning id into v_cl;
  insert into public.leave_types (company_id, name, code, paid, annual_quota, accrual, carry_forward_max, allow_half_day)
  values (v_acme, 'Earned leave', 'EL', true, 18, 'monthly', 30, true) returning id into v_el;
  insert into public.leave_types (company_id, name, code, paid, annual_quota, accrual, allow_half_day, allow_negative)
  values (v_acme, 'Sick leave', 'SL', true, 8, 'yearly', false, true);
  insert into public.leave_types (company_id, name, code, paid, annual_quota, accrual)
  values (v_acme, 'Leave without pay', 'LWP', false, 0, 'yearly');

  perform public.run_leave_accrual(v_acme, null);

  -- An approved past request (with its debit) and a pending one for the manager to approve.
  insert into public.leave_requests (company_id, employee_id, leave_type_id, from_date, to_date, days, reason, status, approver_id, decided_at, decided_by)
  values (v_acme, v_member, v_cl, current_date - 20, current_date - 20, 1, 'Personal work', 'approved', v_mgr_membership, now(), v_mgr_membership)
  returning id into r;
  insert into public.leave_request_days (request_id, company_id, employee_id, date, fraction, leave_year)
  values (r, v_acme, v_member, current_date - 20, 1, private.leave_year_of(v_acme, current_date - 20));
  insert into public.leave_ledger (company_id, employee_id, leave_type_id, leave_year, delta, kind, request_id)
  values (v_acme, v_member, v_cl, private.leave_year_of(v_acme, current_date - 20), -1, 'debit', r);

  insert into public.leave_requests (company_id, employee_id, leave_type_id, from_date, to_date, days, reason, status, approver_id)
  values (v_acme, v_ops, v_el, current_date + 14, current_date + 14, 1, 'Wedding in the family', 'submitted', v_admin_membership)
  returning id into r;
  insert into public.leave_request_days (request_id, company_id, employee_id, date, fraction, leave_year)
  values (r, v_acme, v_ops, current_date + 14, 1, private.leave_year_of(v_acme, current_date + 14));
end $$;

-- Module 04: work (Acme). A project owned by the manager with a few tasks.
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  v_mgr uuid := (select id from public.employees where code = 'AC002' and company_id = v_acme);
  v_dev uuid := (select id from public.employees where code = 'AC003' and company_id = v_acme);
  p uuid;
begin
  insert into public.projects (company_id, name, code, description, owner_id, start_date)
  values (v_acme, 'Customer portal', 'PORTAL', 'The new self-service portal for customers.', v_mgr, current_date - 30)
  returning id into p;
  insert into public.project_members (project_id, company_id, employee_id) values (p, v_acme, v_dev);
  insert into public.tasks (company_id, project_id, title, assignee_id, created_by, status, blocked_reason, priority, due_date, estimate_minutes) values
    (v_acme, p, 'Design the sign-in page', v_dev, v_mgr, 'done', null, 'high', current_date - 10, 480),
    (v_acme, p, 'Build the order history view', v_dev, v_mgr, 'in_progress', null, 'high', current_date + 3, 960),
    (v_acme, p, 'Write API docs', v_dev, v_mgr, 'todo', null, 'medium', current_date - 2, 240),
    (v_acme, p, 'Pick an email provider', v_mgr, v_mgr, 'blocked', 'Waiting for a quote', 'low', current_date + 10, 120);
end $$;

-- Module 05: time (Acme). Last week approved for the engineer; this week in progress.
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  v_dev uuid := (select id from public.employees where code = 'AC003' and company_id = v_acme);
  v_mgr_m uuid := (select membership_id from public.employees where code = 'AC002' and company_id = v_acme);
  v_task uuid := (select id from public.tasks where title = 'Build the order history view');
  v_meet uuid := (select id from public.time_categories where company_id = v_acme and name = 'Meeting');
  v_last date := (current_date - (extract(isodow from current_date)::int - 1)) - 7;
  ts uuid;
  d int;
begin
  insert into public.timesheets (company_id, employee_id, week_start, status, approver_id, submitted_at, decided_at, decided_by)
  values (v_acme, v_dev, v_last, 'approved', v_mgr_m, now() - interval '3 days', now() - interval '2 days', v_mgr_m)
  returning id into ts;
  for d in 0..4 loop
    insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, task_id, minutes)
    values (v_acme, ts, v_dev, v_last + d, v_task, 420);
    insert into public.time_entries (company_id, timesheet_id, employee_id, work_date, category_id, minutes)
    values (v_acme, ts, v_dev, v_last + d, v_meet, 60);
  end loop;
end $$;

-- Module 05b: attendance (Acme uses punches). Device ACME-GATE-1, local-only secret "hrd_local_demo_secret"
-- (for `pnpm attendance:simulate`). Pins 101-104 = AC001-AC004; AC004 forgot to punch out last Tuesday, and
-- pin 999 is unknown.
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  v_dev uuid;
  v_rows jsonb := '[]';
  v_day date;
  e record;
begin
  update public.attendance_settings set attendance_mode = 'punches' where company_id = v_acme;
  insert into public.attendance_devices (company_id, name, serial_number, location, vendor)
  values (v_acme, 'Front gate', 'ACME-GATE-1', 'Pune office', 'Generic') returning id into v_dev;
  insert into private.attendance_device_secrets (device_id, secret_hash)
  values (v_dev, encode(sha256('hrd_local_demo_secret'::bytea), 'hex'));
  insert into public.import_templates (company_id, name, file_type, column_mapping, date_format)
  values (v_acme, 'Gate export (CSV)', 'csv',
          '{"layout": "punch", "pin": "Emp Code", "datetime": "Punch Time", "direction": "Status"}', 'DD/MM/YYYY');
  for e in select id, code from public.employees where company_id = v_acme loop
    insert into public.device_user_map (company_id, device_pin, employee_id)
    values (v_acme, '10' || right(e.code, 1), e.id);
  end loop;
  for v_day in select d::date from generate_series(current_date - 14, current_date - 1, interval '1 day') d
               where extract(isodow from d) < 6 loop
    for e in select code from public.employees where company_id = v_acme loop
      v_rows := v_rows || jsonb_build_object('pin', '10' || right(e.code, 1), 'time', v_day || 'T09:0' || right(e.code, 1) || ':00', 'direction', 'in');
      continue when e.code = 'AC004' and extract(isodow from v_day) = 2;
      v_rows := v_rows || jsonb_build_object('pin', '10' || right(e.code, 1),
        'time', v_day || case when e.code = 'AC003' and extract(isodow from v_day) = 5 then 'T13:30:00' else 'T18:1' || right(e.code, 1) || ':00' end,
        'direction', 'out');
    end loop;
    v_rows := v_rows || jsonb_build_object('pin', '999', 'time', v_day || 'T10:00:00', 'direction', 'in');
  end loop;
  perform private.process_punches(v_acme, v_dev, null, 'device', v_rows, true);
  for e in select id from public.employees where company_id = v_acme loop
    perform private.rebuild_attendance(e.id, current_date - 14, current_date - 1);
  end loop;
end $$;

-- Module 06: payroll (Acme). Salaries for everyone from their joining date; AC003 gets a raise from this month.
-- Bank details are not seeded (they are encrypted with your local key): a payroll shows them as blockers until an
-- admin adds them under People. Statutory rules are seeded by the migration and are unverified.
do $$
declare
  v_acme uuid := (select id from public.companies where slug = 'acme');
  e record;
  st uuid;
begin
  for e in select id, code, join_date from public.employees where company_id = v_acme loop
    insert into public.salary_structures (company_id, employee_id, effective_from, pt_category)
    values (v_acme, e.id, e.join_date, case when e.code = 'AC004' then 'women' else 'standard' end)
    returning id into st;
    insert into public.structure_lines (structure_id, company_id, component_id, monthly_amount)
    select st, v_acme, c.id, case c.code
      when 'BASIC' then case e.code when 'AC001' then 60000 when 'AC002' then 45000 when 'AC003' then 15000 else 12000 end
      when 'HRA' then case e.code when 'AC001' then 24000 when 'AC002' then 18000 when 'AC003' then 6000 else 4800 end
      else case e.code when 'AC001' then 36000 when 'AC002' then 27000 when 'AC003' then 9000 else 3200 end end
    from public.salary_components c where c.company_id = v_acme;
  end loop;
  insert into public.salary_structures (company_id, employee_id, effective_from, pt_category, note)
  select v_acme, id, date_trunc('month', current_date)::date, 'standard', 'Annual revision'
  from public.employees where company_id = v_acme and code = 'AC003'
  returning id into st;
  insert into public.structure_lines (structure_id, company_id, component_id, monthly_amount)
  select st, v_acme, c.id, case c.code when 'BASIC' then 18000 when 'HRA' then 7200 else 10800 end
  from public.salary_components c where c.company_id = v_acme;
end $$;
