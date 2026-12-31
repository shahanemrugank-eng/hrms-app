-- Module 09: asset management.
--
-- - Every asset has a register row; its status and condition change only through the functions below, each of
--   which writes an append-only event. At most one open assignment per asset (partial unique index + row lock).
-- - Hand-over is acknowledged by the employee in the app: that is the "expressly entrusted" proof the Code on
--   Wages needs before any recovery (s.18(2)(c), s.21). Recovery: admin proposes an amount no higher than the
--   stated loss, the employee may respond within the company's window, then the admin decides. A recovery is a
--   payroll deduction (or is left for the final settlement, module 11). Payroll approval refuses a payslip whose
--   deductions exceed half of its wages (s.18(3)).
-- - Cost, vendor and invoice live in asset_financials: admins only. Managers see their team's assigned assets.
-- - Wipe-on-return categories (laptops, phones) cannot go back to stock until the wipe is confirmed.

create table public.asset_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  recovery_response_days int not null default 7 check (recovery_response_days between 1 and 30),
  warranty_notice_days int not null default 30 check (warranty_notice_days between 0 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.asset_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name text not null check (length(trim(name)) between 2 and 60),
  needs_serial boolean not null default false,
  returnable boolean not null default true,
  wipe_on_return boolean not null default false,
  perquisite_flag text not null default 'none' check (perquisite_flag in ('none', 'review')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  tag text not null check (tag ~ '^[A-Z0-9][A-Z0-9/_-]{0,39}$'),
  category_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 120),
  make text check (make is null or length(trim(make)) between 1 and 60),
  model text check (model is null or length(trim(model)) between 1 and 80),
  serial_no text check (serial_no is null or serial_no ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$'),
  warranty_until date,
  location text check (location is null or length(trim(location)) between 1 and 80),
  status text not null default 'in_stock' check (status in ('in_stock', 'assigned', 'in_repair', 'lost', 'retired')),
  condition text not null default 'new' check (condition in ('new', 'good', 'fair', 'damaged')),
  notes text check (notes is null or length(notes) <= 1000),
  retired_at timestamptz,
  retired_reason text check (retired_reason is null or retired_reason in ('sold', 'scrapped', 'donated', 'lost')),
  warranty_notified_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, tag),
  unique (id, company_id),
  foreign key (category_id, company_id) references public.asset_categories (id, company_id),
  check ((status = 'retired') = (retired_at is not null)),
  check ((status = 'retired') = (retired_reason is not null))
);
create index assets_company_status_idx on public.assets (company_id, status);
create unique index assets_serial_uniq on public.assets (company_id, category_id, upper(serial_no)) where serial_no is not null;

create table public.asset_financials (
  asset_id uuid primary key,
  company_id uuid not null,
  purchase_date date,
  cost numeric(14, 2) check (cost is null or cost >= 0),
  vendor text check (vendor is null or length(trim(vendor)) between 1 and 120),
  invoice_no text check (invoice_no is null or length(trim(invoice_no)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (asset_id, company_id) references public.assets (id, company_id)
);

create table public.asset_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  category_id uuid not null,
  reason text not null check (length(trim(reason)) between 3 and 500 and private.no_aadhaar(reason)),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'fulfilled', 'cancelled')),
  approver_id uuid,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(trim(decision_note)) between 1 and 500),
  asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (category_id, company_id) references public.asset_categories (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (asset_id, company_id) references public.assets (id, company_id),
  check ((status = 'fulfilled') = (asset_id is not null))
);
create index asset_requests_company_idx on public.asset_requests (company_id, status);
create index asset_requests_employee_idx on public.asset_requests (employee_id);

create table public.asset_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  asset_id uuid not null,
  employee_id uuid not null,
  request_id uuid,
  assigned_on date not null,
  assigned_by uuid default auth.uid() references public.profiles (id),
  expected_return date,
  acknowledged_at timestamptz,
  returned_on date,
  received_by uuid references public.profiles (id),
  return_condition text check (return_condition is null or return_condition in ('new', 'good', 'fair', 'damaged')),
  wiped boolean,
  return_notes text check (return_notes is null or length(return_notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (asset_id, company_id) references public.assets (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (request_id, company_id) references public.asset_requests (id, company_id),
  check (expected_return is null or expected_return >= assigned_on),
  check (returned_on is null or returned_on >= assigned_on),
  check ((returned_on is null) = (return_condition is null))
);
create unique index asset_assignments_one_open on public.asset_assignments (asset_id) where returned_on is null;
create index asset_assignments_employee_idx on public.asset_assignments (employee_id) where returned_on is null;
create index asset_assignments_asset_idx on public.asset_assignments (asset_id, assigned_on);

create table public.asset_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  asset_id uuid not null,
  kind text not null check (kind in ('purchased', 'assigned', 'returned', 'repair_out', 'repair_in', 'damaged', 'lost',
                                     'found', 'retired', 'wiped')),
  on_date date not null,
  assignment_id uuid,
  by uuid default auth.uid() references public.profiles (id),
  note text check (note is null or length(note) <= 1000),
  cost numeric(14, 2) check (cost is null or cost >= 0),
  created_at timestamptz not null default now(),
  foreign key (asset_id, company_id) references public.assets (id, company_id),
  foreign key (assignment_id, company_id) references public.asset_assignments (id, company_id)
);
create index asset_events_asset_idx on public.asset_events (asset_id, created_at);

create table public.asset_recoveries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  assignment_id uuid not null,
  employee_id uuid not null,
  kind text not null check (kind in ('damage', 'loss', 'not_returned')),
  loss_amount numeric(14, 2) not null check (loss_amount > 0),
  amount numeric(14, 2) not null check (amount > 0),
  basis text not null check (length(trim(basis)) between 3 and 300),
  notice_sent_at timestamptz not null default now(),
  respond_by date not null,
  employee_response text check (employee_response is null or (length(trim(employee_response)) between 3 and 1000
                                                                and private.no_aadhaar(employee_response))),
  response_at timestamptz,
  decision text check (decision is null or decision in ('recover', 'waive')),
  decision_note text check (decision_note is null or length(trim(decision_note)) between 3 and 500),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  settle_in text check (settle_in is null or settle_in in ('payroll', 'final_settlement')),
  payroll_adjustment_id uuid references public.payroll_adjustments (id),
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (assignment_id, company_id) references public.asset_assignments (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  check (amount <= loss_amount),
  check ((decision is null) = (decided_at is null)),
  check ((decision = 'recover') = (settle_in is not null)),
  check ((response_at is null) = (employee_response is null))
);
create unique index asset_recoveries_one_open on public.asset_recoveries (assignment_id, kind) where decision is null;
create index asset_recoveries_employee_idx on public.asset_recoveries (employee_id);

-- ---------------------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------------------

-- New assets start in stock, with a serial when the category needs one, and get a "purchased" event.
create or replace function private.assets_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_trusted() then
    new.status := 'in_stock';
    new.retired_at := null;
    new.retired_reason := null;
  end if;
  new.tag := upper(trim(new.tag));
  if new.serial_no is null and exists (
    select 1 from public.asset_categories c where c.id = new.category_id and c.needs_serial
  ) then
    raise exception 'This category needs a serial number' using errcode = '23514', hint = 'serial_required';
  end if;
  return new;
end;
$$;
create trigger before_insert before insert on public.assets
  for each row execute function private.assets_before_insert();

create or replace function private.assets_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.asset_events (company_id, asset_id, kind, on_date, note)
  values (new.company_id, new.id, 'purchased', private.company_today(new.company_id), 'Added to the register');
  return null;
end;
$$;
create trigger after_insert after insert on public.assets
  for each row execute function private.assets_after_insert();

create or replace function private.assets_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.tag := upper(trim(new.tag));
  if new.serial_no is null and exists (
    select 1 from public.asset_categories c where c.id = new.category_id and c.needs_serial
  ) then
    raise exception 'This category needs a serial number' using errcode = '23514', hint = 'serial_required';
  end if;
  if old.status = 'retired' and not private.is_trusted() then
    raise exception 'A retired asset cannot be changed' using errcode = 'P0001', hint = 'asset_retired';
  end if;
  return new;
end;
$$;
create trigger before_update before update on public.assets
  for each row execute function private.assets_before_update();

create trigger set_updated_at before update on public.asset_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.asset_categories for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.assets for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.asset_financials for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.asset_requests for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.asset_assignments for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.asset_recoveries for each row execute function private.set_updated_at();

create trigger no_delete before delete on public.asset_categories for each row execute function private.no_delete();
create trigger no_delete before delete on public.assets for each row execute function private.no_delete();
create trigger no_delete before delete on public.asset_financials for each row execute function private.no_delete();
create trigger no_delete before delete on public.asset_requests for each row execute function private.no_delete();
create trigger no_delete before delete on public.asset_assignments for each row execute function private.no_delete();
create trigger no_delete before delete on public.asset_events for each row execute function private.no_delete();
create trigger no_delete before delete on public.asset_recoveries for each row execute function private.no_delete();

create trigger audit after insert or update on public.asset_settings for each row execute function private.audit_row();
create trigger audit after insert or update on public.asset_categories for each row execute function private.audit_row();
create trigger audit after insert or update on public.assets for each row execute function private.audit_row();
create trigger audit after insert or update on public.asset_financials for each row execute function private.audit_row();
create trigger audit after insert or update on public.asset_requests for each row execute function private.audit_row();
create trigger audit after insert or update on public.asset_assignments for each row execute function private.audit_row();
create trigger audit after insert on public.asset_events for each row execute function private.audit_row();
create trigger audit after insert or update on public.asset_recoveries for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------------------
-- Who sees what
-- ---------------------------------------------------------------------------------------------------------

-- Assets I hold or held (also before my join date), and my direct reports' current assets.
create or replace function private.my_visible_asset_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.asset_id from public.asset_assignments a
  where a.employee_id in (select private.my_onboarding_employee_ids())
     or (a.returned_on is null and a.employee_id in (select private.my_report_ids()));
$$;

alter table public.asset_settings enable row level security;
alter table public.asset_categories enable row level security;
alter table public.assets enable row level security;
alter table public.asset_financials enable row level security;
alter table public.asset_requests enable row level security;
alter table public.asset_assignments enable row level security;
alter table public.asset_events enable row level security;
alter table public.asset_recoveries enable row level security;

create policy asset_settings_select on public.asset_settings for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));
create policy asset_settings_update on public.asset_settings for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy asset_categories_select on public.asset_categories for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy asset_categories_insert on public.asset_categories for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy asset_categories_update on public.asset_categories for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

-- Judged by the row's own company for admins so that INSERT ... RETURNING works.
create policy assets_select on public.assets for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or id in (select private.my_visible_asset_ids()));
create policy assets_insert on public.assets for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy assets_update on public.assets for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy asset_financials_select on public.asset_financials for select to authenticated
  using (company_id in (select private.my_admin_company_ids()));
create policy asset_financials_insert on public.asset_financials for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy asset_financials_update on public.asset_financials for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy asset_assignments_select on public.asset_assignments for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_onboarding_employee_ids())
         or (returned_on is null and employee_id in (select private.my_report_ids())));

create policy asset_events_select on public.asset_events for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids()));

create policy asset_requests_select on public.asset_requests for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_employee_ids())
         or approver_id in (select private.my_membership_ids()));

create policy asset_recoveries_select on public.asset_recoveries for select to authenticated
  using (company_id in (select private.my_admin_company_ids())
         or employee_id in (select private.my_onboarding_employee_ids()));

revoke all on public.asset_settings, public.asset_categories, public.assets, public.asset_financials,
  public.asset_requests, public.asset_assignments, public.asset_events, public.asset_recoveries
  from anon, authenticated;
grant select on public.asset_settings, public.asset_categories, public.assets, public.asset_financials,
  public.asset_requests, public.asset_assignments, public.asset_events, public.asset_recoveries
  to authenticated;
grant update (recovery_response_days, warranty_notice_days) on public.asset_settings to authenticated;
grant insert (company_id, code, name, needs_serial, returnable, wipe_on_return, perquisite_flag, active),
      update (name, needs_serial, returnable, wipe_on_return, perquisite_flag, active)
  on public.asset_categories to authenticated;
grant insert (company_id, tag, category_id, name, make, model, serial_no, warranty_until, location, condition, notes),
      update (tag, category_id, name, make, model, serial_no, warranty_until, location, notes)
  on public.assets to authenticated;
grant insert (asset_id, company_id, purchase_date, cost, vendor, invoice_no),
      update (purchase_date, cost, vendor, invoice_no)
  on public.asset_financials to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Defaults
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.create_asset_defaults(p_company_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.asset_settings (company_id) values (p_company_id) on conflict do nothing;
  insert into public.asset_categories (company_id, code, name, needs_serial, returnable, wipe_on_return, perquisite_flag)
  values
    (p_company_id, 'laptop', 'Laptop', true, true, true, 'none'),
    (p_company_id, 'desktop', 'Desktop computer', true, true, true, 'none'),
    (p_company_id, 'monitor', 'Monitor', true, true, false, 'none'),
    (p_company_id, 'mobile', 'Mobile phone', true, true, true, 'review'),
    (p_company_id, 'sim', 'SIM card', false, true, false, 'none'),
    (p_company_id, 'data_card', 'Data card', false, true, false, 'none'),
    (p_company_id, 'id_card', 'ID / access card', false, true, false, 'none'),
    (p_company_id, 'headset', 'Headset', false, true, false, 'none'),
    (p_company_id, 'furniture', 'Furniture (work from home)', false, true, false, 'review'),
    (p_company_id, 'vehicle', 'Vehicle', true, true, false, 'review'),
    (p_company_id, 'other', 'Other', false, true, false, 'none')
  on conflict (company_id, code) do nothing;
$$;

create or replace function private.companies_asset_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_asset_defaults(new.id);
  return null;
end;
$$;
create trigger asset_defaults after insert on public.companies
  for each row execute function private.companies_asset_defaults();

select private.create_asset_defaults(id) from public.companies;

-- ---------------------------------------------------------------------------------------------------------
-- Actions
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.require_asset_admin(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_company is null or not public.is_company_admin(p_company) then
    raise exception 'Only an admin can manage assets' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.employee_user(p_employee uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.employees e join public.memberships m on m.id = e.membership_id where e.id = p_employee;
$$;

create or replace function public.assign_asset(
  p_asset_id uuid,
  p_employee_id uuid,
  p_assigned_on date default null,
  p_expected_return date default null,
  p_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.assets;
  v_emp public.employees;
  v_on date;
  v_id uuid;
  v_req public.asset_requests;
begin
  select * into v_asset from public.assets where id = p_asset_id for update;
  perform private.require_asset_admin(v_asset.company_id);
  select * into v_emp from public.employees where id = p_employee_id and company_id = v_asset.company_id;
  if v_emp.id is null then
    raise exception 'Choose someone in this company' using errcode = 'P0001';
  end if;
  v_on := coalesce(p_assigned_on, private.company_today(v_asset.company_id));
  if v_emp.exit_date is not null and v_emp.exit_date < v_on then
    raise exception 'This person has left' using errcode = 'P0001', hint = 'employee_exited';
  end if;
  if v_asset.status <> 'in_stock' then
    raise exception 'Only an asset in stock can be assigned (this one is %)', replace(v_asset.status, '_', ' ')
      using errcode = 'P0001', hint = 'asset_not_in_stock';
  end if;
  if p_request_id is not null then
    select * into v_req from public.asset_requests where id = p_request_id and company_id = v_asset.company_id for update;
    if v_req.id is null or v_req.employee_id <> p_employee_id or v_req.status not in ('pending', 'approved') then
      raise exception 'That request cannot be fulfilled' using errcode = 'P0001', hint = 'request_closed';
    end if;
  end if;

  insert into public.asset_assignments (company_id, asset_id, employee_id, request_id, assigned_on, expected_return)
  values (v_asset.company_id, v_asset.id, p_employee_id, p_request_id, v_on, p_expected_return)
  returning id into v_id;
  update public.assets set status = 'assigned' where id = v_asset.id;
  insert into public.asset_events (company_id, asset_id, kind, on_date, assignment_id)
  values (v_asset.company_id, v_asset.id, 'assigned', v_on, v_id);
  if p_request_id is not null then
    update public.asset_requests
    set status = 'fulfilled', asset_id = v_asset.id,
        decided_by = coalesce(decided_by, auth.uid()), decided_at = coalesce(decided_at, now())
    where id = p_request_id;
  end if;
  perform private.notify(v_asset.company_id, private.employee_user(p_employee_id), 'assets.assigned',
    v_asset.name || ' (' || v_asset.tag || ') was handed over to you. Please confirm you received it.', '/assets');
  return v_id;
end;
$$;

create or replace function public.acknowledge_asset(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_a public.asset_assignments;
begin
  select * into v_a from public.asset_assignments where id = p_assignment_id for update;
  if v_a.id is null or v_a.employee_id not in (select private.my_onboarding_employee_ids()) then
    raise exception 'Assignment not found' using errcode = '42501';
  end if;
  if v_a.returned_on is not null then
    raise exception 'This asset has already been returned' using errcode = 'P0001', hint = 'already_returned';
  end if;
  update public.asset_assignments set acknowledged_at = coalesce(acknowledged_at, now()) where id = v_a.id;
end;
$$;

create or replace function public.return_asset(
  p_assignment_id uuid,
  p_returned_on date,
  p_condition text,
  p_wiped boolean default false,
  p_notes text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.asset_assignments;
  v_cat public.asset_categories;
  v_status text;
  v_on date;
begin
  select * into v_a from public.asset_assignments where id = p_assignment_id for update;
  perform private.require_asset_admin(v_a.company_id);
  perform 1 from public.assets where id = v_a.asset_id for update;
  if v_a.returned_on is not null then
    raise exception 'This asset has already been returned' using errcode = 'P0001', hint = 'already_returned';
  end if;
  if p_condition is null or p_condition not in ('new', 'good', 'fair', 'damaged') then
    raise exception 'Record the condition it came back in' using errcode = 'P0001';
  end if;
  v_on := coalesce(p_returned_on, private.company_today(v_a.company_id));
  if v_on < v_a.assigned_on or v_on > private.company_today(v_a.company_id) then
    raise exception 'The return date must be between the hand-over date and today' using errcode = 'P0001';
  end if;
  select c.* into v_cat from public.asset_categories c join public.assets s on s.category_id = c.id where s.id = v_a.asset_id;

  -- A device that holds data goes back to stock only once it is wiped; a damaged one goes to repair.
  v_status := case
    when p_condition = 'damaged' then 'in_repair'
    when v_cat.wipe_on_return and not coalesce(p_wiped, false) then 'in_repair'
    else 'in_stock' end;

  update public.asset_assignments
  set returned_on = v_on, received_by = auth.uid(), return_condition = p_condition,
      wiped = case when v_cat.wipe_on_return then coalesce(p_wiped, false) end, return_notes = nullif(trim(p_notes), '')
  where id = v_a.id;
  update public.assets set status = v_status, condition = p_condition where id = v_a.asset_id;
  insert into public.asset_events (company_id, asset_id, kind, on_date, assignment_id, note)
  values (v_a.company_id, v_a.asset_id, 'returned', v_on, v_a.id,
          concat_ws(' · ', 'Condition: ' || p_condition,
                    case when v_cat.wipe_on_return and not coalesce(p_wiped, false) then 'Waiting for a data wipe' end,
                    nullif(trim(p_notes), '')));
  return v_status;
end;
$$;

-- Repair, damage, loss, found, wipe and retirement. Every change of status or condition is an event.
create or replace function public.record_asset_event(
  p_asset_id uuid,
  p_kind text,
  p_note text default null,
  p_cost numeric default null,
  p_on date default null,
  p_retired_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.assets;
  v_cat public.asset_categories;
  v_open public.asset_assignments;
  v_last public.asset_assignments;
  v_on date;
  v_status text;
  v_condition text;
begin
  select * into v_asset from public.assets where id = p_asset_id for update;
  perform private.require_asset_admin(v_asset.company_id);
  if v_asset.status = 'retired' then
    raise exception 'A retired asset cannot be changed' using errcode = 'P0001', hint = 'asset_retired';
  end if;
  select * into v_cat from public.asset_categories where id = v_asset.category_id;
  select * into v_open from public.asset_assignments where asset_id = v_asset.id and returned_on is null;
  select * into v_last from public.asset_assignments where asset_id = v_asset.id and returned_on is not null
  order by returned_on desc, created_at desc limit 1;
  v_on := coalesce(p_on, private.company_today(v_asset.company_id));
  v_status := v_asset.status;
  v_condition := v_asset.condition;

  if p_kind = 'repair_out' then
    if v_asset.status <> 'in_stock' then
      raise exception 'Only an asset in stock can be sent for repair' using errcode = 'P0001', hint = 'bad_status';
    end if;
    v_status := 'in_repair';
  elsif p_kind = 'repair_in' then
    if v_asset.status <> 'in_repair' then
      raise exception 'This asset is not in repair' using errcode = 'P0001', hint = 'bad_status';
    end if;
    if v_cat.wipe_on_return and v_last.id is not null and not coalesce(v_last.wiped, false) then
      raise exception 'Confirm the data wipe before this device goes back to stock' using errcode = 'P0001',
        hint = 'wipe_required';
    end if;
    v_status := 'in_stock';
    v_condition := case when v_asset.condition = 'damaged' then 'fair' else v_asset.condition end;
  elsif p_kind = 'wiped' then
    if not v_cat.wipe_on_return or v_last.id is null or coalesce(v_last.wiped, false) or v_open.id is not null then
      raise exception 'There is no wipe waiting for this asset' using errcode = 'P0001', hint = 'bad_status';
    end if;
    update public.asset_assignments set wiped = true where id = v_last.id;
    if v_asset.status = 'in_repair' and v_asset.condition <> 'damaged' then
      v_status := 'in_stock';
    end if;
  elsif p_kind = 'damaged' then
    v_condition := 'damaged';
  elsif p_kind = 'lost' then
    if v_asset.status = 'lost' then
      raise exception 'This asset is already marked lost' using errcode = 'P0001', hint = 'bad_status';
    end if;
    v_status := 'lost';
  elsif p_kind = 'found' then
    if v_asset.status <> 'lost' then
      raise exception 'This asset is not marked lost' using errcode = 'P0001', hint = 'bad_status';
    end if;
    v_status := case when v_open.id is not null then 'assigned' else 'in_stock' end;
  elsif p_kind = 'retired' then
    if v_open.id is not null then
      raise exception 'Record the return first: someone still holds this asset' using errcode = 'P0001',
        hint = 'asset_assigned';
    end if;
    if p_retired_reason is null or p_retired_reason not in ('sold', 'scrapped', 'donated', 'lost') then
      raise exception 'Choose why the asset is retired' using errcode = 'P0001';
    end if;
    v_status := 'retired';
  else
    raise exception 'Unknown asset event' using errcode = 'P0001';
  end if;

  update public.assets
  set status = v_status, condition = v_condition,
      retired_at = case when v_status = 'retired' then now() end,
      retired_reason = case when v_status = 'retired' then p_retired_reason end
  where id = v_asset.id;
  insert into public.asset_events (company_id, asset_id, kind, on_date, assignment_id, note, cost)
  values (v_asset.company_id, v_asset.id, p_kind, v_on, v_open.id, nullif(trim(p_note), ''), p_cost);
end;
$$;

create or replace function public.request_asset(p_company_id uuid, p_category_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp uuid;
  v_approver uuid;
  v_id uuid;
begin
  v_emp := public.my_employee_id(p_company_id);
  if v_emp is null then
    raise exception 'You need an employee record in this company to request an asset' using errcode = '42501';
  end if;
  if not exists (select 1 from public.asset_categories where id = p_category_id and company_id = p_company_id and active) then
    raise exception 'Choose an active category' using errcode = 'P0001';
  end if;
  v_approver := public.approver_for(v_emp);
  if v_approver is null then
    raise exception 'No one can approve your request yet. Ask an admin to set your manager.' using errcode = 'P0001',
      hint = 'no_approver';
  end if;
  insert into public.asset_requests (company_id, employee_id, category_id, reason, approver_id)
  values (p_company_id, v_emp, p_category_id, trim(p_reason), v_approver)
  returning id into v_id;
  perform private.notify(p_company_id, (select user_id from public.memberships where id = v_approver),
    'assets.request', 'An asset request is waiting for your decision', '/approvals');
  return v_id;
end;
$$;

create or replace function public.decide_asset_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.asset_requests;
  v_me uuid;
begin
  select * into v_req from public.asset_requests where id = p_request_id for update;
  if v_req.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_me := private.my_membership(v_req.company_id);
  if v_me is null or not (v_req.approver_id = v_me or public.is_company_admin(v_req.company_id)) then
    raise exception 'You cannot decide this request' using errcode = '42501';
  end if;
  if v_req.employee_id in (select private.my_employee_ids()) then
    raise exception 'You cannot decide your own request' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This request has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 1 then
    raise exception 'Give a reason for rejecting' using errcode = 'P0001', hint = 'reason_required';
  end if;
  update public.asset_requests
  set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
      decision_note = nullif(trim(p_note), '')
  where id = v_req.id;
  perform private.notify(v_req.company_id, private.employee_user(v_req.employee_id), 'assets.request_decided',
    'Your asset request was ' || case when p_approve then 'approved' else 'rejected' end, '/assets');
end;
$$;

create or replace function public.cancel_asset_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_req public.asset_requests;
begin
  select * into v_req from public.asset_requests where id = p_request_id for update;
  if v_req.id is null or v_req.employee_id not in (select private.my_employee_ids()) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if v_req.status not in ('pending', 'approved') then
    raise exception 'This request is closed' using errcode = 'P0001', hint = 'already_decided';
  end if;
  update public.asset_requests set status = 'cancelled' where id = v_req.id;
end;
$$;

create or replace function public.propose_asset_recovery(
  p_assignment_id uuid,
  p_kind text,
  p_loss_amount numeric,
  p_amount numeric,
  p_basis text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.asset_assignments;
  v_days int;
  v_id uuid;
  v_tag text;
begin
  select * into v_a from public.asset_assignments where id = p_assignment_id for update;
  perform private.require_asset_admin(v_a.company_id);
  if v_a.acknowledged_at is null then
    raise exception 'The employee never confirmed receiving this asset, so nothing can be recovered from them'
      using errcode = 'P0001', hint = 'not_acknowledged';
  end if;
  if p_kind is null or p_kind not in ('damage', 'loss', 'not_returned') then
    raise exception 'Choose damage, loss or not returned' using errcode = 'P0001';
  end if;
  if p_loss_amount is null or p_loss_amount <= 0 then
    raise exception 'State the actual loss' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > p_loss_amount then
    raise exception 'The amount to recover cannot be more than the loss' using errcode = 'P0001',
      hint = 'above_loss';
  end if;
  if length(trim(coalesce(p_basis, ''))) < 3 then
    raise exception 'Explain how the amount was worked out' using errcode = 'P0001';
  end if;
  select recovery_response_days into v_days from public.asset_settings where company_id = v_a.company_id;
  insert into public.asset_recoveries (company_id, assignment_id, employee_id, kind, loss_amount, amount, basis, respond_by)
  values (v_a.company_id, v_a.id, v_a.employee_id, p_kind, round(p_loss_amount, 2), round(p_amount, 2), trim(p_basis),
          private.company_today(v_a.company_id) + coalesce(v_days, 7))
  returning id into v_id;
  select tag into v_tag from public.assets where id = v_a.asset_id;
  perform private.notify(v_a.company_id, private.employee_user(v_a.employee_id), 'assets.recovery_proposed',
    'The company proposes to recover an amount for asset ' || v_tag || '. You can respond before it decides.', '/assets');
  return v_id;
end;
$$;

create or replace function public.respond_asset_recovery(p_recovery_id uuid, p_response text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_r public.asset_recoveries;
begin
  select * into v_r from public.asset_recoveries where id = p_recovery_id for update;
  if v_r.id is null or v_r.employee_id not in (select private.my_onboarding_employee_ids()) then
    raise exception 'Recovery not found' using errcode = '42501';
  end if;
  if v_r.decision is not null then
    raise exception 'This has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if length(trim(coalesce(p_response, ''))) < 3 then
    raise exception 'Write your response' using errcode = 'P0001';
  end if;
  update public.asset_recoveries set employee_response = trim(p_response), response_at = now() where id = v_r.id;
  perform private.notify(v_r.company_id, m.user_id, 'assets.recovery_response',
    'An employee responded to a proposed asset recovery', '/assets/recoveries')
  from public.memberships m
  where m.company_id = v_r.company_id and m.role = 'admin' and m.status = 'active';
end;
$$;

-- p_month: the payroll month to deduct in; null leaves it for the final settlement (module 11).
create or replace function public.decide_asset_recovery(
  p_recovery_id uuid,
  p_decision text,
  p_note text default null,
  p_month date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.asset_recoveries;
  v_tag text;
  v_adj uuid;
begin
  select * into v_r from public.asset_recoveries where id = p_recovery_id for update;
  perform private.require_asset_admin(v_r.company_id);
  if v_r.decision is not null then
    raise exception 'This has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if v_r.response_at is null and private.company_today(v_r.company_id) <= v_r.respond_by then
    raise exception 'The employee can respond until %; decide after that, or once they respond', to_char(v_r.respond_by, 'DD Mon YYYY')
      using errcode = 'P0001', hint = 'response_window';
  end if;
  if p_decision is null or p_decision not in ('recover', 'waive') then
    raise exception 'Choose recover or waive' using errcode = 'P0001';
  end if;
  if p_decision = 'waive' and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Give a reason for waiving' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if p_decision = 'recover' and p_month is not null then
    select s.tag into v_tag from public.asset_assignments a join public.assets s on s.id = a.asset_id where a.id = v_r.assignment_id;
    v_adj := public.add_payroll_adjustment(v_r.employee_id, p_month, 'Asset recovery ' || v_tag, 'deduction', v_r.amount,
      false, 'Recovery for ' || replace(v_r.kind, '_', ' ') || ' of asset ' || v_tag || ': ' || v_r.basis);
  end if;
  update public.asset_recoveries
  set decision = p_decision, decision_note = nullif(trim(p_note), ''), decided_by = auth.uid(), decided_at = now(),
      settle_in = case when p_decision = 'recover' then case when p_month is null then 'final_settlement' else 'payroll' end end,
      payroll_adjustment_id = v_adj
  where id = v_r.id;
  perform private.notify(v_r.company_id, private.employee_user(v_r.employee_id), 'assets.recovery_decided',
    case when p_decision = 'recover' then 'An asset recovery was decided; it will be deducted from your pay'
         else 'The proposed asset recovery was waived' end, '/assets');
end;
$$;

-- CSV import of the register: every row is checked; nothing is saved if any row fails.
create or replace function public.import_assets(p_company_id uuid, p_rows jsonb, p_commit boolean)
returns table (row_no int, field text, message text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  i int := 0;
  v_cat uuid;
  v_tags text[] := '{}';
  v_tag text;
  v_errors int := 0;
  v_id uuid;
  v_date date;
  v_num numeric;
begin
  perform private.require_asset_admin(p_company_id);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Give between 1 and 2000 rows' using errcode = 'P0001';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    v_tag := upper(trim(coalesce(r ->> 'tag', '')));
    if v_tag !~ '^[A-Z0-9][A-Z0-9/_-]{0,39}$' then
      row_no := i; field := 'tag'; message := 'Use letters, digits, / _ or - (up to 40)'; v_errors := v_errors + 1; return next;
    elsif v_tag = any (v_tags) then
      row_no := i; field := 'tag'; message := 'Appears twice in the file'; v_errors := v_errors + 1; return next;
    elsif exists (select 1 from public.assets a where a.company_id = p_company_id and a.tag = v_tag) then
      row_no := i; field := 'tag'; message := 'Already in the register'; v_errors := v_errors + 1; return next;
    end if;
    v_tags := v_tags || v_tag;

    select c.id into v_cat from public.asset_categories c
    where c.company_id = p_company_id and c.code = lower(trim(coalesce(r ->> 'category', ''))) and c.active;
    if v_cat is null then
      row_no := i; field := 'category'; message := 'Unknown category code'; v_errors := v_errors + 1; return next;
    elsif nullif(trim(r ->> 'serial_no'), '') is null
          and exists (select 1 from public.asset_categories c where c.id = v_cat and c.needs_serial) then
      row_no := i; field := 'serial_no'; message := 'Required for this category'; v_errors := v_errors + 1; return next;
    end if;
    if length(trim(coalesce(r ->> 'name', ''))) not between 2 and 120 then
      row_no := i; field := 'name'; message := 'Required (2 to 120 characters)'; v_errors := v_errors + 1; return next;
    end if;
    if nullif(trim(r ->> 'serial_no'), '') is not null and trim(r ->> 'serial_no') !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$' then
      row_no := i; field := 'serial_no'; message := 'Use letters, digits, space . / _ or -'; v_errors := v_errors + 1; return next;
    end if;
    if nullif(r ->> 'condition', '') is not null and r ->> 'condition' not in ('new', 'good', 'fair', 'damaged') then
      row_no := i; field := 'condition'; message := 'Use new, good, fair or damaged'; v_errors := v_errors + 1; return next;
    end if;
    foreach field in array array['purchase_date', 'warranty_until'] loop
      if nullif(r ->> field, '') is not null then
        begin
          v_date := (r ->> field)::date;
          if r ->> field !~ '^\d{4}-\d{2}-\d{2}$' then raise exception using errcode = '22007'; end if;
        exception when others then
          row_no := i; message := 'Use YYYY-MM-DD'; v_errors := v_errors + 1; return next;
        end;
      end if;
    end loop;
    if nullif(r ->> 'cost', '') is not null then
      begin
        v_num := (r ->> 'cost')::numeric;
        if v_num < 0 or v_num >= 1e12 then raise exception using errcode = '22003'; end if;
      exception when others then
        row_no := i; field := 'cost'; message := 'Use a number like 54999.00'; v_errors := v_errors + 1; return next;
      end;
    end if;
  end loop;

  if v_errors > 0 or not p_commit then
    return;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.assets (company_id, tag, category_id, name, make, model, serial_no, warranty_until, location, condition, notes)
    values (p_company_id, upper(trim(r ->> 'tag')),
            (select c.id from public.asset_categories c where c.company_id = p_company_id and c.code = lower(trim(r ->> 'category'))),
            trim(r ->> 'name'), nullif(trim(r ->> 'make'), ''), nullif(trim(r ->> 'model'), ''),
            nullif(trim(r ->> 'serial_no'), ''), nullif(r ->> 'warranty_until', '')::date, nullif(trim(r ->> 'location'), ''),
            coalesce(nullif(r ->> 'condition', ''), 'good'), nullif(trim(r ->> 'notes'), ''))
    returning id into v_id;
    if coalesce(nullif(r ->> 'purchase_date', ''), nullif(r ->> 'cost', ''), nullif(trim(r ->> 'vendor'), ''),
                nullif(trim(r ->> 'invoice_no'), '')) is not null then
      insert into public.asset_financials (asset_id, company_id, purchase_date, cost, vendor, invoice_no)
      values (v_id, p_company_id, nullif(r ->> 'purchase_date', '')::date, nullif(r ->> 'cost', '')::numeric,
              nullif(trim(r ->> 'vendor'), ''), nullif(trim(r ->> 'invoice_no'), ''));
    end if;
  end loop;
end;
$$;

-- Daily: tell admins about warranties that end soon (once per asset) and recoveries ready for a decision.
create or replace function private.run_asset_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in
    with due as (
      update public.assets a set warranty_notified_on = private.company_today(a.company_id)
      from public.asset_settings s
      where s.company_id = a.company_id and a.status <> 'retired' and a.warranty_until is not null
        and a.warranty_notified_on is null
        and a.warranty_until between private.company_today(a.company_id)
                                 and private.company_today(a.company_id) + s.warranty_notice_days
      returning a.company_id
    )
    select company_id, count(*) as n from due group by company_id
  loop
    perform private.notify(r.company_id, m.user_id, 'assets.warranty',
      r.n || ' asset warrant' || case when r.n = 1 then 'y ends' else 'ies end' end || ' soon', '/assets/register?warranty=soon')
    from public.memberships m where m.company_id = r.company_id and m.role = 'admin' and m.status = 'active';
  end loop;

  for r in
    select x.company_id, count(*) as n from public.asset_recoveries x
    where x.decision is null and x.response_at is null and x.respond_by = private.company_today(x.company_id) - 1
    group by x.company_id
  loop
    perform private.notify(r.company_id, m.user_id, 'assets.recovery_ready',
      r.n || ' asset recover' || case when r.n = 1 then 'y is' else 'ies are' end || ' ready for a decision', '/assets/recoveries')
    from public.memberships m where m.company_id = r.company_id and m.role = 'admin' and m.status = 'active';
  end loop;
end;
$$;

select cron.schedule('hrms-assets-daily', '40 18 * * *', 'select private.run_asset_jobs()');

-- ---------------------------------------------------------------------------------------------------------
-- Payroll: total deductions in a wage period may not exceed half of the wages (Code on Wages s.18(3)).
-- Same function as module 06 with that one check added before approval.
-- ---------------------------------------------------------------------------------------------------------
create or replace function public.approve_payroll_run(p_run uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run public.payroll_runs;
  v_me uuid;
  v_unverified text;
  v_over int;
begin
  select * into v_run from public.payroll_runs where id = p_run for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  perform private.require_payroll_admin(v_run.company_id);
  v_me := private.my_membership(v_run.company_id);
  if v_run.status <> 'reviewed' then
    raise exception 'Review the payroll before approving it' using errcode = 'P0001';
  end if;
  if (select require_second_approver from public.payroll_settings where company_id = v_run.company_id) and v_me = v_run.computed_by then
    raise exception 'Someone other than the person who computed it must approve' using errcode = '42501', hint = 'second_approver';
  end if;
  if exists (select 1 from public.payroll_items where run_id = p_run and net < 0) then
    raise exception 'A payslip has a negative net pay; correct it first' using errcode = 'P0001', hint = 'negative_net';
  end if;
  select count(*) into v_over from public.payroll_items where run_id = p_run and deductions > wages / 2;
  if v_over > 0 then
    raise exception '% payslip(s) deduct more than half of the wages, which the Code on Wages does not allow. Move part of a deduction to a later month.', v_over
      using errcode = 'P0001', hint = 'deductions_over_half';
  end if;
  select string_agg(distinct r.type || coalesce(' ' || r.state, '') || ' from ' || r.effective_from, ', ') into v_unverified
  from public.statutory_rules r
  where r.verified_on is null and exists (
    select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'rule_ids' ? r.id::text);
  if v_unverified is not null then
    raise exception 'These statutory rules are not verified by an accountant yet: %', v_unverified
      using errcode = 'P0001', hint = 'unverified_rules';
  end if;
  if v_run.inputs_hash is distinct from md5(public.payroll_inputs(p_run)::text) then
    raise exception 'Leave, time, attendance or salaries changed since this payroll was computed; compute again'
      using errcode = 'P0001', hint = 'stale';
  end if;
  if exists (select 1 from public.payroll_adjustments a
             where a.paid_in_run is not null and a.paid_in_run <> p_run and a.company_id = v_run.company_id
               and exists (select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'adjustment_ids' ? a.id::text)) then
    raise exception 'An adjustment in this payroll was paid by another run; compute again' using errcode = 'P0001', hint = 'stale';
  end if;

  update public.payroll_runs set status = 'approved', approved_by = v_me, approved_at = now() where id = p_run;
  update public.payroll_adjustments a set paid_in_run = p_run
  where a.company_id = v_run.company_id and a.paid_in_run is null
    and exists (select 1 from public.payroll_items i where i.run_id = p_run and i.snapshot -> 'adjustment_ids' ? a.id::text);
  if v_run.kind = 'regular' then
    insert into public.payroll_month_locks (company_id, month, locked_by) values (v_run.company_id, v_run.month, auth.uid())
    on conflict do nothing;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------------------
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
  private.leave_visible_employee_ids(), private.my_approver_timesheet_ids(), private.visible_payroll_item_ids(),
  private.no_aadhaar(text), private.my_onboarding_employee_ids(), private.my_onboarding_company_ids(),
  private.my_report_ids(), private.my_visible_asset_ids()
  to authenticated;

revoke execute on function
  public.assign_asset(uuid, uuid, date, date, uuid), public.acknowledge_asset(uuid),
  public.return_asset(uuid, date, text, boolean, text), public.record_asset_event(uuid, text, text, numeric, date, text),
  public.request_asset(uuid, uuid, text), public.decide_asset_request(uuid, boolean, text),
  public.cancel_asset_request(uuid), public.propose_asset_recovery(uuid, text, numeric, numeric, text),
  public.respond_asset_recovery(uuid, text), public.decide_asset_recovery(uuid, text, text, date),
  public.import_assets(uuid, jsonb, boolean), public.approve_payroll_run(uuid)
  from public, anon;
grant execute on function
  public.assign_asset(uuid, uuid, date, date, uuid), public.acknowledge_asset(uuid),
  public.return_asset(uuid, date, text, boolean, text), public.record_asset_event(uuid, text, text, numeric, date, text),
  public.request_asset(uuid, uuid, text), public.decide_asset_request(uuid, boolean, text),
  public.cancel_asset_request(uuid), public.propose_asset_recovery(uuid, text, numeric, numeric, text),
  public.respond_asset_recovery(uuid, text), public.decide_asset_recovery(uuid, text, text, date),
  public.import_assets(uuid, jsonb, boolean), public.approve_payroll_run(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;
