-- Cars: the family's cars and everything that happens to them.
--
-- Four kinds of record, kept apart because they answer different questions:
--   car_observations  what WE noticed: a warning on the dash, a noise, a code a
--                     parts store read. Has a status (open → resolved).
--   car_visits        what a SHOP did: one row per visit / invoice, with the
--                     work done, the maintenance items it covered and the cost.
--   car_readings      what was MEASURED: brake pads %, tread, battery — numbers
--                     whose trend matters, usually taken at a visit.
--   car_documents     papers: title, registration, insurance, window sticker.
-- Odometer is never typed on its own: it is the highest mileage on any record.
-- Re-runnable.

create table if not exists cars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  year int,
  make text,
  model text,
  trim text,
  vin text,
  plate text,
  color text,
  purchased_on date,
  purchased_from text,
  purchase_mileage int,
  purchase_price decimal(10,2),
  sold_on date,
  sold_price decimal(10,2),
  -- Its service and repairs count in Mileage's "Spent on the car".
  in_business boolean not null default false,
  -- { "<service key>": { "miles": 5000, "months": 12 } }
  service_intervals jsonb not null default '{}'::jsonb,
  folder_url text,
  notes text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists car_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  car_id uuid not null references cars(id) on delete cascade,
  visit_on date not null,
  mileage int,
  shop text,
  kind text not null default 'Maintenance',
  system text not null default 'Routine maintenance',
  title text not null,
  -- One line per piece of work, as the invoice lists it.
  work text[] not null default '{}',
  -- Maintenance items this visit covered (keys in lib/cars.ts SERVICE_ITEMS).
  services text[] not null default '{}',
  cost decimal(10,2),
  invoice_no text,
  document_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table car_visits drop constraint if exists car_visits_kind_check;
alter table car_visits add constraint car_visits_kind_check
  check (kind in ('Maintenance', 'Repair', 'Diagnosis', 'Inspection', 'Accessory'));

create table if not exists car_observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  car_id uuid not null references cars(id) on delete cascade,
  observed_on date not null,
  observed_time text,
  mileage int,
  kind text not null default 'Warning',
  system text not null default 'Other',
  -- Exactly what the dash said, or what was felt / heard.
  message text not null,
  codes text[] not null default '{}',
  context text,
  temp_f int,
  photo_url text,
  document_url text,
  status text not null default 'Open',
  visit_id uuid references car_visits(id) on delete set null,
  resolution text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table car_observations drop constraint if exists car_observations_kind_check;
alter table car_observations add constraint car_observations_kind_check
  check (kind in ('Warning', 'Symptom', 'Scan'));
alter table car_observations drop constraint if exists car_observations_status_check;
alter table car_observations add constraint car_observations_status_check
  check (status in ('Open', 'Watching', 'Resolved'));

create table if not exists car_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  car_id uuid not null references cars(id) on delete cascade,
  visit_id uuid references car_visits(id) on delete cascade,
  read_on date not null,
  mileage int,
  item text not null,
  value decimal(8,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists car_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  car_id uuid not null references cars(id) on delete cascade,
  kind text not null default 'Other',
  title text not null,
  doc_on date,
  expires_on date,
  url text,
  notes text,
  created_at timestamptz not null default now()
);

alter table car_documents drop constraint if exists car_documents_kind_check;
alter table car_documents add constraint car_documents_kind_check
  check (kind in ('Ownership', 'Registration', 'Insurance', 'Report', 'Other'));

create index if not exists car_visits_car_idx on car_visits (car_id, visit_on desc);
create index if not exists car_observations_car_idx on car_observations (car_id, observed_on desc);
create index if not exists car_readings_car_idx on car_readings (car_id, item, read_on);
create index if not exists car_documents_car_idx on car_documents (car_id);

alter table cars enable row level security;
alter table car_visits enable row level security;
alter table car_observations enable row level security;
alter table car_readings enable row level security;
alter table car_documents enable row level security;

drop policy if exists "Shared workspace" on cars;
create policy "Shared workspace" on cars for all to authenticated using (true) with check (true);
drop policy if exists "Shared workspace" on car_visits;
create policy "Shared workspace" on car_visits for all to authenticated using (true) with check (true);
drop policy if exists "Shared workspace" on car_observations;
create policy "Shared workspace" on car_observations for all to authenticated using (true) with check (true);
drop policy if exists "Shared workspace" on car_readings;
create policy "Shared workspace" on car_readings for all to authenticated using (true) with check (true);
drop policy if exists "Shared workspace" on car_documents;
create policy "Shared workspace" on car_documents for all to authenticated using (true) with check (true);
