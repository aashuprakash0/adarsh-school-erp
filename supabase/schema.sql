-- Adarsh Avasiya School ERP: core schema (Supabase / PostgreSQL)
-- Run in the Supabase SQL editor. Not yet run against a live database: test on a scratch project first.

create extension if not exists pgcrypto;

-- ---------- Reference tables ----------
create table academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,                       -- '2026-27'
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  check (end_date > start_date)
);
create unique index one_current_year on academic_years (is_current) where is_current;

create table classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order int not null default 0
);

create table vehicle_routes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true
);

create table fee_heads (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null check (category in ('school','hostel','vehicle','special')),
  is_active boolean not null default true
);

create table collection_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,                       -- Principal, Vice Principal, Director...
  is_active boolean not null default true
);

-- ---------- Students ----------
create table students (
  id uuid primary key default gen_random_uuid(),
  admission_no text not null unique,
  name text not null,
  class_id uuid not null references classes(id),
  section text,
  guardian_name text,
  phone text,
  address text,
  area text,
  is_hosteller boolean not null default false,
  vehicle_route_id uuid references vehicle_routes(id),
  status text not null default 'active' check (status in ('active','inactive','left')),
  created_at timestamptz not null default now(),
  -- Challenge 5: a hosteller can never have a vehicle route
  constraint hosteller_no_vehicle check (not (is_hosteller and vehicle_route_id is not null))
);
create index on students (class_id);

-- ---------- Fee configuration ----------
create table fee_structures (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references academic_years(id),
  fee_head_id uuid not null references fee_heads(id),
  class_id uuid references classes(id),            -- null = all classes
  route_id uuid references vehicle_routes(id),     -- vehicle fees only
  applies_to text not null default 'all' check (applies_to in ('all','day_scholar','hosteller')),
  amount numeric(12,2) not null check (amount >= 0),
  frequency text not null check (frequency in ('monthly','annual','one_time')),
  billing_month int check (billing_month between 1 and 12),  -- required for annual/one_time
  is_active boolean not null default true,
  check (frequency = 'monthly' or billing_month is not null)
);
create unique index fee_structure_unique on fee_structures (
  academic_year_id, fee_head_id,
  coalesce(class_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(route_id, '00000000-0000-0000-0000-000000000000'),
  applies_to
);

create table concessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id),
  academic_year_id uuid not null references academic_years(id),
  fee_head_id uuid not null references fee_heads(id),
  type text not null check (type in ('fixed','percent')),
  value numeric(12,2) not null check (value > 0),
  reason text not null,
  effective_from date not null,
  effective_to date,
  approved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (type <> 'percent' or value <= 100)
);

-- ---------- Charges (immutable snapshots) ----------
create table charges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id),
  academic_year_id uuid not null references academic_years(id),
  fee_head_id uuid not null references fee_heads(id),
  period date not null,                            -- first day of billing month
  due_date date not null,
  original_amount numeric(12,2) not null check (original_amount >= 0),
  concession_amount numeric(12,2) not null default 0 check (concession_amount >= 0),
  net_amount numeric(12,2) generated always as (original_amount - concession_amount) stored,
  created_at timestamptz not null default now(),
  check (concession_amount <= original_amount),
  -- Challenge 18: no duplicate charges
  unique (student_id, academic_year_id, fee_head_id, period)
);
create index on charges (student_id, due_date);

-- Challenge 21: generated charges keep their financial values
create function charges_immutable() returns trigger language plpgsql as $$
begin
  if new.student_id <> old.student_id or new.academic_year_id <> old.academic_year_id
     or new.fee_head_id <> old.fee_head_id or new.period <> old.period
     or new.original_amount <> old.original_amount
     or new.concession_amount <> old.concession_amount then
    raise exception 'Generated charges cannot be edited; post an adjustment instead';
  end if;
  return new;
end $$;
create trigger charges_no_edit before update on charges
  for each row execute function charges_immutable();

-- ---------- Payments ----------
create sequence receipt_seq;

create table payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default ('RCP-' || lpad(nextval('receipt_seq')::text, 6, '0')),
  student_id uuid not null references students(id),
  amount numeric(12,2) not null check (amount > 0),
  -- NOTE: your saved requirement said cash-only; this document says cash + UPI.
  -- For cash-only change to: check (payment_mode = 'cash')
  payment_mode text not null check (payment_mode in ('cash','upi')),
  collection_account_id uuid not null references collection_accounts(id),
  reference text,
  notes text,
  paid_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
create index on payments (student_id, paid_at);

create table payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id),
  charge_id uuid not null references charges(id),
  amount numeric(12,2) not null check (amount > 0),
  unique (payment_id, charge_id)
);
create index on payment_allocations (charge_id);

create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb
);

-- Today's date in India (server runs in UTC)
create function today_ist() returns date language sql stable as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- ---------- Balances ----------
create view charge_balances with (security_invoker = true) as
select c.*,
       c.net_amount - coalesce(sum(pa.amount), 0) as balance,
       coalesce(sum(pa.amount), 0) as paid
from charges c
left join payment_allocations pa on pa.charge_id = c.id
group by c.id;
-- Outstanding for a student = sum(balance) where due_date <= as-of date (future charges excluded, Challenge 10)

-- ---------- Security ----------
create table user_roles (
  user_id uuid primary key references auth.users(id),
  role text not null check (role in ('admin','accountant'))
);

create function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid());
$$;

do $$
declare t text;
begin
  foreach t in array array['academic_years','classes','vehicle_routes','fee_heads','collection_accounts',
    'students','fee_structures','concessions','charges','payments','payment_allocations','audit_log','user_roles']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy staff_all on %I for all to authenticated using (is_staff()) with check (is_staff())', t);
  end loop;
end $$;

-- ---------- Bill generation ----------
create function generate_charges(p_year uuid, p_period date) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_period date := date_trunc('month', p_period)::date;
  v_count int;
begin
  if not is_staff() then raise exception 'Not authorized'; end if;
  if not exists (select 1 from academic_years
                 where id = p_year and v_period >= date_trunc('month', start_date) and v_period <= end_date) then
    raise exception 'Period is outside the academic year';
  end if;

  with candidates as (
    select distinct on (s.id, fs.fee_head_id)
           s.id as student_id, fs.fee_head_id, fs.amount, fs.frequency
    from students s
    join fee_structures fs
      on fs.academic_year_id = p_year and fs.is_active
     and (fs.class_id is null or fs.class_id = s.class_id)
     and (fs.applies_to = 'all'
          or (fs.applies_to = 'hosteller' and s.is_hosteller)
          or (fs.applies_to = 'day_scholar' and not s.is_hosteller))
    join fee_heads fh on fh.id = fs.fee_head_id and fh.is_active
    where s.status = 'active'
      and (
           (fh.category = 'hostel'  and s.is_hosteller     and fs.frequency = 'monthly')   -- hostel includes school fee
        or (fh.category = 'school'  and not s.is_hosteller and fs.frequency = 'monthly')
        or (fh.category = 'vehicle' and not s.is_hosteller and fs.frequency = 'monthly'
            and s.vehicle_route_id is not null and fs.route_id = s.vehicle_route_id)
        or (fh.category = 'special' and fs.frequency in ('annual','one_time')
            and fs.billing_month = extract(month from v_period)::int)
      )
    order by s.id, fs.fee_head_id, fs.class_id nulls last
  )
  insert into charges (student_id, academic_year_id, fee_head_id, period, due_date, original_amount, concession_amount)
  select c.student_id, p_year, c.fee_head_id, v_period, v_period, c.amount,
         least(c.amount, coalesce((
           select sum(case k.type when 'fixed' then k.value else round(c.amount * k.value / 100, 2) end)
           from concessions k
           where k.student_id = c.student_id and k.academic_year_id = p_year
             and k.fee_head_id = c.fee_head_id
             and k.effective_from <= v_period
             and (k.effective_to is null or k.effective_to >= v_period)
         ), 0))
  from candidates c
  where c.frequency <> 'one_time'
     or not exists (select 1 from charges x
                    where x.student_id = c.student_id and x.fee_head_id = c.fee_head_id
                      and x.academic_year_id = p_year)
  on conflict (student_id, academic_year_id, fee_head_id, period) do nothing;

  get diagnostics v_count = row_count;
  insert into audit_log (user_id, action, entity, details)
    values (auth.uid(), 'generate_charges', 'charges', jsonb_build_object('period', v_period, 'created', v_count));
  return v_count;   -- 0 means already generated
end $$;

-- ---------- Atomic payment + oldest-due-first allocation ----------
create function record_payment(
  p_student uuid, p_amount numeric, p_mode text, p_account uuid,
  p_reference text default null, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_payment uuid; v_due numeric; v_left numeric := p_amount; v_alloc numeric; r record;
begin
  if not is_staff() then raise exception 'Not authorized'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;

  perform 1 from students where id = p_student for update;   -- serialise payments per student

  select coalesce(sum(balance), 0) into v_due
  from charge_balances where student_id = p_student and due_date <= today_ist();
  if p_amount > v_due then
    raise exception 'Payment % exceeds outstanding %', p_amount, v_due;
  end if;

  insert into payments (student_id, amount, payment_mode, collection_account_id, reference, notes, created_by)
  values (p_student, p_amount, p_mode, p_account, p_reference, p_notes, auth.uid())
  returning id into v_payment;

  for r in
    select id, balance from charge_balances
    where student_id = p_student and due_date <= today_ist() and balance > 0
    order by due_date, id
  loop
    exit when v_left <= 0;
    v_alloc := least(r.balance, v_left);
    insert into payment_allocations (payment_id, charge_id, amount) values (v_payment, r.id, v_alloc);
    v_left := v_left - v_alloc;
  end loop;

  insert into audit_log (user_id, action, entity, entity_id, details)
  values (auth.uid(), 'record_payment', 'payments', v_payment, jsonb_build_object('amount', p_amount, 'mode', p_mode));
  return v_payment;   -- any error above rolls back the whole payment
end $$;

-- ---------- Seed ----------
insert into academic_years (name, start_date, end_date, is_current) values ('2026-27', '2026-04-01', '2027-03-31', true);
insert into collection_accounts (name) values ('Principal'), ('Vice Principal'), ('Director');
insert into fee_heads (name, category) values
  ('School Fee','school'), ('Hostel Fee','hostel'), ('Vehicle Fee','vehicle'),
  ('Books','special'), ('Tie & Belt','special'), ('Republic Day','special'), ('Independence Day','special');

insert into classes (name, sort_order) values
  ('Nursery',1),('LKG',2),('UKG',3),('Class 1',4),('Class 2',5),('Class 3',6),('Class 4',7),('Class 5',8),
  ('Class 6',9),('Class 7',10),('Class 8',11),('Class 9',12),('Class 10',13);

-- ---------- Dashboard ----------
create function dashboard_stats(p_year uuid) returns json
language plpgsql security definer set search_path = public as $$
declare t date := today_ist(); m date := date_trunc('month', today_ist())::date;
begin
  if not is_staff() then raise exception 'Not authorized'; end if;
  return json_build_object(
    'expected',    (select coalesce(sum(net_amount),0) from charges where academic_year_id = p_year),
    'collected',   (select coalesce(sum(paid),0) from charge_balances where academic_year_id = p_year),
    'outstanding', (select coalesce(sum(balance),0) from charge_balances where academic_year_id = p_year and due_date <= t),
    'back_dues',   (select coalesce(sum(balance),0) from charge_balances where academic_year_id = p_year and due_date < m),
    'today',       (select coalesce(sum(amount),0) from payments where (paid_at at time zone 'Asia/Kolkata')::date = t),
    'month',       (select coalesce(sum(amount),0) from payments where (paid_at at time zone 'Asia/Kolkata')::date >= m),
    'cash',        (select coalesce(sum(pa.amount),0) from payment_allocations pa join payments p on p.id = pa.payment_id
                    join charges c on c.id = pa.charge_id where c.academic_year_id = p_year and p.payment_mode = 'cash'),
    'upi',         (select coalesce(sum(pa.amount),0) from payment_allocations pa join payments p on p.id = pa.payment_id
                    join charges c on c.id = pa.charge_id where c.academic_year_id = p_year and p.payment_mode = 'upi'),
    'by_head',     (select coalesce(json_agg(x order by x.name), '[]'::json) from (
                      select fh.name, sum(b.net_amount) expected, sum(b.paid) collected,
                             coalesce(sum(b.balance) filter (where b.due_date <= t), 0) outstanding
                      from charge_balances b join fee_heads fh on fh.id = b.fee_head_id
                      where b.academic_year_id = p_year group by fh.name) x),
    'by_class',    (select coalesce(json_agg(x order by x.sort_order), '[]'::json) from (
                      select cl.name, cl.sort_order, sum(b.net_amount) expected, sum(b.paid) collected,
                             coalesce(sum(b.balance) filter (where b.due_date <= t), 0) outstanding
                      from charge_balances b join students s on s.id = b.student_id join classes cl on cl.id = s.class_id
                      where b.academic_year_id = p_year group by cl.name, cl.sort_order) x)
  );
end $$;

-- After creating the admin user in Supabase Auth, grant access:
-- insert into user_roles (user_id, role) select id, 'admin' from auth.users where email = 'admin@adarshschool.com';
