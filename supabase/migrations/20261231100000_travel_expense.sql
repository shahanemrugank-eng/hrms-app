-- Module 10: travel and expense.
--
-- - Trips (optional pre-approval, advances), claims with lines and receipts, limits by grade and city tier,
--   approval by approver_for(employee) and an optional admin finance check, reimbursement through payroll or
--   marked paid by bank.
-- - Every amount rule is checked here when a line is saved: mileage = km x company rate, per diem = table value,
--   the most specific limit (grade + tier > grade > tier > all) decides "over limit", which needs a justification.
-- - A receipt file (by hash) and a vendor GSTIN + invoice number can each be claimed once in the company (unique
--   indexes on live lines, so two concurrent claims cannot both win).
-- - Reimbursements are a new payroll adjustment side, 'reimbursement': paid with net pay but not gross, wages,
--   PF, ESI or PT, kept to the paisa, shown separately on the payslip.
-- - Tax and GST flags on categories are the accountant's to confirm; the app records, it does not decide tax.

-- ---------------------------------------------------------------------------------------------------------
-- Payroll: reimbursements
-- ---------------------------------------------------------------------------------------------------------
alter type public.payroll_line_side add value if not exists 'reimbursement';
alter table public.payroll_adjustments drop constraint payroll_adjustments_side_check;
alter table public.payroll_adjustments add constraint payroll_adjustments_side_check
  check (side in ('earning', 'deduction', 'reimbursement'));
alter table public.payroll_adjustments add constraint payroll_adjustments_reimbursement_not_wage
  check (side <> 'reimbursement' or not counts_as_wage);

-- ---------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.valid_mileage_rates(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('two_wheeler', 'car_petrol', 'car_diesel', 'ev')
          or jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}')::numeric <= 0 or (e.value #>> '{}')::numeric > 100);
$$;

create or replace function private.valid_company_gstins(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each_text(p) e
       where e.key !~ '^[0-9]{2}$' or e.value !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
          or left(e.value, 2) <> e.key);
$$;

create table public.expense_settings (
  company_id uuid primary key references public.companies (id) on delete restrict,
  claim_window_days int not null default 60 check (claim_window_days between 7 and 365),
  receipt_required_above numeric(14, 2) not null default 500 check (receipt_required_above >= 0),
  require_finance_check boolean not null default false,
  trip_approval_required boolean not null default false,
  mileage_rates jsonb not null default '{"two_wheeler": 5, "car_petrol": 12, "car_diesel": 12, "ev": 12}'
    check (private.valid_mileage_rates(mileage_rates)),
  company_gstins jsonb not null default '{}' check (private.valid_company_gstins(company_gstins)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.city_tiers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  city text not null check (length(trim(city)) between 2 and 60),
  state text check (state is null or length(trim(state)) between 2 and 40),
  tier int not null check (tier between 1 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index city_tiers_city_uniq on public.city_tiers (company_id, lower(trim(city)));

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name text not null check (length(trim(name)) between 2 and 60),
  -- amount: the employee enters it; mileage: km x rate; per_diem: days x the table value.
  kind text not null default 'amount' check (kind in ('amount', 'mileage', 'per_diem')),
  requires_receipt boolean not null default true,
  travel boolean not null default false,
  taxable boolean not null default false,
  itc_eligible boolean not null default false,
  tax_reviewed_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

create table public.expense_limits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  category_id uuid not null,
  grade text check (grade is null or length(trim(grade)) between 1 and 40),
  city_tier int check (city_tier is null or city_tier between 1 and 3),
  amount numeric(14, 2) not null check (amount > 0),
  per text not null check (per in ('day', 'night', 'claim', 'month')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, company_id) references public.expense_categories (id, company_id)
);
create unique index expense_limits_uniq on public.expense_limits (category_id, lower(coalesce(grade, '')), coalesce(city_tier, 0));

create table public.travel_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  purpose text not null check (length(trim(purpose)) between 3 and 300 and private.no_aadhaar(purpose)),
  from_city text not null check (length(trim(from_city)) between 2 and 60),
  to_city text not null check (length(trim(to_city)) between 2 and 60),
  depart_on date not null,
  return_on date not null,
  mode text not null check (mode in ('air', 'rail', 'bus', 'car', 'other')),
  estimated_cost numeric(14, 2) check (estimated_cost is null or estimated_cost >= 0),
  advance_requested numeric(14, 2) check (advance_requested is null or advance_requested > 0),
  project_id uuid,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected', 'cancelled', 'completed')),
  approver_id uuid,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(trim(decision_note)) between 1 and 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (project_id, company_id) references public.projects (id, company_id),
  check (return_on >= depart_on)
);
create index travel_requests_employee_idx on public.travel_requests (employee_id);
create index travel_requests_company_idx on public.travel_requests (company_id, status);

create table public.advances (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  travel_request_id uuid not null unique,
  amount numeric(14, 2) not null check (amount > 0),
  issued_on date not null,
  issued_by uuid default auth.uid() references public.profiles (id),
  reference text check (reference is null or length(trim(reference)) between 1 and 60),
  status text not null default 'open' check (status in ('open', 'settled', 'recovered')),
  settled_amount numeric(14, 2) not null default 0 check (settled_amount >= 0),
  settled_claim_id uuid,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (travel_request_id, company_id) references public.travel_requests (id, company_id)
);
create index advances_employee_idx on public.advances (employee_id);

create table public.expense_claims (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  employee_id uuid not null,
  travel_request_id uuid,
  title text not null check (length(trim(title)) between 3 and 120 and private.no_aadhaar(title)),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'finance_checked', 'rejected', 'reimbursed', 'cancelled')),
  total numeric(14, 2) not null default 0,
  approved_total numeric(14, 2),
  approver_id uuid,
  submitted_at timestamptz,
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(trim(decision_note)) between 1 and 500),
  finance_by uuid references public.profiles (id),
  finance_at timestamptz,
  finance_note text check (finance_note is null or length(trim(finance_note)) between 1 and 500),
  window_reopened_reason text check (window_reopened_reason is null or length(trim(window_reopened_reason)) between 3 and 300),
  window_reopened_by uuid references public.profiles (id),
  reimbursed_via text check (reimbursed_via is null or reimbursed_via in ('payroll', 'bank')),
  reimbursed_amount numeric(14, 2),
  advance_id uuid,
  reimbursed_on date,
  reimbursement_ref text check (reimbursement_ref is null or length(trim(reimbursement_ref)) between 3 and 60),
  payroll_adjustment_id uuid references public.payroll_adjustments (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id),
  foreign key (travel_request_id, company_id) references public.travel_requests (id, company_id),
  foreign key (approver_id, company_id) references public.memberships (id, company_id),
  foreign key (advance_id, company_id) references public.advances (id, company_id),
  check ((status = 'reimbursed') = (reimbursed_on is not null))
);
create index expense_claims_employee_idx on public.expense_claims (employee_id);
create index expense_claims_company_idx on public.expense_claims (company_id, status);
create index expense_claims_approver_idx on public.expense_claims (approver_id);

alter table public.advances add foreign key (settled_claim_id, company_id) references public.expense_claims (id, company_id);

create table public.expense_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  claim_id uuid not null,
  spent_on date not null,
  category_id uuid not null,
  description text not null check (length(trim(description)) between 2 and 300 and private.no_aadhaar(description)),
  city text check (city is null or length(trim(city)) between 2 and 60),
  city_tier int not null check (city_tier between 1 and 3),
  units numeric(6, 2) not null default 1 check (units > 0 and units <= 60),
  amount numeric(14, 2) not null check (amount > 0),
  km numeric(8, 1) check (km is null or km > 0),
  vehicle text check (vehicle is null or vehicle in ('two_wheeler', 'car_petrol', 'car_diesel', 'ev')),
  limit_amount numeric(14, 2),
  over_limit boolean not null default false,
  justification text check (justification is null or (length(trim(justification)) between 3 and 500
                                                      and private.no_aadhaar(justification))),
  receipt_path text,
  receipt_hash text check (receipt_hash is null or receipt_hash ~ '^[0-9a-f]{64}$'),
  receipt_type text check (receipt_type is null or receipt_type in ('application/pdf', 'image/png', 'image/jpeg')),
  vendor_name text check (vendor_name is null or length(trim(vendor_name)) between 2 and 120),
  vendor_gstin text check (vendor_gstin is null or vendor_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  invoice_no text check (invoice_no is null or length(trim(invoice_no)) between 1 and 40),
  gst_amount numeric(14, 2) check (gst_amount is null or gst_amount >= 0),
  company_gstin_on_bill boolean not null default false,
  approved_amount numeric(14, 2) check (approved_amount is null or approved_amount >= 0),
  project_id uuid,
  -- false once the claim is rejected or cancelled: its receipt and invoice may then be claimed again.
  live boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (claim_id, company_id) references public.expense_claims (id, company_id),
  foreign key (category_id, company_id) references public.expense_categories (id, company_id),
  foreign key (project_id, company_id) references public.projects (id, company_id),
  check (gst_amount is null or gst_amount <= amount),
  check (approved_amount is null or approved_amount <= amount),
  check (not over_limit or justification is not null),
  check ((receipt_path is null) = (receipt_hash is null))
);
create index expense_lines_claim_idx on public.expense_lines (claim_id);
create unique index expense_lines_receipt_once on public.expense_lines (company_id, receipt_hash)
  where live and receipt_hash is not null;
create unique index expense_lines_invoice_once on public.expense_lines (company_id, vendor_gstin, upper(trim(invoice_no)))
  where live and vendor_gstin is not null and invoice_no is not null;

-- ---------------------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------------------

create trigger set_updated_at before update on public.expense_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.city_tiers for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expense_categories for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expense_limits for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.travel_requests for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.advances for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expense_claims for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expense_lines for each row execute function private.set_updated_at();

create trigger no_delete before delete on public.expense_categories for each row execute function private.no_delete();
create trigger no_delete before delete on public.travel_requests for each row execute function private.no_delete();
create trigger no_delete before delete on public.advances for each row execute function private.no_delete();
create trigger no_delete before delete on public.expense_claims for each row execute function private.no_delete();

-- Users have no write grant on expense_lines: lines change only through the claim functions below, and a draft's
-- owner may remove a line (remove_expense_line).

create trigger audit after insert or update on public.expense_settings for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.city_tiers for each row execute function private.audit_row();
create trigger audit after insert or update on public.expense_categories for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.expense_limits for each row execute function private.audit_row();
create trigger audit after insert or update on public.travel_requests for each row execute function private.audit_row();
create trigger audit after insert or update on public.advances for each row execute function private.audit_row();
create trigger audit after insert or update on public.expense_claims for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.expense_lines for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------------------
-- Who sees what
-- ---------------------------------------------------------------------------------------------------------

-- Claims I made, and claims waiting for (or decided by) me as the approver.
create or replace function private.my_visible_claim_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.expense_claims c
  where c.employee_id in (select private.my_employee_ids()) or c.approver_id in (select private.my_membership_ids());
$$;

alter table public.expense_settings enable row level security;
alter table public.city_tiers enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expense_limits enable row level security;
alter table public.travel_requests enable row level security;
alter table public.advances enable row level security;
alter table public.expense_claims enable row level security;
alter table public.expense_lines enable row level security;

create policy expense_settings_select on public.expense_settings for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy expense_settings_update on public.expense_settings for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy city_tiers_select on public.city_tiers for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy city_tiers_insert on public.city_tiers for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy city_tiers_update on public.city_tiers for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));
create policy city_tiers_delete on public.city_tiers for delete to authenticated
  using (company_id in (select private.my_admin_company_ids()));

create policy expense_categories_select on public.expense_categories for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy expense_categories_insert on public.expense_categories for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy expense_categories_update on public.expense_categories for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));

create policy expense_limits_select on public.expense_limits for select to authenticated
  using (company_id in (select private.my_member_company_ids() union select private.my_support_company_ids()));
create policy expense_limits_insert on public.expense_limits for insert to authenticated
  with check (company_id in (select private.my_admin_company_ids()));
create policy expense_limits_update on public.expense_limits for update to authenticated
  using (company_id in (select private.my_admin_company_ids())) with check (company_id in (select private.my_admin_company_ids()));
create policy expense_limits_delete on public.expense_limits for delete to authenticated
  using (company_id in (select private.my_admin_company_ids()));

create policy travel_requests_select on public.travel_requests for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_employee_ids())
         or approver_id in (select private.my_membership_ids()));

create policy advances_select on public.advances for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or employee_id in (select private.my_employee_ids()));

create policy expense_claims_select on public.expense_claims for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or id in (select private.my_visible_claim_ids()));

create policy expense_lines_select on public.expense_lines for select to authenticated
  using (company_id in (select private.my_admin_company_ids() union select private.my_support_company_ids())
         or claim_id in (select private.my_visible_claim_ids()));

revoke all on public.expense_settings, public.city_tiers, public.expense_categories, public.expense_limits,
  public.travel_requests, public.advances, public.expense_claims, public.expense_lines from anon, authenticated;
grant select on public.expense_settings, public.city_tiers, public.expense_categories, public.expense_limits,
  public.travel_requests, public.advances, public.expense_claims, public.expense_lines to authenticated;
grant update (claim_window_days, receipt_required_above, require_finance_check, trip_approval_required, mileage_rates,
              company_gstins)
  on public.expense_settings to authenticated;
grant insert (company_id, city, state, tier), update (city, state, tier), delete on public.city_tiers to authenticated;
grant insert (company_id, code, name, kind, requires_receipt, travel, taxable, itc_eligible, tax_reviewed_on, active),
      update (name, requires_receipt, travel, taxable, itc_eligible, tax_reviewed_on, active)
  on public.expense_categories to authenticated;
grant insert (company_id, category_id, grade, city_tier, amount, per), update (amount, per), delete
  on public.expense_limits to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Defaults: categories (tax and GST flags for the accountant to confirm), city tiers, starting limits
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.create_expense_defaults(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cat uuid;
  c record;
begin
  insert into public.expense_settings (company_id) values (p_company_id) on conflict do nothing;

  insert into public.expense_categories (company_id, code, name, kind, requires_receipt, travel, itc_eligible)
  values
    (p_company_id, 'air', 'Air travel', 'amount', true, true, true),
    (p_company_id, 'rail', 'Train', 'amount', true, true, true),
    (p_company_id, 'bus', 'Bus', 'amount', true, true, false),
    (p_company_id, 'cab', 'Taxi / cab', 'amount', false, false, false),
    (p_company_id, 'own_vehicle', 'Own vehicle (per km)', 'mileage', false, false, false),
    (p_company_id, 'hotel', 'Hotel', 'amount', true, true, true),
    (p_company_id, 'meals', 'Meals', 'amount', true, false, false),
    (p_company_id, 'per_diem', 'Daily allowance (per diem)', 'per_diem', false, true, false),
    (p_company_id, 'local_conveyance', 'Local conveyance', 'amount', false, false, false),
    (p_company_id, 'phone_internet', 'Phone and internet', 'amount', true, false, true),
    (p_company_id, 'client_meeting', 'Client meeting', 'amount', true, false, false),
    (p_company_id, 'visa_fees', 'Visa and passport fees', 'amount', true, true, false),
    (p_company_id, 'other', 'Other', 'amount', true, false, false)
  on conflict (company_id, code) do nothing;

  insert into public.city_tiers (company_id, city, state, tier)
  select p_company_id, x.city, x.state, x.tier
  from (values
    ('Delhi', 'DL', 1), ('New Delhi', 'DL', 1), ('Mumbai', 'MH', 1), ('Kolkata', 'WB', 1), ('Chennai', 'TN', 1),
    ('Bengaluru', 'KA', 1), ('Bangalore', 'KA', 1), ('Hyderabad', 'TG', 1), ('Pune', 'MH', 1), ('Ahmedabad', 'GJ', 1),
    ('Jaipur', 'RJ', 2), ('Lucknow', 'UP', 2), ('Chandigarh', 'CH', 2), ('Bhopal', 'MP', 2), ('Indore', 'MP', 2),
    ('Nagpur', 'MH', 2), ('Surat', 'GJ', 2), ('Vadodara', 'GJ', 2), ('Kochi', 'KL', 2), ('Thiruvananthapuram', 'KL', 2),
    ('Coimbatore', 'TN', 2), ('Visakhapatnam', 'AP', 2), ('Bhubaneswar', 'OD', 2), ('Patna', 'BR', 2),
    ('Ranchi', 'JH', 2), ('Guwahati', 'AS', 2), ('Dehradun', 'UK', 2), ('Raipur', 'CG', 2), ('Gandhinagar', 'GJ', 2),
    ('Noida', 'UP', 2), ('Gurugram', 'HR', 2), ('Gurgaon', 'HR', 2), ('Ghaziabad', 'UP', 2), ('Faridabad', 'HR', 2),
    ('Navi Mumbai', 'MH', 2), ('Thane', 'MH', 2), ('Mysuru', 'KA', 2), ('Mangaluru', 'KA', 2), ('Nashik', 'MH', 2),
    ('Vijayawada', 'AP', 2), ('Madurai', 'TN', 2), ('Ludhiana', 'PB', 2), ('Amritsar', 'PB', 2), ('Kanpur', 'UP', 2),
    ('Varanasi', 'UP', 2), ('Agra', 'UP', 2), ('Srinagar', 'JK', 2), ('Jammu', 'JK', 2), ('Shimla', 'HP', 2),
    ('Panaji', 'GA', 2), ('Puducherry', 'PY', 2)
  ) as x (city, state, tier)
  on conflict do nothing;

  -- Starting limits for everyone (no grade): replace with the company's policy.
  for c in select * from (values
      ('hotel', 1, 4000, 'night'), ('hotel', 2, 3000, 'night'), ('hotel', 3, 2000, 'night'),
      ('per_diem', 1, 1000, 'day'), ('per_diem', 2, 800, 'day'), ('per_diem', 3, 600, 'day'),
      ('meals', 1, 1000, 'day'), ('meals', 2, 800, 'day'), ('meals', 3, 600, 'day'),
      ('local_conveyance', null, 1000, 'day'), ('phone_internet', null, 1000, 'month')
    ) as x (code, tier, amount, per)
  loop
    select id into v_cat from public.expense_categories where company_id = p_company_id and code = c.code;
    insert into public.expense_limits (company_id, category_id, grade, city_tier, amount, per)
    values (p_company_id, v_cat, null, c.tier, c.amount, c.per)
    on conflict do nothing;
  end loop;
end;
$$;

create or replace function private.companies_expense_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_expense_defaults(new.id);
  return null;
end;
$$;
create trigger expense_defaults after insert on public.companies
  for each row execute function private.companies_expense_defaults();

select private.create_expense_defaults(id) from public.companies;

-- ---------------------------------------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------------------------------------

create or replace function private.city_tier_of(p_company uuid, p_city text)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select t.tier from public.city_tiers t
                   where t.company_id = p_company and lower(trim(t.city)) = lower(trim(p_city))), 3);
$$;

-- The most specific limit: grade and tier, then grade, then tier, then everyone.
create or replace function public.expense_limit_for(p_category uuid, p_grade text, p_tier int)
returns table (amount numeric, per text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.amount, l.per from public.expense_limits l
  where l.category_id = p_category
    and l.company_id in (select private.my_member_company_ids() union select private.my_support_company_ids())
    and (l.grade is null or lower(l.grade) = lower(trim(p_grade)))
    and (l.city_tier is null or l.city_tier = p_tier)
  order by (l.grade is not null)::int * 2 + (l.city_tier is not null)::int desc
  limit 1;
$$;

create or replace function private.require_expense_admin(p_company uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_company is null or not public.is_company_admin(p_company) then
    raise exception 'Only an admin can do this' using errcode = '42501';
  end if;
end;
$$;

-- The claim as its owner, for editing: it must be theirs and still a draft.
create or replace function private.own_draft_claim(p_claim uuid)
returns public.expense_claims
language plpgsql
security definer
set search_path = ''
as $$
declare v public.expense_claims;
begin
  select * into v from public.expense_claims where id = p_claim for update;
  if v.id is null or v.employee_id not in (select private.my_employee_ids()) then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'Only a draft claim can be changed' using errcode = 'P0001', hint = 'claim_not_draft';
  end if;
  return v;
end;
$$;

create or replace function private.refresh_claim_total(p_claim uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.expense_claims c
  set total = coalesce((select sum(l.amount) from public.expense_lines l where l.claim_id = c.id), 0)
  where c.id = p_claim;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Trips and advances
-- ---------------------------------------------------------------------------------------------------------

create or replace function public.request_travel(
  p_company_id uuid, p_purpose text, p_from_city text, p_to_city text, p_depart_on date, p_return_on date, p_mode text,
  p_estimated_cost numeric default null, p_advance_requested numeric default null, p_project_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company_id);
  v_approver uuid;
  v_id uuid;
begin
  if v_emp is null then
    raise exception 'You need an employee record in this company' using errcode = '42501';
  end if;
  if p_return_on < p_depart_on then
    raise exception 'The return date is before the departure' using errcode = 'P0001';
  end if;
  v_approver := public.approver_for(v_emp);
  if v_approver is null then
    raise exception 'No one can approve your request yet. Ask an admin to set your manager.' using errcode = 'P0001',
      hint = 'no_approver';
  end if;
  insert into public.travel_requests (company_id, employee_id, purpose, from_city, to_city, depart_on, return_on, mode,
                                      estimated_cost, advance_requested, project_id, approver_id)
  values (p_company_id, v_emp, trim(p_purpose), trim(p_from_city), trim(p_to_city), p_depart_on, p_return_on, p_mode,
          round(p_estimated_cost, 2), round(p_advance_requested, 2), p_project_id, v_approver)
  returning id into v_id;
  perform private.notify(p_company_id, (select user_id from public.memberships where id = v_approver),
    'expenses.trip_request', 'A trip request is waiting for your decision', '/approvals');
  return v_id;
end;
$$;

create or replace function public.decide_travel_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.travel_requests;
  v_me uuid;
begin
  select * into v from public.travel_requests where id = p_request_id for update;
  if v.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_me := private.my_membership(v.company_id);
  if v_me is null or not (v.approver_id = v_me or public.is_company_admin(v.company_id)) then
    raise exception 'You cannot decide this request' using errcode = '42501';
  end if;
  if v.employee_id in (select private.my_employee_ids()) then
    raise exception 'You cannot decide your own request' using errcode = '42501', hint = 'self_approval';
  end if;
  if v.status <> 'submitted' then
    raise exception 'This request has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if not p_approve and length(trim(coalesce(p_note, ''))) < 1 then
    raise exception 'Give a reason for rejecting' using errcode = 'P0001', hint = 'reason_required';
  end if;
  update public.travel_requests
  set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
      decision_note = nullif(trim(p_note), '')
  where id = v.id;
  perform private.notify(v.company_id, private.employee_user(v.employee_id), 'expenses.trip_decided',
    'Your trip to ' || v.to_city || ' was ' || case when p_approve then 'approved' else 'rejected' end, '/expenses');
end;
$$;

create or replace function public.cancel_travel_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.travel_requests;
begin
  select * into v from public.travel_requests where id = p_request_id for update;
  if v.id is null or v.employee_id not in (select private.my_employee_ids()) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if v.status not in ('submitted', 'approved') then
    raise exception 'This trip is closed' using errcode = 'P0001', hint = 'already_decided';
  end if;
  if exists (select 1 from public.advances a where a.travel_request_id = v.id)
     or exists (select 1 from public.expense_claims c where c.travel_request_id = v.id and c.status <> 'cancelled') then
    raise exception 'This trip has an advance or a claim; it cannot be cancelled' using errcode = 'P0001', hint = 'trip_in_use';
  end if;
  update public.travel_requests set status = 'cancelled' where id = v.id;
end;
$$;

create or replace function public.issue_travel_advance(p_request_id uuid, p_amount numeric, p_issued_on date, p_reference text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.travel_requests;
  v_id uuid;
begin
  select * into v from public.travel_requests where id = p_request_id for update;
  perform private.require_expense_admin(v.company_id);
  if v.status <> 'approved' then
    raise exception 'An advance can be issued only for an approved trip' using errcode = 'P0001', hint = 'trip_not_approved';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter the amount given' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.advances a where a.travel_request_id = v.id) then
    raise exception 'An advance was already issued for this trip' using errcode = 'P0001', hint = 'advance_exists';
  end if;
  insert into public.advances (company_id, employee_id, travel_request_id, amount, issued_on, reference)
  values (v.company_id, v.employee_id, v.id, round(p_amount, 2), coalesce(p_issued_on, private.company_today(v.company_id)),
          nullif(trim(p_reference), ''))
  returning id into v_id;
  perform private.notify(v.company_id, private.employee_user(v.employee_id), 'expenses.advance',
    'A travel advance was issued for your trip to ' || v.to_city, '/expenses');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Claims
-- ---------------------------------------------------------------------------------------------------------

-- Create (p_claim_id null) or rename a draft claim. A trip, if given, must be the caller's and approved.
create or replace function public.save_expense_claim(p_company_id uuid, p_claim_id uuid, p_title text, p_travel_request_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp uuid := public.my_employee_id(p_company_id);
  v public.expense_claims;
  v_id uuid;
begin
  if v_emp is null then
    raise exception 'You need an employee record in this company' using errcode = '42501';
  end if;
  if p_travel_request_id is not null and not exists (
    select 1 from public.travel_requests t
    where t.id = p_travel_request_id and t.employee_id = v_emp and t.status in ('approved', 'completed')
  ) then
    raise exception 'Choose one of your approved trips' using errcode = 'P0001', hint = 'trip_not_approved';
  end if;
  if p_claim_id is null then
    insert into public.expense_claims (company_id, employee_id, title, travel_request_id)
    values (p_company_id, v_emp, trim(p_title), p_travel_request_id)
    returning id into v_id;
    return v_id;
  end if;
  v := private.own_draft_claim(p_claim_id);
  update public.expense_claims set title = trim(p_title), travel_request_id = p_travel_request_id where id = v.id;
  return v.id;
end;
$$;

-- Add (p_line_id null) or change a line. Amounts for mileage and per diem are computed here, never taken from
-- the caller; the limit is looked up for the employee's grade and the city's tier.
create or replace function public.save_expense_line(p_claim_id uuid, p_line_id uuid, p_line jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.expense_claims;
  v_set public.expense_settings;
  v_cat public.expense_categories;
  v_grade text;
  v_on date;
  v_today date;
  v_city text;
  v_tier int;
  v_units numeric;
  v_amount numeric;
  v_km numeric;
  v_vehicle text;
  v_rate numeric;
  v_limit numeric;
  v_per text;
  v_used numeric;
  v_limit_amount numeric;
  v_over boolean;
  v_just text;
  v_gst numeric;
  v_id uuid;
begin
  v_claim := private.own_draft_claim(p_claim_id);
  if p_line_id is not null and not exists (select 1 from public.expense_lines where id = p_line_id and claim_id = v_claim.id) then
    raise exception 'Line not found' using errcode = '42501';
  end if;
  select * into v_set from public.expense_settings where company_id = v_claim.company_id;
  select * into v_cat from public.expense_categories
  where id = nullif(p_line ->> 'category_id', '')::uuid and company_id = v_claim.company_id and active;
  if v_cat.id is null then
    raise exception 'Choose a category' using errcode = 'P0001';
  end if;
  select grade into v_grade from public.employees where id = v_claim.employee_id;

  v_on := nullif(p_line ->> 'spent_on', '')::date;
  v_today := private.company_today(v_claim.company_id);
  if v_on is null or v_on > v_today then
    raise exception 'Enter the date of the expense (not in the future)' using errcode = 'P0001';
  end if;
  if v_on < v_today - v_set.claim_window_days and v_claim.window_reopened_reason is null then
    raise exception 'Expenses older than % days cannot be claimed; ask an admin to reopen the claim', v_set.claim_window_days
      using errcode = 'P0001', hint = 'claim_window';
  end if;

  v_city := nullif(trim(p_line ->> 'city'), '');
  v_tier := private.city_tier_of(v_claim.company_id, v_city);
  v_units := coalesce(nullif(p_line ->> 'units', '')::numeric, 1);
  if v_units <= 0 or v_units > 60 then
    raise exception 'Days or nights must be between 1 and 60' using errcode = 'P0001';
  end if;
  select l.amount, l.per into v_limit, v_per from public.expense_limit_for(v_cat.id, v_grade, v_tier) l;

  if v_cat.kind = 'mileage' then
    v_km := nullif(p_line ->> 'km', '')::numeric;
    v_vehicle := nullif(p_line ->> 'vehicle', '');
    v_rate := (v_set.mileage_rates ->> v_vehicle)::numeric;
    if v_km is null or v_km <= 0 or v_km > 5000 then
      raise exception 'Enter the distance in km' using errcode = 'P0001';
    end if;
    if v_rate is null then
      raise exception 'Choose the vehicle' using errcode = 'P0001';
    end if;
    v_km := round(v_km, 1);
    v_amount := round(v_km * v_rate, 2);
    v_units := 1;
    v_limit := null;
  elsif v_cat.kind = 'per_diem' then
    if v_limit is null then
      raise exception 'No daily allowance is set for your grade and this city' using errcode = 'P0001', hint = 'no_per_diem';
    end if;
    v_amount := round(v_limit * v_units, 2);
    v_limit := null;
  else
    v_amount := round(nullif(p_line ->> 'amount', '')::numeric, 2);
    if v_amount is null or v_amount <= 0 then
      raise exception 'Enter the amount' using errcode = 'P0001';
    end if;
  end if;

  -- The limit for this line: per day or night times the units; per claim as is; per month less what the
  -- employee already claimed in that category and month on other live lines.
  if v_limit is not null then
    if v_per in ('day', 'night') then
      v_limit_amount := round(v_limit * v_units, 2);
    elsif v_per = 'claim' then
      v_limit_amount := v_limit;
    else
      select coalesce(sum(l.amount), 0) into v_used
      from public.expense_lines l join public.expense_claims c on c.id = l.claim_id
      where c.employee_id = v_claim.employee_id and l.category_id = v_cat.id and l.live
        and date_trunc('month', l.spent_on) = date_trunc('month', v_on) and l.id is distinct from p_line_id;
      v_limit_amount := greatest(v_limit - v_used, 0);
    end if;
  end if;
  v_over := v_limit_amount is not null and v_amount > v_limit_amount;
  v_just := nullif(trim(p_line ->> 'justification'), '');
  if v_over and v_just is null then
    raise exception 'This is above the limit of %; explain why', to_char(v_limit_amount, 'FM99999999990.00')
      using errcode = 'P0001', hint = 'over_limit';
  end if;
  v_gst := nullif(p_line ->> 'gst_amount', '')::numeric;
  if v_gst is not null and (v_gst < 0 or v_gst > v_amount) then
    raise exception 'The GST amount cannot be more than the amount' using errcode = 'P0001';
  end if;

  begin
    if p_line_id is null then
      insert into public.expense_lines (company_id, claim_id, spent_on, category_id, description, city, city_tier, units,
        amount, km, vehicle, limit_amount, over_limit, justification, vendor_name, vendor_gstin, invoice_no, gst_amount,
        company_gstin_on_bill, project_id)
      values (v_claim.company_id, v_claim.id, v_on, v_cat.id, trim(p_line ->> 'description'), v_city, v_tier, v_units,
        v_amount, v_km, v_vehicle, v_limit_amount, v_over, v_just, nullif(trim(p_line ->> 'vendor_name'), ''),
        upper(nullif(trim(p_line ->> 'vendor_gstin'), '')), nullif(trim(p_line ->> 'invoice_no'), ''), round(v_gst, 2),
        coalesce((p_line ->> 'company_gstin_on_bill')::boolean, false), nullif(p_line ->> 'project_id', '')::uuid)
      returning id into v_id;
    else
      update public.expense_lines
      set spent_on = v_on, category_id = v_cat.id, description = trim(p_line ->> 'description'), city = v_city,
          city_tier = v_tier, units = v_units, amount = v_amount, km = v_km, vehicle = v_vehicle,
          limit_amount = v_limit_amount, over_limit = v_over, justification = v_just,
          vendor_name = nullif(trim(p_line ->> 'vendor_name'), ''), vendor_gstin = upper(nullif(trim(p_line ->> 'vendor_gstin'), '')),
          invoice_no = nullif(trim(p_line ->> 'invoice_no'), ''), gst_amount = round(v_gst, 2),
          company_gstin_on_bill = coalesce((p_line ->> 'company_gstin_on_bill')::boolean, false),
          project_id = nullif(p_line ->> 'project_id', '')::uuid
      where id = p_line_id
      returning id into v_id;
    end if;
  exception when unique_violation then
    raise exception 'This vendor invoice has already been claimed' using errcode = 'P0001', hint = 'duplicate_invoice';
  end;
  perform private.refresh_claim_total(v_claim.id);
  return v_id;
end;
$$;

create or replace function public.attach_expense_receipt(p_line_id uuid, p_path text, p_hash text, p_type text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.expense_lines;
begin
  select * into v_line from public.expense_lines where id = p_line_id;
  if v_line.id is null then
    raise exception 'Line not found' using errcode = '42501';
  end if;
  perform private.own_draft_claim(v_line.claim_id);
  if p_path is null or p_path !~ ('^' || v_line.company_id || '/') then
    raise exception 'Upload the receipt again' using errcode = 'P0001';
  end if;
  begin
    update public.expense_lines set receipt_path = p_path, receipt_hash = lower(p_hash), receipt_type = p_type
    where id = v_line.id;
  exception when unique_violation then
    raise exception 'This receipt has already been claimed' using errcode = 'P0001', hint = 'duplicate_receipt';
  end;
end;
$$;

-- Is this receipt already on a live line in the company? (Checked before the file is stored.)
create or replace function public.expense_receipt_claimed(p_company_id uuid, p_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.expense_lines l
                 where l.company_id = p_company_id and l.receipt_hash = lower(p_hash) and l.live)
    and public.my_employee_id(p_company_id) is not null;
$$;

create or replace function public.remove_expense_line(p_line_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_line public.expense_lines;
begin
  select * into v_line from public.expense_lines where id = p_line_id;
  if v_line.id is null then
    raise exception 'Line not found' using errcode = '42501';
  end if;
  perform private.own_draft_claim(v_line.claim_id);
  delete from public.expense_lines where id = v_line.id;
  perform private.refresh_claim_total(v_line.claim_id);
end;
$$;

create or replace function public.reopen_claim_window(p_claim_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.expense_claims;
begin
  select * into v from public.expense_claims where id = p_claim_id for update;
  perform private.require_expense_admin(v.company_id);
  if v.status <> 'draft' then
    raise exception 'Only a draft claim can be reopened' using errcode = 'P0001', hint = 'claim_not_draft';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give a reason' using errcode = 'P0001', hint = 'reason_required';
  end if;
  update public.expense_claims set window_reopened_reason = trim(p_reason), window_reopened_by = auth.uid() where id = v.id;
end;
$$;

create or replace function public.submit_expense_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.expense_claims;
  v_set public.expense_settings;
  v_approver uuid;
  v_missing int;
begin
  v := private.own_draft_claim(p_claim_id);
  select * into v_set from public.expense_settings where company_id = v.company_id;
  if not exists (select 1 from public.expense_lines where claim_id = v.id) then
    raise exception 'Add at least one expense' using errcode = 'P0001', hint = 'no_lines';
  end if;
  select count(*) into v_missing
  from public.expense_lines l join public.expense_categories c on c.id = l.category_id
  where l.claim_id = v.id and l.receipt_hash is null and c.kind = 'amount'
    and (c.requires_receipt or l.amount > v_set.receipt_required_above);
  if v_missing > 0 then
    raise exception '% expense(s) need a receipt', v_missing using errcode = 'P0001', hint = 'receipt_required';
  end if;
  if v_set.trip_approval_required and v.travel_request_id is null and exists (
    select 1 from public.expense_lines l join public.expense_categories c on c.id = l.category_id
    where l.claim_id = v.id and c.travel
  ) then
    raise exception 'Travel expenses need an approved trip: link the claim to one' using errcode = 'P0001',
      hint = 'trip_required';
  end if;
  v_approver := public.approver_for(v.employee_id);
  if v_approver is null then
    raise exception 'No one can approve your claim yet. Ask an admin to set your manager.' using errcode = 'P0001',
      hint = 'no_approver';
  end if;
  perform private.refresh_claim_total(v.id);
  update public.expense_claims set status = 'submitted', approver_id = v_approver, submitted_at = now() where id = v.id;
  perform private.notify(v.company_id, (select user_id from public.memberships where id = v_approver),
    'expenses.claim_submitted', 'An expense claim is waiting for your decision', '/approvals');
end;
$$;

-- p_lines: [{"id": "<line>", "approved_amount": 1234.50}]; lines not listed are approved in full.
create or replace function public.decide_expense_claim(p_claim_id uuid, p_approve boolean, p_lines jsonb default '[]',
                                                       p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.expense_claims;
  v_me uuid;
  x jsonb;
  v_amt numeric;
  v_total numeric;
  v_reduced boolean := false;
begin
  select * into v from public.expense_claims where id = p_claim_id for update;
  if v.id is null then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  v_me := private.my_membership(v.company_id);
  if v_me is null or not (v.approver_id = v_me or public.is_company_admin(v.company_id)) then
    raise exception 'You cannot decide this claim' using errcode = '42501';
  end if;
  if v.employee_id in (select private.my_employee_ids()) then
    raise exception 'You cannot approve your own claim' using errcode = '42501', hint = 'self_approval';
  end if;
  if v.status <> 'submitted' then
    raise exception 'This claim has already been decided' using errcode = 'P0001', hint = 'already_decided';
  end if;

  if not p_approve then
    if length(trim(coalesce(p_note, ''))) < 1 then
      raise exception 'Give a reason for rejecting' using errcode = 'P0001', hint = 'reason_required';
    end if;
    update public.expense_lines set live = false, approved_amount = 0 where claim_id = v.id;
    update public.expense_claims set status = 'rejected', approved_total = 0, decided_by = auth.uid(), decided_at = now(),
      decision_note = trim(p_note)
    where id = v.id;
  else
    update public.expense_lines set approved_amount = amount where claim_id = v.id;
    for x in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
      v_amt := round((x ->> 'approved_amount')::numeric, 2);
      if v_amt is null or v_amt < 0 then
        raise exception 'Enter the approved amount' using errcode = 'P0001';
      end if;
      if v_amt > (select amount from public.expense_lines where id = (x ->> 'id')::uuid and claim_id = v.id) then
        raise exception 'The approved amount cannot be more than claimed' using errcode = 'P0001', hint = 'above_claimed';
      end if;
      update public.expense_lines set approved_amount = v_amt where id = (x ->> 'id')::uuid and claim_id = v.id;
      if not found then
        raise exception 'Line not found' using errcode = 'P0001';
      end if;
    end loop;
    select sum(approved_amount), bool_or(approved_amount < amount) into v_total, v_reduced
    from public.expense_lines where claim_id = v.id;
    if v_total <= 0 then
      raise exception 'Nothing is approved: reject the claim instead' using errcode = 'P0001';
    end if;
    if v_reduced and length(trim(coalesce(p_note, ''))) < 1 then
      raise exception 'Say why some amounts were reduced' using errcode = 'P0001', hint = 'reason_required';
    end if;
    update public.expense_claims set status = 'approved', approved_total = v_total, decided_by = auth.uid(),
      decided_at = now(), decision_note = nullif(trim(p_note), '')
    where id = v.id;
  end if;
  perform private.notify(v.company_id, private.employee_user(v.employee_id), 'expenses.claim_decided',
    'Your claim "' || v.title || '" was ' || case when p_approve then 'approved' else 'rejected' end, '/expenses');
end;
$$;

-- With require_finance_check on, an admin other than the approver checks the approved claim.
create or replace function public.finance_check_claim(p_claim_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.expense_claims;
begin
  select * into v from public.expense_claims where id = p_claim_id for update;
  perform private.require_expense_admin(v.company_id);
  if not (select require_finance_check from public.expense_settings where company_id = v.company_id) then
    raise exception 'This company does not use a finance check' using errcode = 'P0001';
  end if;
  if v.status <> 'approved' then
    raise exception 'Only an approved claim can be checked' using errcode = 'P0001', hint = 'bad_status';
  end if;
  if v.employee_id in (select private.my_employee_ids()) then
    raise exception 'You cannot check your own claim' using errcode = '42501', hint = 'self_approval';
  end if;
  if v.decided_by = auth.uid() then
    raise exception 'The finance check must be done by someone other than the approver' using errcode = '42501',
      hint = 'same_person';
  end if;
  update public.expense_claims set status = 'finance_checked', finance_by = auth.uid(), finance_at = now(),
    finance_note = nullif(trim(p_note), '')
  where id = v.id;
end;
$$;

-- Settle the trip's advance and pay the rest: through payroll (p_month) or marked paid by bank (p_reference).
-- Net = approved total - advance. Negative: the employee returns the difference (payroll deduction or bank).
create or replace function public.reimburse_expense_claim(p_claim_id uuid, p_via text, p_month date default null,
                                                          p_reference text default null)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.expense_claims;
  v_finance boolean;
  v_adv public.advances;
  v_net numeric;
  v_adj uuid;
begin
  select * into v from public.expense_claims where id = p_claim_id for update;
  perform private.require_expense_admin(v.company_id);
  select require_finance_check into v_finance from public.expense_settings where company_id = v.company_id;
  if not (v.status = 'finance_checked' or (v.status = 'approved' and not v_finance)) then
    raise exception 'This claim is not ready to be reimbursed' using errcode = 'P0001', hint = 'bad_status';
  end if;
  if p_via not in ('payroll', 'bank') then
    raise exception 'Choose payroll or bank' using errcode = 'P0001';
  end if;
  if p_via = 'payroll' and p_month is null then
    raise exception 'Choose the payroll month' using errcode = 'P0001';
  end if;
  if p_via = 'bank' and length(trim(coalesce(p_reference, ''))) < 3 then
    raise exception 'Enter the bank transfer reference' using errcode = 'P0001';
  end if;
  if v.travel_request_id is not null then
    select * into v_adv from public.advances where travel_request_id = v.travel_request_id and status = 'open' for update;
  end if;
  v_net := v.approved_total - coalesce(v_adv.amount, 0);

  if p_via = 'payroll' and v_net > 0 then
    v_adj := public.add_payroll_adjustment(v.employee_id, p_month, left('Reimbursement: ' || v.title, 80), 'reimbursement',
      v_net, false, 'Expense claim ' || v.title);
  elsif p_via = 'payroll' and v_net < 0 then
    v_adj := public.add_payroll_adjustment(v.employee_id, p_month, 'Travel advance recovery', 'deduction', -v_net, false,
      'Unspent travel advance for ' || v.title);
  end if;
  if v_adv.id is not null then
    update public.advances
    set status = case when v_net < 0 then 'recovered' else 'settled' end, settled_amount = v_adv.amount,
        settled_claim_id = v.id, settled_at = now()
    where id = v_adv.id;
  end if;
  update public.expense_claims
  set status = 'reimbursed', reimbursed_via = p_via, reimbursed_amount = v_net, advance_id = v_adv.id,
      reimbursed_on = private.company_today(v.company_id), reimbursement_ref = nullif(trim(p_reference), ''),
      payroll_adjustment_id = v_adj
  where id = v.id;
  if v.travel_request_id is not null then
    update public.travel_requests set status = 'completed' where id = v.travel_request_id and status = 'approved';
  end if;
  perform private.notify(v.company_id, private.employee_user(v.employee_id), 'expenses.reimbursed',
    'Your claim "' || v.title || '" was ' || case when p_via = 'payroll' then 'added to payroll' else 'paid' end, '/expenses');
  return v_net;
end;
$$;

create or replace function public.cancel_expense_claim(p_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.expense_claims;
begin
  select * into v from public.expense_claims where id = p_claim_id for update;
  if v.id is null or v.employee_id not in (select private.my_employee_ids()) then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  if v.status not in ('draft', 'submitted') then
    raise exception 'This claim can no longer be cancelled' using errcode = 'P0001', hint = 'bad_status';
  end if;
  update public.expense_lines set live = false where claim_id = v.id;
  update public.expense_claims set status = 'cancelled' where id = v.id;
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
  private.my_report_ids(), private.my_visible_asset_ids(), private.my_visible_claim_ids(),
  private.valid_mileage_rates(jsonb), private.valid_company_gstins(jsonb)
  to authenticated;

revoke execute on function
  public.expense_limit_for(uuid, text, int),
  public.request_travel(uuid, text, text, text, date, date, text, numeric, numeric, uuid),
  public.decide_travel_request(uuid, boolean, text), public.cancel_travel_request(uuid),
  public.issue_travel_advance(uuid, numeric, date, text),
  public.save_expense_claim(uuid, uuid, text, uuid), public.save_expense_line(uuid, uuid, jsonb),
  public.attach_expense_receipt(uuid, text, text, text), public.expense_receipt_claimed(uuid, text),
  public.remove_expense_line(uuid), public.reopen_claim_window(uuid, text), public.submit_expense_claim(uuid),
  public.decide_expense_claim(uuid, boolean, jsonb, text), public.finance_check_claim(uuid, text),
  public.reimburse_expense_claim(uuid, text, date, text), public.cancel_expense_claim(uuid)
  from public, anon;
grant execute on function
  public.expense_limit_for(uuid, text, int),
  public.request_travel(uuid, text, text, text, date, date, text, numeric, numeric, uuid),
  public.decide_travel_request(uuid, boolean, text), public.cancel_travel_request(uuid),
  public.issue_travel_advance(uuid, numeric, date, text),
  public.save_expense_claim(uuid, uuid, text, uuid), public.save_expense_line(uuid, uuid, jsonb),
  public.attach_expense_receipt(uuid, text, text, text), public.expense_receipt_claimed(uuid, text),
  public.remove_expense_line(uuid), public.reopen_claim_window(uuid, text), public.submit_expense_claim(uuid),
  public.decide_expense_claim(uuid, boolean, jsonb, text), public.finance_check_claim(uuid, text),
  public.reimburse_expense_claim(uuid, text, date, text), public.cancel_expense_claim(uuid)
  to authenticated;
grant execute on all functions in schema public to service_role;
