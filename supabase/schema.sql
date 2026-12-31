-- =========================================================
-- Sewa Kereta — skema Supabase
-- Jalankan sekali di Supabase: SQL Editor > New query > Run
-- =========================================================

-- ---------- Jadual ----------
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  name text default 'Sewa Kereta',
  whatsapp text default '',
  address text default '',
  tagline text default ''
);

create table if not exists public.cars (
  id uuid primary key default gen_random_uuid(),
  brand text not null,
  name text not null,
  plate text not null unique,
  year int,
  category text not null default 'Kompak'
    check (category in ('Kompak','Sedan','MPV','SUV','Pikap','Van')),
  transmission text not null default 'Auto' check (transmission in ('Auto','Manual')),
  seats int not null default 5,
  fuel text not null default 'Petrol',
  price numeric(10,2) not null default 0,
  deposit numeric(10,2),
  status text not null default 'tersedia' check (status in ('tersedia','disewa','servis')),
  available_from date,
  color text default '#c0392b',
  location text,
  notes text,
  odometer int,
  next_service_km int,
  road_tax_expiry date,
  insurance_expiry date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  car_id uuid references public.cars(id) on delete set null,
  car_label text not null,
  customer text not null,
  phone text,
  start_date date not null,
  end_date date not null,
  days int not null,
  rate numeric(10,2) not null,
  extra numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  payment text not null default 'Dibayar' check (payment in ('Dibayar','Deposit','Belum bayar')),
  method text,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.mileage (
  id uuid primary key default gen_random_uuid(),
  car_id uuid references public.cars(id) on delete set null,
  car_label text not null,
  date date not null,
  type text not null,
  odometer int not null,
  fuel text,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists sales_start_idx on public.sales(start_date);
create index if not exists mileage_car_idx on public.mileage(car_id, odometer);

-- updated_at automatik
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists cars_touch on public.cars;
create trigger cars_touch before update on public.cars
  for each row execute function public.touch_updated_at();

-- ---------- Siapa staf ----------
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- ---------- Keselamatan (RLS) ----------
alter table public.staff    enable row level security;
alter table public.settings enable row level security;
alter table public.cars     enable row level security;
alter table public.sales    enable row level security;
alter table public.mileage  enable row level security;

-- staf: setiap orang hanya boleh semak rekod dirinya
drop policy if exists staff_self on public.staff;
create policy staff_self on public.staff for select using (user_id = auth.uid());

-- settings & cars: semua orang boleh baca, staf sahaja boleh ubah
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists cars_read on public.cars;
create policy cars_read on public.cars for select using (true);
drop policy if exists cars_write on public.cars;
create policy cars_write on public.cars for all using (public.is_staff()) with check (public.is_staff());

-- jualan & mileage: staf sahaja (data pelanggan tidak boleh dibaca orang awam)
drop policy if exists sales_staff on public.sales;
create policy sales_staff on public.sales for all using (public.is_staff()) with check (public.is_staff());
drop policy if exists mileage_staff on public.mileage;
create policy mileage_staff on public.mileage for all using (public.is_staff()) with check (public.is_staff());

-- ---------- Realtime: laman pelanggan dikemas kini serta-merta ----------
do $$ begin
  alter publication supabase_realtime add table public.cars;
exception when duplicate_object then null; end $$;

-- ---------- Data permulaan (contoh — ubah atau padam) ----------
insert into public.settings (id, name, whatsapp, address, tagline)
values (1, 'KL Sewa Kereta', '60123456789', 'Seksyen 13, Shah Alam, Selangor', '')
on conflict (id) do nothing;

insert into public.cars (brand,name,plate,year,category,transmission,seats,fuel,price,deposit,status,available_from,color,location,notes,odometer,next_service_km,road_tax_expiry,insurance_expiry) values
('Perodua','Axia 1.0 G','VKA 2381',2023,'Kompak','Auto',5,'Petrol',90,100,'tersedia',null,'#c0392b','Shah Alam','Jimat minyak, sesuai dalam bandar',18420,20000,'2027-03-15','2027-03-15'),
('Perodua','Myvi 1.5 AV','VKB 7712',2024,'Kompak','Auto',5,'Petrol',120,150,'tersedia',null,'#1f6fd1','Shah Alam',null,9650,10000,'2026-12-28','2026-12-28'),
('Perodua','Bezza 1.3 X','WC 5560 K',2022,'Sedan','Auto',5,'Petrol',100,150,'disewa','2026-12-14','#8a8f96','Petaling Jaya',null,41200,50000,'2027-06-02','2027-06-02'),
('Honda','City 1.5 V','VMH 4021',2024,'Sedan','Auto',5,'Petrol',180,200,'tersedia',null,'#f2f2f0','Shah Alam','Termasuk insurans asas',12880,20000,'2027-08-10','2027-08-10'),
('Toyota','Vios 1.5 G','VJT 8834',2023,'Sedan','Auto',5,'Petrol',170,200,'servis','2026-12-11','#2b2b2b','Petaling Jaya',null,30010,40000,'2027-04-21','2027-04-21'),
('Perodua','Alza 1.5 AV','VNA 1209',2024,'MPV','Auto',7,'Petrol',200,250,'tersedia',null,'#7a1f2b','Shah Alam','Sesuai untuk keluarga balik kampung',15300,20000,'2027-09-01','2027-09-01'),
('Proton','X50 1.5T Premium','VPX 3345',2024,'SUV','Auto',5,'Petrol',230,300,'disewa','2026-12-20','#16595a','Petaling Jaya',null,22750,30000,'2027-05-30','2027-05-30'),
('Toyota','Hilux 2.4 Double Cab','VHL 6620',2022,'Pikap','Manual',5,'Diesel',250,400,'tersedia',null,'#d9d9d4','Shah Alam',null,68900,70000,'2027-02-14','2027-02-14'),
('Hyundai','Starex 2.5 CRDi','WD 9017 S',2021,'Van','Auto',11,'Diesel',350,500,'tersedia',null,'#e8e8e4','Petaling Jaya','Muat 11 orang, sesuai untuk rombongan',95400,100000,'2027-01-05','2027-01-05')
on conflict (plate) do nothing;

-- ---------- Tambah akaun staf ----------
-- 1) Supabase > Authentication > Users > Add user (emel + kata laluan)
-- 2) Jalankan baris di bawah dengan emel staf tersebut:
-- insert into public.staff (user_id, name)
-- select id, 'Nama Staf' from auth.users where email = 'staf@contoh.com';

-- ---------- Akaun pertama yang daftar di website = pemilik ----------
alter table public.staff add column if not exists role text not null default 'staf';
create or replace function public.bootstrap_first_staff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.staff) then
    insert into public.staff (user_id, name, role)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name',''), new.email), 'pemilik');
  end if;
  return new;
end $$;
revoke execute on function public.bootstrap_first_staff() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_staff on auth.users;
create trigger on_auth_user_created_staff after insert on auth.users
  for each row execute function public.bootstrap_first_staff();

-- Gambar kereta (pautan https)
alter table public.cars add column if not exists image_url text;

-- ---------- Kebenaran API (projek Supabase baharu tidak beri secara automatik) ----------
-- RLS di atas masih menentukan baris mana yang boleh dibaca/diubah.
revoke truncate, references, trigger on public.cars, public.settings, public.sales, public.mileage, public.staff from anon, authenticated;
grant select on public.cars, public.settings to anon;
grant select, insert, update, delete on public.cars, public.settings, public.sales, public.mileage to authenticated;
grant select on public.staff to authenticated;

-- ---------- Storage: gambar kereta ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-images', 'car-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists car_images_staff_insert on storage.objects;
create policy car_images_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'car-images' and public.is_staff());
drop policy if exists car_images_staff_update on storage.objects;
create policy car_images_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'car-images' and public.is_staff()) with check (bucket_id = 'car-images' and public.is_staff());
drop policy if exists car_images_staff_delete on storage.objects;
create policy car_images_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'car-images' and public.is_staff());

-- ---------- Promosi setiap kereta & diskaun sewa panjang ----------
alter table public.cars
  add column if not exists promo_percent numeric(5,2) check (promo_percent is null or (promo_percent >= 0 and promo_percent < 100)),
  add column if not exists promo_label text,
  add column if not exists promo_start date,
  add column if not exists promo_end date;
-- [{"min_days":3,"percent":3}] = sewa LEBIH daripada 3 hari dapat 3%
alter table public.settings
  add column if not exists long_tiers jsonb not null default '[{"min_days":3,"percent":3}]'::jsonb;

-- ---------- Kelulusan staf (lihat migrasi staff_approval) ----------
-- staff.email, jadual staff_requests, fungsi is_owner(), approve_staff(), reject_staff(), remove_staff()
-- Pendaftar pertama = pemilik; pendaftar seterusnya masuk staff_requests sehingga diluluskan pemilik.
alter table public.staff add column if not exists email text;
create table if not exists public.staff_requests (
  user_id uuid primary key references auth.users(id) on delete cascade, email text, name text, created_at timestamptz not null default now());
alter table public.staff_requests enable row level security;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'pemilik'); $$;
revoke execute on function public.is_owner() from public, anon; grant execute on function public.is_owner() to authenticated;
drop policy if exists staff_owner_read on public.staff;
create policy staff_owner_read on public.staff for select to authenticated using (public.is_owner());
drop policy if exists requests_owner_read on public.staff_requests;
create policy requests_owner_read on public.staff_requests for select to authenticated using (public.is_owner());
grant select on public.staff_requests to authenticated;
create or replace function public.bootstrap_first_staff() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.staff) then
    insert into public.staff (user_id, name, role, email) values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name',''), new.email), 'pemilik', new.email);
  else
    insert into public.staff_requests (user_id, email, name) values (new.id, new.email, nullif(new.raw_user_meta_data->>'name','')) on conflict (user_id) do nothing;
  end if; return new; end $$;
create or replace function public.approve_staff(uid uuid) returns void language plpgsql security definer set search_path = public as $$
begin if not public.is_owner() then raise exception 'Hanya pemilik boleh meluluskan staf'; end if;
  insert into public.staff (user_id, name, role, email) select r.user_id, coalesce(r.name, r.email), 'staf', r.email from public.staff_requests r where r.user_id = uid on conflict (user_id) do nothing;
  delete from public.staff_requests where user_id = uid; end $$;
create or replace function public.reject_staff(uid uuid) returns void language plpgsql security definer set search_path = public as $$
begin if not public.is_owner() then raise exception 'Hanya pemilik boleh menolak permohonan'; end if;
  delete from public.staff_requests where user_id = uid; end $$;
create or replace function public.remove_staff(uid uuid) returns void language plpgsql security definer set search_path = public as $$
begin if not public.is_owner() then raise exception 'Hanya pemilik boleh membuang staf'; end if;
  delete from public.staff where user_id = uid and role <> 'pemilik'; end $$;
revoke execute on function public.approve_staff(uuid), public.reject_staff(uuid), public.remove_staff(uuid) from public, anon;
grant execute on function public.approve_staff(uuid), public.reject_staff(uuid), public.remove_staff(uuid) to authenticated;

-- ---------- Rakan Armada (Fleet) ----------
-- Lihat migrasi "fleet_partners": jadual fleet_owners, fleet_applications, cars.owner_id,
-- bucket storage fleet-uploads (orang awam boleh muat naik ke folder app/ sahaja).
-- Orang awam boleh HANTAR permohonan (status 'baru') tetapi tidak boleh membacanya; staf urus semuanya.
create table if not exists public.fleet_owners (
  id uuid primary key default gen_random_uuid(), name text not null, phone text, email text, ic_or_ssm text,
  bank_name text, bank_account text, share_percent numeric(5,2) not null default 70 check (share_percent between 0 and 100),
  notes text, created_at timestamptz not null default now());
alter table public.cars add column if not exists owner_id uuid references public.fleet_owners(id) on delete set null;
create table if not exists public.fleet_applications (
  id uuid primary key default gen_random_uuid(), owner_name text not null, phone text not null, email text,
  brand text not null, model text not null, year int, plate text, category text, transmission text, seats int,
  price_suggest numeric(10,2), location text, notes text, photos text[] not null default '{}',
  status text not null default 'baru' check (status in ('baru','diterima','ditolak')),
  car_id uuid references public.cars(id) on delete set null, created_at timestamptz not null default now());
alter table public.fleet_owners enable row level security;
alter table public.fleet_applications enable row level security;
drop policy if exists fleet_owners_staff on public.fleet_owners;
create policy fleet_owners_staff on public.fleet_owners for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists fleet_app_public_insert on public.fleet_applications;
create policy fleet_app_public_insert on public.fleet_applications for insert to anon, authenticated with check (status = 'baru' and car_id is null);
drop policy if exists fleet_app_staff on public.fleet_applications;
create policy fleet_app_staff on public.fleet_applications for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.fleet_owners to authenticated;
grant insert on public.fleet_applications to anon;
grant select, insert, update, delete on public.fleet_applications to authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fleet-uploads', 'fleet-uploads', true, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
drop policy if exists fleet_uploads_public_insert on storage.objects;
create policy fleet_uploads_public_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'fleet-uploads' and (storage.foldername(name))[1] = 'app');

-- ---------- Maklumat syarikat: pemilik sahaja boleh ubah ----------
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---------- Ciri-ciri kereta ----------
alter table public.cars add column if not exists features text[] not null default '{}';
alter table public.fleet_applications add column if not exists features text[] not null default '{}' check (cardinality(features) <= 30);

-- ---------- WhatsApp tempahan setiap kereta & huruf besar ----------
alter table public.cars add column if not exists booking_wa text check (booking_wa is null or char_length(booking_wa) <= 20);
create or replace function public.cars_fill_booking_wa() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null and (new.booking_wa is null or new.booking_wa = '') then
    select phone into new.booking_wa from public.fleet_owners where id = new.owner_id;
  end if;
  if new.owner_id is null and tg_op = 'UPDATE' and old.owner_id is not null and new.booking_wa is not distinct from old.booking_wa then
    new.booking_wa := null;
  end if;
  return new; end $$;
drop trigger if exists cars_booking_wa on public.cars;
create trigger cars_booking_wa before insert or update on public.cars for each row execute function public.cars_fill_booking_wa();
create or replace function public.owner_phone_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.phone is distinct from old.phone then
    update public.cars set booking_wa = new.phone where owner_id = new.id and (booking_wa is null or booking_wa = old.phone);
  end if; return new; end $$;
drop trigger if exists fleet_owner_phone_sync on public.fleet_owners;
create trigger fleet_owner_phone_sync after update on public.fleet_owners for each row execute function public.owner_phone_sync();
create or replace function public.cars_upper() returns trigger language plpgsql set search_path = public as $$
begin new.brand := upper(new.brand); new.name := upper(new.name); new.plate := upper(new.plate); return new; end $$;
drop trigger if exists cars_upper on public.cars;
create trigger cars_upper before insert or update on public.cars for each row execute function public.cars_upper();

-- ---------- Add-on setiap kereta: [{"name":"Car seat (bayi)","price":15,"per":"hari"|"sewa"}] ----------
alter table public.cars add column if not exists addons jsonb not null default '[]'::jsonb
  check (jsonb_typeof(addons) = 'array' and jsonb_array_length(addons) <= 12);

-- ---------- Penghantaran ke lokasi pelanggan ----------
alter table public.settings
  add column if not exists base_name text,
  add column if not exists base_coords text check (base_coords is null or char_length(base_coords) <= 60),
  add column if not exists delivery_rate numeric(6,2) not null default 1 check (delivery_rate >= 0),
  add column if not exists delivery_min numeric(8,2) not null default 0 check (delivery_min >= 0);
alter table public.cars add column if not exists base_coords text check (base_coords is null or char_length(base_coords) <= 60);

-- ---------- Program rujukan / affiliate (lihat migrasi "affiliate_points") ----------
-- Jadual: affiliates, affiliate_points (lejar). sales: referral_code, redeem_code, points_redeemed.
-- settings: aff_enabled, aff_points_per_rm (mata per RM1 sewaan rakan), aff_points_per_rm1 (mata = RM1, lalai 100).
-- RPC awam: affiliate_join(nama, telefon), affiliate_check(kod, telefon), affiliate_valid(kod).
-- Pencetus sales_affiliate_sync: kredit mata rujukan (bukan rujuk diri sendiri) & tolak mata tebusan (semak baki).

-- ===== Tempahan Masuk (bookings) =====
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null check (ref ~ '^T[A-Z0-9]{5,10}$'),
  car_id uuid references public.cars(id) on delete set null,
  car_label text check (char_length(car_label) <= 200),
  customer text not null check (char_length(customer) between 2 and 100),
  phone text not null check (char_length(phone) between 6 and 30),
  start_date date, start_time text check (char_length(start_time) <= 10),
  end_date date, end_time text check (char_length(end_time) <= 10),
  days int check (days is null or days between 0 and 366),
  rate numeric(10,2), rent_total numeric(10,2), long_discount numeric(10,2) default 0,
  addons jsonb default '[]'::jsonb, addons_total numeric(10,2) default 0,
  delivery jsonb, delivery_fee numeric(10,2) default 0,
  est_total numeric(10,2), deposit numeric(10,2),
  referral_code text check (char_length(referral_code) <= 20),
  redeem_code text check (char_length(redeem_code) <= 20),
  sent_to text check (sent_to in ('syarikat','pemilik')),
  status text not null default 'baru' check (status in ('baru','disahkan','batal','selesai')),
  staff_note text,
  sale_id uuid references public.sales(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (pg_column_size(addons) < 4000 and (delivery is null or pg_column_size(delivery) < 4000))
);
create index if not exists bookings_status_idx on public.bookings(status, created_at desc);

drop trigger if exists bookings_touch on public.bookings;
create trigger bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

alter table public.bookings enable row level security;
drop policy if exists bookings_anon_insert on public.bookings;
create policy bookings_anon_insert on public.bookings for insert to anon, authenticated
  with check (status = 'baru' and sale_id is null and staff_note is null);
drop policy if exists bookings_staff on public.bookings;
create policy bookings_staff on public.bookings for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

revoke all on public.bookings from anon, authenticated;
grant insert on public.bookings to anon;
grant select, insert, update, delete on public.bookings to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='bookings') then
    alter publication supabase_realtime add table public.bookings;
  end if;
end $$;

-- ===== Portal ejen =====
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  phone text check (char_length(phone) <= 30),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  pct numeric(5,2) check (pct is null or pct between 0 and 90),
  active boolean not null default true,
  notes text,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.car_agent_prices (
  car_id uuid primary key references public.cars(id) on delete cascade,
  price numeric(10,2) not null check (price >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.agent_settings (
  id int primary key default 1 check (id = 1),
  default_pct numeric(5,2) not null default 10 check (default_pct between 0 and 90)
);
insert into public.agent_settings(id) values (1) on conflict do nothing;

alter table public.agents enable row level security;
alter table public.car_agent_prices enable row level security;
alter table public.agent_settings enable row level security;
drop policy if exists agents_staff on public.agents;
create policy agents_staff on public.agents for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists cap_staff on public.car_agent_prices;
create policy cap_staff on public.car_agent_prices for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists as_read on public.agent_settings;
create policy as_read on public.agent_settings for select to authenticated using (public.is_staff());
drop policy if exists as_write on public.agent_settings;
create policy as_write on public.agent_settings for update to authenticated using (public.is_owner()) with check (public.is_owner());
revoke all on public.agents, public.car_agent_prices, public.agent_settings from anon, authenticated;
grant select, insert, update, delete on public.agents, public.car_agent_prices to authenticated;
grant select, update on public.agent_settings to authenticated;

alter table public.bookings add column if not exists agent_id uuid references public.agents(id) on delete set null;
alter table public.bookings add column if not exists agent_name text;
alter table public.bookings add column if not exists retail_total numeric(10,2);
-- pelanggan biasa tidak boleh menyamar sebagai ejen
drop policy if exists bookings_anon_insert on public.bookings;
create policy bookings_anon_insert on public.bookings for insert to anon, authenticated
  with check (status = 'baru' and sale_id is null and staff_note is null and agent_id is null and agent_name is null);

-- Harga ejen: harga khas kereta, jika tiada guna peratus ejen / peratus lalai
create or replace function public.agent_rate(p_car public.cars, p_pct numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select price from car_agent_prices where car_id = p_car.id),
                  round(p_car.price * (1 - coalesce(p_pct, (select default_pct from agent_settings where id = 1), 0) / 100), 2));
$$;
revoke execute on function public.agent_rate(public.cars, numeric) from public, anon, authenticated;

create or replace function public.agent_portal(p_token text, p_start date default null, p_end date default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare a agents; s date := coalesce(p_start, current_date); e date := coalesce(p_end, p_start, current_date);
begin
  if p_token is null or length(p_token) <> 32 then return null; end if;
  select * into a from agents where token = p_token and active;
  if not found then return null; end if;
  if e < s then e := s; end if;
  return json_build_object(
    'agent', json_build_object('name', a.name),
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp, 'long_tiers', long_tiers) from settings where id = 1),
    'cars', coalesce((select json_agg(x order by x.brand, x.name) from (
      select c.id, c.brand, c.name, c.year, c.category, c.transmission, c.seats, c.fuel, c.color, c.location,
             c.image_url, c.features, c.price, c.deposit, c.promo_percent, c.promo_label, c.promo_start, c.promo_end, c.addons,
             agent_rate(c, a.pct) as agent_price, c.status, c.available_from,
             (c.status = 'tersedia' or (c.status = 'disewa' and c.available_from is not null and c.available_from <= s))
               and not exists (select 1 from sales x where x.car_id = c.id and x.start_date <= e and coalesce(x.end_date, x.start_date) >= s)
               and not exists (select 1 from bookings b where b.car_id = c.id and b.status = 'disahkan' and b.start_date <= e and coalesce(b.end_date, b.start_date) >= s)
               as available,
             greatest(c.available_from,
               (select max(coalesce(x.end_date, x.start_date)) from sales x where x.car_id = c.id and x.start_date <= e and coalesce(x.end_date, x.start_date) >= s),
               (select max(coalesce(b.end_date, b.start_date)) from bookings b where b.car_id = c.id and b.status = 'disahkan' and b.start_date <= e and coalesce(b.end_date, b.start_date) >= s)
             ) as busy_until
      from cars c) x), '[]'::json));
end $$;
revoke execute on function public.agent_portal(text, date, date) from public;
grant execute on function public.agent_portal(text, date, date) to anon, authenticated;

create or replace function public.agent_book(p_token text, p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare a agents; c cars; d int; st date; en date; rate numeric; ref text;
begin
  if p_token is null or length(p_token) <> 32 then raise exception 'Pautan ejen tidak sah'; end if;
  select * into a from agents where token = p_token and active;
  if not found then raise exception 'Pautan ejen tidak sah'; end if;
  select * into c from cars where id = (p->>'car_id')::uuid;
  if not found then raise exception 'Kereta tidak dijumpai'; end if;
  st := (p->>'start_date')::date; en := (p->>'end_date')::date;
  if st is null or en is null or en < st then raise exception 'Tarikh tidak sah'; end if;
  d := greatest(1, coalesce((p->>'days')::int, en - st)); if d > 366 then raise exception 'Tempoh terlalu panjang'; end if;
  ref := 'T' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7));
  rate := agent_rate(c, a.pct);
  update agents set last_seen = now() where id = a.id;
  insert into bookings(ref, car_id, car_label, customer, phone, start_date, start_time, end_date, end_time, days,
                       rate, rent_total, long_discount, est_total, deposit, retail_total, sent_to, agent_id, agent_name)
  values (ref, c.id, c.brand || ' ' || c.name || ' (' || c.plate || ')',
          left(coalesce(nullif(trim(p->>'customer'), ''), 'Pelanggan ejen'), 100), left(coalesce(nullif(trim(p->>'phone'), ''), a.phone, 'tiada no.'), 30),
          st, left(p->>'start_time', 10), en, left(p->>'end_time', 10), d,
          rate, round(rate * d, 2), 0, round(rate * d, 2), c.deposit, nullif(p->>'retail_total', '')::numeric, 'syarikat', a.id, a.name);
  return ref;
end $$;
revoke execute on function public.agent_book(text, jsonb) from public;
grant execute on function public.agent_book(text, jsonb) to anon, authenticated;

create or replace function public.my_today() returns date language sql stable as $$ select (now() at time zone 'Asia/Kuala_Lumpur')::date $$;
grant execute on function public.my_today() to anon, authenticated;
-- ===== Tarikh kereta sibuk (untuk tempahan awal) =====
-- Julat [start_date, end_date): kereta boleh disewa semula pada tarikh pulang (end_date).
-- Hanya tarikh — tiada nama atau telefon pelanggan.
create or replace function public.car_busy()
returns table(car_id uuid, start_date date, end_date date)
language sql stable security definer set search_path = public as $$
  select s.car_id, s.start_date, greatest(coalesce(s.end_date, s.start_date + 1), s.start_date + 1)
    from sales s where s.car_id is not null and coalesce(s.end_date, s.start_date + 1) >= my_today()
  union all
  select b.car_id, b.start_date, greatest(coalesce(b.end_date, b.start_date + 1), b.start_date + 1)
    from bookings b where b.status = 'disahkan' and b.car_id is not null and b.start_date is not null and coalesce(b.end_date, b.start_date + 1) >= my_today()
  union all
  -- status Disewa / Servis: sibuk dari hari ini hingga tarikh "ada semula" (atau hari ini sahaja jika tiada tarikh)
  select c.id, my_today(), greatest(coalesce(c.available_from, my_today() + 1), my_today() + 1)
    from cars c where c.status <> 'tersedia';
$$;
revoke execute on function public.car_busy() from public;
grant execute on function public.car_busy() to anon, authenticated;

create or replace function public.agent_portal(p_token text, p_start date default null, p_end date default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare a agents; s date := coalesce(p_start, my_today()); e date := coalesce(p_end, p_start, my_today());
begin
  if p_token is null or length(p_token) <> 32 then return null; end if;
  select * into a from agents where token = p_token and active;
  if not found then return null; end if;
  if e <= s then e := s + 1; end if;
  return json_build_object(
    'agent', json_build_object('name', a.name),
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp, 'long_tiers', long_tiers) from settings where id = 1),
    'cars', coalesce((select json_agg(x order by x.brand, x.name) from (
      select c.id, c.brand, c.name, c.year, c.category, c.transmission, c.seats, c.fuel, c.color, c.location,
             c.image_url, c.features, c.price, c.deposit, c.promo_percent, c.promo_label, c.promo_start, c.promo_end, c.addons,
             agent_rate(c, a.pct) as agent_price, c.status, c.available_from,
             not exists (select 1 from car_busy() k where k.car_id = c.id and k.start_date < e and k.end_date > s) as available,
             (select max(k.end_date) from car_busy() k where k.car_id = c.id and k.start_date < e and k.end_date > s) as busy_until
      from cars c) x), '[]'::json));
end $$;

-- ===== Perjanjian sewa digital =====
create table if not exists public.agreements (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  booking_id uuid references public.bookings(id) on delete set null,
  car_id uuid references public.cars(id) on delete set null,
  customer jsonb not null default '{}'::jsonb,
  vehicle jsonb not null default '{}'::jsonb,
  pickup jsonb not null default '{}'::jsonb,
  ret jsonb not null default '{}'::jsonb,
  calc jsonb not null default '{}'::jsonb,
  accessories jsonb not null default '{}'::jsonb,
  remarks text check (char_length(remarks) <= 1500),
  docs jsonb not null default '[]'::jsonb,
  status text not null default 'draf' check (status in ('draf','ditandatangan','batal')),
  signature text,
  signed_name text,
  signed_at timestamptz,
  signed_ua text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agreements_created_idx on public.agreements(created_at desc);

drop trigger if exists agreements_touch on public.agreements;
create trigger agreements_touch before update on public.agreements
  for each row execute function public.touch_updated_at();

-- Selepas ditandatangan, butiran yang dipersetujui dikunci. Bahagian pulangan, aksesori, catatan & dokumen masih boleh dikemas kini.
create or replace function public.agreements_lock() returns trigger language plpgsql as $$
begin
  if old.status = 'ditandatangan' and (
       new.customer is distinct from old.customer or new.vehicle is distinct from old.vehicle
    or new.pickup is distinct from old.pickup or new.calc is distinct from old.calc
    or new.signature is distinct from old.signature or new.signed_at is distinct from old.signed_at
    or new.signed_name is distinct from old.signed_name or new.status = 'draf') then
    raise exception 'Perjanjian sudah ditandatangan dan tidak boleh diubah';
  end if;
  return new;
end $$;
drop trigger if exists agreements_lock on public.agreements;
create trigger agreements_lock before update on public.agreements
  for each row execute function public.agreements_lock();

alter table public.agreements enable row level security;
drop policy if exists agreements_staff on public.agreements;
create policy agreements_staff on public.agreements for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
revoke all on public.agreements from anon, authenticated;
grant select, insert, update, delete on public.agreements to authenticated;

-- Paparan untuk pelanggan (melalui pautan sulit): tiada gambar IC / lesen
create or replace function public.agreement_view(p_token text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ref', a.ref, 'customer', a.customer, 'vehicle', a.vehicle, 'pickup', a.pickup, 'ret', a.ret,
    'calc', a.calc, 'accessories', a.accessories, 'remarks', a.remarks, 'status', a.status,
    'signature', a.signature, 'signed_name', a.signed_name, 'signed_at', a.signed_at,
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp) from settings where id = 1))
  from agreements a where a.token = p_token and length(p_token) = 32 and a.status <> 'batal';
$$;
revoke execute on function public.agreement_view(text) from public;
grant execute on function public.agreement_view(text) to anon, authenticated;

create or replace function public.agreement_sign(p_token text, p_sig text, p_name text, p_ua text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz := now();
begin
  if p_token is null or length(p_token) <> 32 then raise exception 'Pautan tidak sah'; end if;
  if p_sig is null or p_sig not like 'data:image/png;base64,%' or length(p_sig) > 400000 then raise exception 'Tandatangan tidak sah'; end if;
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(p_name) > 100 then raise exception 'Sila isi nama penuh'; end if;
  update agreements set signature = p_sig, signed_name = trim(p_name), signed_at = t, signed_ua = left(p_ua, 300), status = 'ditandatangan'
   where token = p_token and status = 'draf';
  if not found then raise exception 'Perjanjian tidak dijumpai atau sudah ditandatangan'; end if;
  return t;
end $$;
revoke execute on function public.agreement_sign(text, text, text, text) from public;
grant execute on function public.agreement_sign(text, text, text, text) to anon, authenticated;

-- Storan peribadi untuk gambar IC / lesen / pasport (staf sahaja)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agreement-docs', 'agreement-docs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists agr_docs_staff_select on storage.objects;
create policy agr_docs_staff_select on storage.objects for select to authenticated using (bucket_id = 'agreement-docs' and public.is_staff());
drop policy if exists agr_docs_staff_insert on storage.objects;
create policy agr_docs_staff_insert on storage.objects for insert to authenticated with check (bucket_id = 'agreement-docs' and public.is_staff());
drop policy if exists agr_docs_staff_delete on storage.objects;
create policy agr_docs_staff_delete on storage.objects for delete to authenticated using (bucket_id = 'agreement-docs' and public.is_staff());
do $$ begin if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='agreements') then alter publication supabase_realtime add table public.agreements; end if; end $$;

-- ===== Perjanjian: pelanggan isi sendiri =====
alter table public.agreements add column if not exists self_fill boolean not null default false;
alter table public.agreements add column if not exists verified_at timestamptz;
alter table public.agreements add column if not exists verified_by uuid;

-- pautan sah untuk isian sendiri: draf + self_fill
create or replace function public.agr_self_ok(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from agreements where token = p_token and length(p_token) = 32 and status = 'draf' and self_fill);
$$;
revoke execute on function public.agr_self_ok(text) from public;
grant execute on function public.agr_self_ok(text) to anon, authenticated;

create or replace function public.agreement_view(p_token text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ref', a.ref, 'customer', a.customer, 'vehicle', a.vehicle, 'pickup', a.pickup, 'ret', a.ret,
    'calc', a.calc, 'accessories', a.accessories, 'remarks', a.remarks, 'status', a.status, 'self_fill', a.self_fill,
    'doc_kinds', (select coalesce(json_agg(distinct d->>'kind'), '[]'::json) from jsonb_array_elements(a.docs) d),
    'signature', a.signature, 'signed_name', a.signed_name, 'signed_at', a.signed_at,
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp) from settings where id = 1))
  from agreements a where a.token = p_token and length(p_token) = 32 and a.status <> 'batal';
$$;

-- pelanggan simpan maklumat peribadi (medan terhad sahaja)
create or replace function public.agreement_fill(p_token text, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c jsonb := '{}'::jsonb; k text;
begin
  if not agr_self_ok(p_token) then raise exception 'Pautan tidak sah atau perjanjian sudah ditandatangan'; end if;
  foreach k in array array['name','ic','phone','email','licence_no','licence_exp','address','city','state','postcode','country'] loop
    if p ? k then c := c || jsonb_build_object(k, left(trim(coalesce(p->>k, '')), case when k = 'address' then 200 else 100 end)); end if;
  end loop;
  if c ? 'name' then c := jsonb_set(c, '{name}', to_jsonb(upper(c->>'name'))); end if;
  if c ? 'licence_exp' and c->>'licence_exp' <> '' and c->>'licence_exp' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Tarikh tamat lesen tidak sah'; end if;
  update agreements set customer = customer || c where token = p_token;
end $$;
revoke execute on function public.agreement_fill(text, jsonb) from public;
grant execute on function public.agreement_fill(text, jsonb) to anon, authenticated;

-- daftar gambar dokumen yang pelanggan muat naik (fail mesti dalam folder self/<token>/)
create or replace function public.agreement_add_doc(p_token text, p_kind text, p_path text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not agr_self_ok(p_token) then raise exception 'Pautan tidak sah atau perjanjian sudah ditandatangan'; end if;
  if p_kind not in ('ic','licence','other') then raise exception 'Jenis dokumen tidak sah'; end if;
  if p_path !~ ('^self/' || p_token || '/[a-z]+-[0-9]+\.jpg$') then raise exception 'Laluan fail tidak sah'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'agreement-docs' and name = p_path) then raise exception 'Fail tidak dijumpai'; end if;
  update agreements set docs = (select coalesce(jsonb_agg(d), '[]'::jsonb) from jsonb_array_elements(docs) d where d->>'kind' <> p_kind)
       || jsonb_build_array(jsonb_build_object('kind', p_kind, 'path', p_path, 'label',
            case p_kind when 'ic' then 'IC / Pasport' when 'licence' then 'Lesen memandu' else 'Dokumen lain' end, 'by', 'pelanggan'))
   where token = p_token;
end $$;
revoke execute on function public.agreement_add_doc(text, text, text) from public;
grant execute on function public.agreement_add_doc(text, text, text) to anon, authenticated;

-- pelanggan hanya boleh MUAT NAIK (tidak boleh lihat / padam) ke folder pautan sendiri
drop policy if exists agr_docs_self_insert on storage.objects;
create policy agr_docs_self_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'agreement-docs' and (storage.foldername(name))[1] = 'self'
              and public.agr_self_ok((storage.foldername(name))[2]));

-- tandatangan: untuk isian sendiri, maklumat & IC wajib lengkap dahulu
create or replace function public.agreement_sign(p_token text, p_sig text, p_name text, p_ua text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz := now(); a agreements;
begin
  if p_token is null or length(p_token) <> 32 then raise exception 'Pautan tidak sah'; end if;
  if p_sig is null or p_sig not like 'data:image/png;base64,%' or length(p_sig) > 400000 then raise exception 'Tandatangan tidak sah'; end if;
  if p_name is null or char_length(trim(p_name)) < 2 or char_length(p_name) > 100 then raise exception 'Sila isi nama penuh'; end if;
  select * into a from agreements where token = p_token and status = 'draf';
  if not found then raise exception 'Perjanjian tidak dijumpai atau sudah ditandatangan'; end if;
  if a.self_fill then
    if coalesce(a.customer->>'name', '') = '' or coalesce(a.customer->>'ic', '') = '' or coalesce(a.customer->>'phone', '') = '' then raise exception 'Sila lengkapkan maklumat peribadi dahulu'; end if;
    if not exists (select 1 from jsonb_array_elements(a.docs) d where d->>'kind' = 'ic') then raise exception 'Sila muat naik gambar IC / pasport'; end if;
    if not exists (select 1 from jsonb_array_elements(a.docs) d where d->>'kind' = 'licence') then raise exception 'Sila muat naik gambar lesen memandu'; end if;
  end if;
  update agreements set signature = p_sig, signed_name = trim(p_name), signed_at = t, signed_ua = left(p_ua, 300), status = 'ditandatangan' where id = a.id;
  return t;
end $$;

-- ===== Jadual: blok tempahan (diimport dari Google Sheet / diurus staf) =====
create table if not exists public.car_blocks (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars(id) on delete cascade,
  start_date date not null,
  end_date date not null,               -- eksklusif: kereta kosong semula pada tarikh ini
  label text not null default 'TEMPAHAN' check (char_length(label) between 1 and 40),
  note text check (char_length(note) <= 300),
  source text not null default 'staf' check (source in ('staf','sheet')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_date > start_date)
);
create index if not exists car_blocks_car_idx on public.car_blocks(car_id, start_date);
alter table public.car_blocks enable row level security;
drop policy if exists car_blocks_staff on public.car_blocks;
create policy car_blocks_staff on public.car_blocks for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.car_blocks from anon, authenticated;
grant select, insert, update, delete on public.car_blocks to authenticated;

create or replace function public.car_busy()
returns table(car_id uuid, start_date date, end_date date)
language sql stable security definer set search_path = public as $$
  select s.car_id, s.start_date, greatest(coalesce(s.end_date, s.start_date + 1), s.start_date + 1)
    from sales s where s.car_id is not null and coalesce(s.end_date, s.start_date + 1) >= my_today()
  union all
  select b.car_id, b.start_date, greatest(coalesce(b.end_date, b.start_date + 1), b.start_date + 1)
    from bookings b where b.status = 'disahkan' and b.car_id is not null and b.start_date is not null and coalesce(b.end_date, b.start_date + 1) >= my_today()
  union all
  select k.car_id, k.start_date, k.end_date from car_blocks k where k.end_date >= my_today()
  union all
  select c.id, my_today(), greatest(coalesce(c.available_from, my_today() + 1), my_today() + 1)
    from cars c where c.status <> 'tersedia';
$$;

create or replace function public.car_free_from(p_car uuid, p_from date)
returns date language plpgsql stable security definer set search_path = public as $$
declare d date := p_from; nx date; i int := 0;
begin
  loop
    select max(k.end_date) into nx from car_busy() k where k.car_id = p_car and k.start_date <= d and k.end_date > d;
    exit when nx is null or i > 60;
    d := nx; i := i + 1;
  end loop;
  return d;
end $$;
revoke execute on function public.car_free_from(uuid, date) from public, anon;
-- agent_portal: busy_until = car_free_from(...) (lihat migrasi car_free_from_chain)

-- ===== Tugasan runner: status siap & nama runner setiap tugasan =====
create table if not exists public.runner_jobs (
  job_key text not null check (char_length(job_key) <= 120),
  job_date date not null,
  runner text check (char_length(runner) <= 60),
  done_at timestamptz,
  done_by uuid,
  note text check (char_length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (job_key, job_date)
);
alter table public.runner_jobs enable row level security;
drop policy if exists runner_jobs_staff on public.runner_jobs;
create policy runner_jobs_staff on public.runner_jobs for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.runner_jobs from anon, authenticated;
grant select, insert, update, delete on public.runner_jobs to authenticated;

-- ===== Jadual: butiran job (masa, pelanggan, lokasi serahan/pulangan, bayaran) =====
alter table public.car_blocks add column if not exists customer text check (char_length(customer) <= 100);
alter table public.car_blocks add column if not exists phone text check (char_length(phone) <= 30);
alter table public.car_blocks add column if not exists start_time text check (char_length(start_time) <= 10);
alter table public.car_blocks add column if not exists end_time text check (char_length(end_time) <= 10);
alter table public.car_blocks add column if not exists out_mode text check (out_mode in ('base','hantar'));
alter table public.car_blocks add column if not exists out_place text check (char_length(out_place) <= 200);
alter table public.car_blocks add column if not exists in_mode text check (in_mode in ('base','ambil'));
alter table public.car_blocks add column if not exists in_place text check (char_length(in_place) <= 200);
alter table public.car_blocks add column if not exists total numeric(10,2);
alter table public.car_blocks add column if not exists deposit numeric(10,2);
alter table public.car_blocks add column if not exists raw_text text check (char_length(raw_text) <= 3000);
alter table public.car_blocks drop constraint if exists car_blocks_source_check;
alter table public.car_blocks add constraint car_blocks_source_check check (source in ('staf','sheet','whatsapp'));

-- ===== Jadual ↔ Jualan: pautan rekod jualan kepada tempahan jadual =====
alter table public.car_blocks add column if not exists sale_id uuid references public.sales(id) on delete set null;
create index if not exists car_blocks_sale_idx on public.car_blocks(sale_id);

-- ===== Jualan: asingkan sewa / penghantaran & runner / deposit (amanah) =====
alter table public.sales add column if not exists delivery_fee numeric(10,2) not null default 0;
alter table public.sales add column if not exists runner_fee numeric(10,2) not null default 0;
alter table public.sales add column if not exists runner_name text check (char_length(runner_name) <= 60);
alter table public.sales add column if not exists deposit numeric(10,2) not null default 0;
alter table public.sales add column if not exists deposit_status text not null default 'tiada' check (deposit_status in ('tiada','dipegang','dipulang','potong','rampas'));
alter table public.sales add column if not exists deposit_refund numeric(10,2);
alter table public.sales add column if not exists deposit_deduct numeric(10,2);
alter table public.sales add column if not exists deposit_reason text check (char_length(deposit_reason) <= 300);
alter table public.sales add column if not exists deposit_closed_at date;
alter table public.car_blocks add column if not exists delivery_fee numeric(10,2);
alter table public.car_blocks add column if not exists no_sale boolean not null default false;
alter table public.car_blocks add column if not exists no_sale_reason text check (char_length(no_sale_reason) <= 120);

-- ===== Jadual: upah runner & nama runner =====
alter table public.car_blocks add column if not exists runner_fee numeric(10,2);
alter table public.car_blocks add column if not exists runner_name text check (char_length(runner_name) <= 60);

-- ===== Harga pakej mingguan (7 hari) & bulanan (30 hari) =====
alter table public.cars add column if not exists price_week numeric(10,2) check (price_week is null or price_week >= 0);
alter table public.cars add column if not exists price_month numeric(10,2) check (price_month is null or price_month >= 0);

-- ===== Portal ejen wajib log masuk (pautan jemputan diikat sekali kepada akaun) =====
alter table public.agents add column if not exists user_id uuid unique references auth.users(id) on delete set null;
alter table public.agents add column if not exists email text;
alter table public.agents add column if not exists claimed_at timestamptz;
-- bootstrap_first_staff(): abaikan akaun dengan raw_user_meta_data.kind = 'ejen'
-- agent_claim(token), agent_portal_me(start,end), agent_book_me(p), agent_invite(token) — lihat migrasi agent_login
revoke execute on function public.agent_portal(text, date, date) from public, anon, authenticated;
revoke execute on function public.agent_book(text, jsonb) from public, anon, authenticated;

-- ===== Ejen: kelulusan pemilik selepas daftar =====
alter table public.agents add column if not exists approved_at timestamptz;
alter table public.agents add column if not exists approved_by uuid;
-- trigger agents_approve_guard: hanya pemilik boleh set approved_at; tukar akaun (user_id) = perlu lulus semula
-- agent_portal_me / agent_book_me: pulangkan {pending:true} / tolak jika belum diluluskan
-- agent_claim / agent_portal_me: akaun staf tidak boleh jadi akaun ejen (migrasi agent_claim_no_staff)

-- ===== Portal Rakan Armada (owner.html): log masuk + kelulusan pemilik =====
alter table public.fleet_owners add column if not exists token text unique default replace(gen_random_uuid()::text, '-', '');
alter table public.fleet_owners add column if not exists user_id uuid unique references auth.users(id) on delete set null;
alter table public.fleet_owners add column if not exists login_email text;
alter table public.fleet_owners add column if not exists claimed_at timestamptz;
alter table public.fleet_owners add column if not exists approved_at timestamptz;
alter table public.fleet_owners add column if not exists approved_by uuid;
-- owners_approve_guard (trigger), owner_invite(token), owner_claim(token), owner_portal_me() — lihat migrasi owner_portal

-- =====================================================================
-- Bayaran online (Razorpay / Curlec) — Edge Function `razorpay`
-- Kunci rahsia HANYA dalam Supabase Edge Function Secrets:
--   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
-- =====================================================================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  kind text not null check (kind in ('tempahan','jadual','jualan','perjanjian','manual')),
  target_id uuid,
  purpose text not null default 'penuh' check (purpose in ('penuh','deposit','baki','lain')),
  amount numeric(10,2) not null check (amount >= 1 and amount <= 100000),
  description text check (char_length(description) <= 200),
  customer text, phone text, email text,
  status text not null default 'menunggu' check (status in ('menunggu','dibayar','separa','batal','tamat')),
  amount_paid numeric(10,2) not null default 0,
  link_id text unique, short_url text,
  payment_id text, method text, paid_at timestamptz,
  source text not null default 'staf' check (source in ('staf','pelanggan')),
  created_by uuid,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_target_idx on public.payments(kind, target_id);
drop trigger if exists payments_touch on public.payments;
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();
alter table public.payments enable row level security;
drop policy if exists payments_staff_read on public.payments;
create policy payments_staff_read on public.payments for select to authenticated using (public.is_staff());
drop policy if exists payments_staff_cancel on public.payments;
create policy payments_staff_cancel on public.payments for update to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.payments from anon, authenticated;
grant select, update on public.payments to authenticated;

alter table public.bookings add column if not exists paid_amount numeric(10,2) not null default 0;
alter table public.car_blocks add column if not exists paid_amount numeric(10,2) not null default 0;
alter table public.sales add column if not exists paid_amount numeric(10,2) not null default 0;

create or replace function public.payment_status(p_ref text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ref', ref, 'status', status, 'amount', amount, 'amount_paid', amount_paid, 'description', description, 'paid_at', paid_at, 'short_url', short_url,
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp) from settings where id = 1))
  from payments where ref = p_ref and length(p_ref) between 6 and 40;
$$;
revoke execute on function public.payment_status(text) from public;
grant execute on function public.payment_status(text) to anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='payments') then
    alter publication supabase_realtime add table public.payments;
  end if;
end $$;

-- Edge Function `razorpay` guna service_role: beri akses yang diperlukan sahaja
grant usage on schema public to service_role;
grant select, insert, update on public.payments to service_role;
grant select, update on public.bookings, public.car_blocks, public.sales to service_role;
grant select on public.settings, public.staff to service_role;

-- =====================================================================
-- Pengesahan dokumen pelanggan (KYC) sebelum bayaran online
-- Aliran: tempah → semak.html?k=token (IC, lesen, selfie+IC, bil) → staf Lulus/Tolak → pelanggan bayar
-- =====================================================================
alter table public.bookings
  add column if not exists verify_status text not null default 'belum' check (verify_status in ('belum','dihantar','lulus','ditolak')),
  add column if not exists verify_token text unique check (verify_token is null or verify_token ~ '^[a-f0-9]{32}$'),
  add column if not exists verify_docs jsonb not null default '[]'::jsonb,
  add column if not exists verify_note text,
  add column if not exists verify_sent_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid;

drop policy if exists bookings_anon_insert on public.bookings;
create policy bookings_anon_insert on public.bookings for insert to anon, authenticated
  with check (status = 'baru' and sale_id is null and staff_note is null and agent_id is null and agent_name is null
    and coalesce(paid_amount,0) = 0 and verify_status = 'belum' and verify_docs = '[]'::jsonb
    and verify_note is null and verify_sent_at is null and verified_at is null and verified_by is null);

create or replace function public.kyc_ok(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from bookings where verify_token = p_token and p_token ~ '^[a-f0-9]{32}$'
     and verify_status in ('belum','ditolak') and status not in ('batal','selesai'));
$$;
revoke execute on function public.kyc_ok(text) from public;
grant execute on function public.kyc_ok(text) to anon, authenticated;

create or replace function public.kyc_view(p_token text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('ref', b.ref, 'car_label', b.car_label, 'customer', b.customer, 'start_date', b.start_date, 'start_time', b.start_time,
    'end_date', b.end_date, 'end_time', b.end_time, 'days', b.days, 'est_total', b.est_total, 'deposit', b.deposit, 'paid_amount', b.paid_amount,
    'status', b.status, 'verify_status', b.verify_status, 'verify_note', b.verify_note,
    'docs', (select coalesce(json_agg(d->>'kind'), '[]'::json) from jsonb_array_elements(b.verify_docs) d),
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp) from settings where id = 1))
  from bookings b where b.verify_token = p_token and p_token ~ '^[a-f0-9]{32}$';
$$;
revoke execute on function public.kyc_view(text) from public;
grant execute on function public.kyc_view(text) to anon, authenticated;

create or replace function public.kyc_add_doc(p_token text, p_kind text, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not kyc_ok(p_token) then raise exception 'Pautan tidak sah atau dokumen sedang disemak'; end if;
  if p_kind not in ('ic','licence','selfie','bill') then raise exception 'Jenis dokumen tidak sah'; end if;
  if p_path !~ ('^kyc/' || p_token || '/[a-z]+-[0-9]+\.jpg$') then raise exception 'Laluan fail tidak sah'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'agreement-docs' and name = p_path) then raise exception 'Fail tidak dijumpai'; end if;
  update bookings set verify_docs = (select coalesce(jsonb_agg(d), '[]'::jsonb) from jsonb_array_elements(verify_docs) d where d->>'kind' <> p_kind)
       || jsonb_build_array(jsonb_build_object('kind', p_kind, 'path', p_path, 'at', now()))
   where verify_token = p_token;
end $$;
revoke execute on function public.kyc_add_doc(text, text, text) from public;
grant execute on function public.kyc_add_doc(text, text, text) to anon, authenticated;

create or replace function public.kyc_submit(p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare b bookings; k text;
begin
  if not kyc_ok(p_token) then raise exception 'Pautan tidak sah atau dokumen sedang disemak'; end if;
  select * into b from bookings where verify_token = p_token;
  foreach k in array array['ic','licence','selfie','bill'] loop
    if not exists (select 1 from jsonb_array_elements(b.verify_docs) d where d->>'kind' = k) then raise exception 'Sila muat naik semua dokumen'; end if;
  end loop;
  update bookings set verify_status = 'dihantar', verify_sent_at = now(), verify_note = null where id = b.id;
end $$;
revoke execute on function public.kyc_submit(text) from public;
grant execute on function public.kyc_submit(text) to anon, authenticated;

drop policy if exists kyc_docs_insert on storage.objects;
create policy kyc_docs_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'agreement-docs' and (storage.foldername(name))[1] = 'kyc' and public.kyc_ok((storage.foldername(name))[2]));

-- ===== Logo syarikat (boleh ditukar pemilik di panel admin) =====
alter table public.settings add column if not exists logo_url text check (logo_url is null or logo_url ~ '^https://');
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-assets', 'site-assets', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'];
drop policy if exists site_assets_owner_insert on storage.objects;
create policy site_assets_owner_insert on storage.objects for insert to authenticated with check (bucket_id = 'site-assets' and public.is_owner());
drop policy if exists site_assets_owner_update on storage.objects;
create policy site_assets_owner_update on storage.objects for update to authenticated using (bucket_id = 'site-assets' and public.is_owner());
drop policy if exists site_assets_owner_delete on storage.objects;
create policy site_assets_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'site-assets' and public.is_owner());

-- ===== Rakan niaga & pengiktirafan (logo di laman pelanggan, diurus pemilik) =====
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  logo_url text not null check (logo_url ~ '^(https://|assets/)'),
  link_url text check (link_url is null or link_url ~ '^https?://'),
  kind text not null default 'niaga' check (kind in ('niaga','rasmi')),
  light_bg boolean not null default false,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.partners enable row level security;
drop policy if exists partners_read on public.partners;
create policy partners_read on public.partners for select to anon, authenticated using (active or public.is_staff());
drop policy if exists partners_owner on public.partners;
create policy partners_owner on public.partners for all to authenticated using (public.is_owner()) with check (public.is_owner());
revoke all on public.partners from anon, authenticated;
grant select on public.partners to anon, authenticated;
grant insert, update, delete on public.partners to authenticated;

-- nama jenama di header (boleh ditukar pemilik)
alter table public.settings add column if not exists brand_title text check (brand_title is null or char_length(brand_title) <= 40),
  add column if not exists brand_sub text check (brand_sub is null or char_length(brand_sub) <= 40);

-- ===== Galeri gambar kereta (maks 4; images[0] = gambar utama = image_url) =====
alter table public.cars add column if not exists images jsonb not null default '[]'::jsonb
  check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 5);
-- agent_portal turut memulangkan c.images (lihat definisi fungsi di pangkalan data)

-- ===== Ketersediaan ikut masa (serah/pulang hari sama + masa penyediaan) =====
-- settings.turnaround_hours (lalai 3); car_busy() kini memulangkan start_time/end_time;
-- car_clashes(car, s, s_time, e, e_time) digunakan oleh agent_portal(…, p_stime, p_etime) dan agent_book (tolak tempahan bertindih).
-- Definisi penuh: lihat migrasi "time_aware_availability" di Supabase.
alter table public.settings add column if not exists turnaround_hours numeric not null default 3 check (turnaround_hours between 0 and 24);
-- ===== Polisi standby (menggantikan semakan ikut masa) =====
-- Hari ambil dan hari pulang dikira penuh: car_busy() end_date = hari pulang + 1 untuk jualan/tempahan;
-- car_clashes(): k.start_date <= hari pulang permintaan AND k.end_date > hari ambil permintaan.
-- (lihat migrasi "full_day_standby_rule" & "agent_book_inclusive_end"; settings.turnaround_hours tidak digunakan lagi)

-- ===== Caj lebih masa (pulang lewat) =====
alter table public.cars add column if not exists hour_rate numeric check (hour_rate is null or hour_rate >= 0);
alter table public.settings
  add column if not exists hour_rate_default numeric not null default 25 check (hour_rate_default >= 0),
  add column if not exists extend_grace_min int not null default 60 check (extend_grace_min between 0 and 600),
  add column if not exists extend_day_hours numeric not null default 10 check (extend_day_hours between 1 and 24);
alter table public.bookings add column if not exists extra_hours numeric not null default 0, add column if not exists extra_fee numeric not null default 0;
-- rent_span(s, s_time, e, e_time) → (days, extra_hours); agent_book mengira caj lebih masa di pelayan.
-- (lihat migrasi "extend_hour_charges" & "rent_span_and_agent_book_extend")

-- =====================================================================
-- Pengurusan operasi: serah/pulang bergambar, saman & rosak, senarai hitam, kos kereta
-- =====================================================================
create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  car_id uuid references public.cars(id) on delete cascade,
  block_id uuid, booking_id uuid, sale_id uuid,
  kind text not null check (kind in ('serah','pulang')),
  photos jsonb not null default '[]'::jsonb,
  fuel int check (fuel between 0 and 8),
  odometer int check (odometer >= 0),
  notes text,
  damage boolean not null default false,
  keep boolean not null default false,
  customer text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists inspections_car_idx on public.inspections(car_id, created_at desc);
create index if not exists inspections_block_idx on public.inspections(block_id);

create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  car_id uuid references public.cars(id) on delete set null,
  kind text not null default 'saman' check (kind in ('saman','kerosakan','lain')),
  occurred_at timestamptz,
  ref_no text, amount numeric(10,2), description text,
  customer text, phone text, source_kind text, source_id uuid,
  status text not null default 'baru' check (status in ('baru','dimaklumkan','dibayar','tolak_deposit','selesai','batal')),
  photo text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.blacklist (
  id uuid primary key default gen_random_uuid(),
  name text, phone text, ic text,
  reason text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (coalesce(phone, '') <> '' or coalesce(ic, '') <> '')
);

create table if not exists public.car_expenses (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars(id) on delete cascade,
  spent_on date not null default (now() at time zone 'Asia/Kuala_Lumpur')::date,
  category text not null default 'servis' check (category in ('servis','tayar','baiki','cuci','minyak','insurans','cukai','saman','lain')),
  amount numeric(10,2) not null check (amount >= 0),
  note text,
  charge_owner boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists car_expenses_idx on public.car_expenses(car_id, spent_on);

do $$ declare t text; begin
  foreach t in array array['inspections','incidents','blacklist','car_expenses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t || '_staff', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('inspections', 'inspections', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists inspections_staff_all on storage.objects;
create policy inspections_staff_all on storage.objects for all to authenticated
  using (bucket_id = 'inspections' and public.is_staff()) with check (bucket_id = 'inspections' and public.is_staff());

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='inspections') then
    alter publication supabase_realtime add table public.inspections; end if;
end $$;
-- =====================================================================
-- Sebut harga, invois & resit
-- =====================================================================
alter table public.settings
  add column if not exists ssm_no text,
  add column if not exists bank_name text,
  add column if not exists bank_account text,
  add column if not exists bank_holder text,
  add column if not exists doc_terms text,
  add column if not exists stamp_url text,
  add column if not exists signer_name text;

create table if not exists public.doc_counters (kind text not null, yr int not null, n int not null default 0, primary key (kind, yr));
alter table public.doc_counters enable row level security;
revoke all on public.doc_counters from anon, authenticated;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('sebutharga','invois','resit')),
  number text unique,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'aktif' check (status in ('aktif','diterima','dibayar','batal')),
  customer text not null check (char_length(customer) between 1 and 120),
  phone text, email text, address text, company text,
  issue_date date not null default (now() at time zone 'Asia/Kuala_Lumpur')::date,
  due_date date,
  items jsonb not null default '[]'::jsonb,
  discount numeric(10,2) not null default 0 check (discount >= 0),
  deposit numeric(10,2) not null default 0 check (deposit >= 0),
  subtotal numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  paid numeric(10,2) not null default 0 check (paid >= 0),
  pay_method text, pay_ref text,
  notes text check (char_length(notes) <= 1000),
  source_kind text check (source_kind in ('tempahan','jadual','jualan','manual')),
  source_id uuid,
  parent_id uuid references public.documents(id) on delete set null,
  car_id uuid references public.cars(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documents_src_idx on public.documents(source_kind, source_id);
create index if not exists documents_parent_idx on public.documents(parent_id);

create or replace function public.doc_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int := extract(year from coalesce(new.issue_date, current_date)); p text; k int;
begin
  if new.number is not null then return new; end if;
  insert into doc_counters(kind, yr, n) values (new.kind, y, 1)
    on conflict (kind, yr) do update set n = doc_counters.n + 1 returning n into k;
  p := case new.kind when 'sebutharga' then 'QT' when 'invois' then 'INV' else 'RS' end;
  new.number := p || '-' || y || '-' || lpad(k::text, 4, '0');
  return new;
end $$;
drop trigger if exists documents_number on public.documents;
create trigger documents_number before insert on public.documents for each row execute function public.doc_number();
drop trigger if exists documents_touch on public.documents;
create trigger documents_touch before update on public.documents for each row execute function public.touch_updated_at();

alter table public.documents enable row level security;
drop policy if exists documents_staff on public.documents;
create policy documents_staff on public.documents for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.documents from anon, authenticated;
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert, update, delete on public.documents to service_role;

-- paparan awam melalui token (tanpa log masuk)
create or replace function public.doc_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d documents; s settings; pay jsonb; par text;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into d from documents where token = p_token and status <> 'batal';
  if not found then return null; end if;
  select * into s from settings where id = 1;
  select jsonb_build_object('url', short_url, 'status', status, 'amount', amount, 'paid', amount_paid)
    into pay from payments where kind = 'manual' and target_id = d.id and status in ('menunggu','dibayar','separa') order by created_at desc limit 1;
  select number into par from documents where id = d.parent_id;
  return jsonb_build_object(
    'kind', d.kind, 'number', d.number, 'status', d.status, 'customer', d.customer, 'phone', d.phone, 'email', d.email,
    'address', d.address, 'company', d.company, 'issue_date', d.issue_date, 'due_date', d.due_date, 'items', d.items,
    'discount', d.discount, 'deposit', d.deposit, 'subtotal', d.subtotal, 'total', d.total, 'paid', d.paid,
    'pay_method', d.pay_method, 'pay_ref', d.pay_ref, 'notes', d.notes, 'parent', par, 'payment', pay,
    'co', jsonb_build_object('name', s.name, 'brand', s.brand_title, 'address', s.address, 'whatsapp', s.whatsapp, 'logo', s.logo_url,
      'ssm', s.ssm_no, 'bank_name', s.bank_name, 'bank_account', s.bank_account, 'bank_holder', s.bank_holder,
      'terms', s.doc_terms, 'stamp', s.stamp_url, 'signer', s.signer_name));
end $$;
revoke all on function public.doc_view(text) from public;
grant execute on function public.doc_view(text) to anon, authenticated;
-- =====================================================================
-- Dokumen rakan armada: jenama syarikat rakan sendiri
-- =====================================================================
alter table public.fleet_owners
  add column if not exists co_name text, add column if not exists co_ssm text, add column if not exists co_address text,
  add column if not exists co_phone text, add column if not exists co_logo text, add column if not exists co_stamp text,
  add column if not exists co_signer text, add column if not exists co_bank_name text, add column if not exists co_bank_account text,
  add column if not exists co_bank_holder text, add column if not exists co_terms text;

alter table public.documents add column if not exists owner_id uuid references public.fleet_owners(id) on delete set null;
create index if not exists documents_owner_idx on public.documents(owner_id);
-- nombor berasingan untuk setiap syarikat
alter table public.documents drop constraint if exists documents_number_key;
create unique index if not exists documents_number_uq on public.documents (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), number);
alter table public.doc_counters add column if not exists scope uuid not null default '00000000-0000-0000-0000-000000000000'::uuid;
alter table public.doc_counters drop constraint if exists doc_counters_pkey;
alter table public.doc_counters add primary key (scope, kind, yr);

create or replace function public.doc_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int := extract(year from coalesce(new.issue_date, current_date)); p text; k int;
  sc uuid := coalesce(new.owner_id, '00000000-0000-0000-0000-000000000000'::uuid);
begin
  insert into doc_counters(scope, kind, yr, n) values (sc, new.kind, y, 1)
    on conflict (scope, kind, yr) do update set n = doc_counters.n + 1 returning n into k;
  p := case new.kind when 'sebutharga' then 'QT' when 'invois' then 'INV' else 'RS' end;
  new.number := p || '-' || y || '-' || lpad(k::text, 4, '0');
  return new;
end $$;

-- rakan armada yang diluluskan (bukan staf)
create or replace function public.my_owner_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from fleet_owners where user_id = auth.uid() and approved_at is not null
    and not exists (select 1 from staff where user_id = auth.uid()) limit 1;
$$;
revoke all on function public.my_owner_id() from public;
grant execute on function public.my_owner_id() to authenticated;

drop policy if exists documents_owner on public.documents;
create policy documents_owner on public.documents for all to authenticated
  using (owner_id is not null and owner_id = public.my_owner_id())
  with check (owner_id is not null and owner_id = public.my_owner_id()
    and (car_id is null or exists (select 1 from cars c where c.id = car_id and c.owner_id = public.my_owner_id())));

-- rakan kemas kini maklumat syarikat sendiri sahaja (bukan akaun bayaran RAKAS → rakan)
create or replace function public.owner_update_company(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare oid uuid := public.my_owner_id();
begin
  if oid is null then raise exception 'Bukan rakan armada'; end if;
  update fleet_owners set
    co_name = nullif(left(trim(p->>'co_name'), 120), ''), co_ssm = nullif(left(trim(p->>'co_ssm'), 40), ''),
    co_address = nullif(left(trim(p->>'co_address'), 300), ''), co_phone = nullif(left(trim(p->>'co_phone'), 30), ''),
    co_signer = nullif(left(trim(p->>'co_signer'), 80), ''), co_bank_name = nullif(left(trim(p->>'co_bank_name'), 60), ''),
    co_bank_account = nullif(left(trim(p->>'co_bank_account'), 40), ''), co_bank_holder = nullif(left(trim(p->>'co_bank_holder'), 100), ''),
    co_terms = nullif(left(trim(p->>'co_terms'), 1500), ''),
    co_logo = case when p ? 'co_logo' then nullif(p->>'co_logo', '') else co_logo end,
    co_stamp = case when p ? 'co_stamp' then nullif(p->>'co_stamp', '') else co_stamp end
  where id = oid;
end $$;
revoke all on function public.owner_update_company(jsonb) from public;
grant execute on function public.owner_update_company(jsonb) to authenticated;

-- muat naik logo/cop rakan: site-assets/owner/<id>/...
drop policy if exists owner_assets_insert on storage.objects;
create policy owner_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and (storage.foldername(name))[1] = 'owner' and (storage.foldername(name))[2] = public.my_owner_id()::text);

-- paparan awam: guna jenama rakan jika dokumen milik rakan; tiada bayaran online
create or replace function public.doc_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d documents; s settings; w fleet_owners; pay jsonb; par text; co jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into d from documents where token = p_token and status <> 'batal';
  if not found then return null; end if;
  select * into s from settings where id = 1;
  if d.owner_id is not null then
    select * into w from fleet_owners where id = d.owner_id;
    co := jsonb_build_object('name', coalesce(w.co_name, w.name), 'brand', coalesce(w.co_name, w.name), 'address', w.co_address, 'whatsapp', coalesce(w.co_phone, w.phone),
      'logo', w.co_logo, 'no_default_logo', true, 'ssm', coalesce(w.co_ssm, w.ic_or_ssm), 'bank_name', coalesce(w.co_bank_name, w.bank_name),
      'bank_account', coalesce(w.co_bank_account, w.bank_account), 'bank_holder', w.co_bank_holder, 'terms', w.co_terms, 'stamp', w.co_stamp, 'signer', w.co_signer);
  else
    select jsonb_build_object('url', short_url, 'status', status, 'amount', amount, 'paid', amount_paid)
      into pay from payments where kind = 'manual' and target_id = d.id and status in ('menunggu','dibayar','separa') order by created_at desc limit 1;
    co := jsonb_build_object('name', s.name, 'brand', s.brand_title, 'address', s.address, 'whatsapp', s.whatsapp, 'logo', s.logo_url,
      'ssm', s.ssm_no, 'bank_name', s.bank_name, 'bank_account', s.bank_account, 'bank_holder', s.bank_holder,
      'terms', s.doc_terms, 'stamp', s.stamp_url, 'signer', s.signer_name);
  end if;
  select number into par from documents where id = d.parent_id;
  return jsonb_build_object(
    'kind', d.kind, 'number', d.number, 'status', d.status, 'customer', d.customer, 'phone', d.phone, 'email', d.email,
    'address', d.address, 'company', d.company, 'issue_date', d.issue_date, 'due_date', d.due_date, 'items', d.items,
    'discount', d.discount, 'deposit', d.deposit, 'subtotal', d.subtotal, 'total', d.total, 'paid', d.paid,
    'pay_method', d.pay_method, 'pay_ref', d.pay_ref, 'notes', d.notes, 'parent', par, 'payment', pay, 'co', co);
end $$;
revoke all on function public.doc_view(text) from public;
grant execute on function public.doc_view(text) to anon, authenticated;

-- portal rakan: tambah id & maklumat syarikat
create or replace function public.owner_portal_me()
 returns json language plpgsql stable security definer set search_path to 'public' as $function$
declare w fleet_owners;
begin
  select * into w from fleet_owners where user_id = auth.uid() and not exists (select 1 from staff where user_id = auth.uid());
  if not found then return null; end if;
  if w.approved_at is null then return json_build_object('pending', true, 'owner', json_build_object('name', w.name, 'email', w.login_email)); end if;
  return json_build_object(
    'owner', json_build_object('id', w.id, 'name', w.name, 'phone', w.phone, 'share_percent', w.share_percent, 'bank_name', w.bank_name, 'bank_account', w.bank_account, 'ic_or_ssm', w.ic_or_ssm,
      'co_name', w.co_name, 'co_ssm', w.co_ssm, 'co_address', w.co_address, 'co_phone', w.co_phone, 'co_logo', w.co_logo, 'co_stamp', w.co_stamp, 'co_signer', w.co_signer,
      'co_bank_name', w.co_bank_name, 'co_bank_account', w.co_bank_account, 'co_bank_holder', w.co_bank_holder, 'co_terms', w.co_terms),
    'company', (select json_build_object('name', name, 'whatsapp', whatsapp) from settings where id = 1),
    'today', my_today(),
    'cars', coalesce((select json_agg(json_build_object('id', c.id, 'brand', c.brand, 'name', c.name, 'plate', c.plate, 'image_url', c.image_url,
        'category', c.category, 'color', c.color, 'price', c.price, 'deposit', c.deposit, 'status', c.status, 'odometer', c.odometer,
        'road_tax_expiry', c.road_tax_expiry, 'insurance_expiry', c.insurance_expiry) order by c.brand, c.name) from cars c where c.owner_id = w.id), '[]'::json),
    'sales', coalesce((select json_agg(json_build_object('car_id', s.car_id, 'start_date', s.start_date, 'end_date', s.end_date, 'days', s.days, 'total', s.total) order by s.start_date desc)
        from sales s join cars c on c.id = s.car_id where c.owner_id = w.id and s.start_date >= (my_today() - interval '13 months')), '[]'::json),
    'busy', coalesce((select json_agg(json_build_object('car_id', k.car_id, 'start_date', k.start_date, 'end_date', k.end_date) order by k.start_date)
        from car_busy() k join cars c on c.id = k.car_id where c.owner_id = w.id and k.end_date > my_today()), '[]'::json));
end $function$;
alter table public.cars alter column promo_percent type numeric(8,5);  -- harga promosi tepat (cth RM130 → RM70)

alter table public.car_expenses add column if not exists receipt text;  -- resit (bucket peribadi 'inspections', folder resit/)
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'], file_size_limit = 5242880 where id = 'inspections';

-- =====================================================================
-- Ulasan pelanggan (lihat migrasi customer_reviews & reviews_staff_assets)
--   reviews: jemputan (token) → pelanggan isi → staf semak, kaburkan muka, lulus
--   review-uploads (PERIBADI): gambar asal pelanggan, dipadam selepas disemak
--   site-assets/reviews/: gambar yang sudah dikaburkan (awam)
--   RPC: review_invite, review_submit (anon), reviews_public (anon, yang lulus sahaja)
-- =====================================================================
alter table public.settings add column if not exists google_review_url text;
alter table public.settings add column if not exists short_url text;  -- cth https://tinyurl.com/KlangValleyCarRental (dipakai dalam ayat marketing)

-- Kos kereta rakan armada dicaj automatik (trigger expense_owner_flag), rakan nampak kos & resit sendiri
-- (lihat migrasi expenses_auto_owner: trigger car_expenses_owner, polisi owner_receipts_read, owner_portal_me.expenses)

-- Kos tetap & sasaran kereta (migrasi fixed_costs_targets)
--   cars.target_days (sasaran hari disewa sebulan, lalai 15)
--   car_fixed_costs: loan / insurans / cukai / rizab / pajak / komisen / lain; freq hari|bulan|tahun|peratus; borne_by syarikat|pemilik
--   rakan armada boleh urus kos tetap kereta sendiri (sentiasa borne_by = pemilik)

-- doc_number_monthly (12/12/2026): nombor dokumen ikut bulan, cth INV-2612-001 / RS-2612-001 / QT-2612-001
-- (doc_counters.yr kini menyimpan YYMM). Jika staf isi nombor sendiri, ia digunakan (huruf besar, unik per pengeluar).

-- car_gps_links (12/12/2026): pautan kongsi WhatsGPS per kereta, staf sahaja (RLS is_staff). Bukan dalam jadual cars
-- kerana cars boleh dibaca umum. Lajur: car_id (pk), url, expires_on, updated_by, updated_at.

-- agreement_self_docs_emergency (12/12/2026): dokumen pelanggan ic, ic_back, licence, licence_back, bill (+ other);
-- customer.emg_name/emg_phone/emg_rel/id_type; agreement_ready(a) = plat + tarikh ambil + caj sewa > 0.
-- agreement_sign menolak jika belum ready; isian sendiri wajib semua dokumen (ic_back tidak perlu untuk pasport) + kenalan kecemasan.

-- supply_jobs_offers (12/12/2026): "Cari unit pembekal". supply_jobs (kod K123456) & supply_offers, staf sahaja (RLS).
-- Awam (anon): supply_job_view(code), supply_offer_submit(code, jsonb) — semak job dibuka, bajet maksimum, had 3 tawaran / telefon.
-- Bucket peribadi supply-offers: anon muat naik ke <kod>/ hanya bila supply_job_open(kod); staf baca melalui signed URL.

-- cars_location_normalize (12/12/2026): trigger cars_location_norm — lokasi/cawangan disimpan Title Case (initcap) supaya
-- "AMPANG" dan "Ampang" tidak jadi dua cawangan di laman pelanggan.

-- site_analytics (13/12/2026): site_events (tanpa data peribadi; vid rawak di localStorage pelawat), staf baca sahaja.
-- anon: track_event(jsonb) dengan had 300/hari/pelawat & dedup 30 minit; site_stats_public() untuk paparan kepercayaan;
-- staf: site_stats_admin(days) — harian, sumber, peranti, jam, kereta, corong.

-- hero_banners (13/12/2026): settings.hero_banners jsonb [{url,path}] (maks 12) + hero_keep_default; dimuat naik oleh pemilik ke site-assets/banners/.

-- car_images_max5 (13/12/2026): cars.images & fleet_applications.photos maksimum 5.

-- ai_backgrounds (13/12/2026): settings.ai_backgrounds [{name,url,path}] (maks 8) + ai_bg_default; gambar di site-assets/ai-bg/.

-- car_outsource (13/12/2026): kereta milik pembekal luar (staf sahaja; tiada bendera dalam jadual cars yang awam).
-- Dikecualikan daripada Jadual, kereta kosong harian, Prestasi & GPS; tempahan ditanda untuk sahkan dengan pembekal.

-- doc_number_global_running (13/12/2026): satu siri berterusan untuk seluruh syarikat (bukan per rakan armada); elak nombor bertindih.

-- car_blocks_ic (14/12/2026): car_blocks.ic — No. IC pelanggan dalam job jadual (untuk semakan senarai hitam).

-- bookings_ic_blacklist_flag (14/12/2026): bookings.ic (pelanggan isi), bl_flag/bl_sure dikira trigger bookings_bl_check (IC/telefon = pasti, nama = mungkin);
-- blacklist_recheck semak semula tempahan aktif bila senarai hitam berubah.

-- blacklist_no_duplicates (14/12/2026): indeks unik pada IC & telefon ternormal (blacklist_ic_uq, blacklist_phone_uq); 1 rekod berganda Tamilarasan dibuang.

-- ===== Kod diskaun (2026-12-15) =====
-- promo_codes (staf sahaja): kod, jenis rm/pct, nilai, maks diskaun, min hari, min sewa, tarikh, had guna, sekali/telefon, kereta tertentu.
-- promo_calc(code, car, base, days, phone) → jsonb {ok, discount,...} (anon boleh panggil; tiada senarai kod didedahkan).
-- bookings.promo_code / promo_discount; trigger bookings_promo (before insert) semak semula kod di server,
-- betulkan est_total ikut diskaun sebenar dan tambah promo_codes.used. Lihat migrasi 'promo_codes'.
-- promo_no_stacking: kod diskaun dikira atas harga biasa (cars.price × hari), tidak digabung dengan harga promo / diskaun sewa panjang / pakej.
-- Laman pelanggan pilih yang lebih jimat (kod atau promosi sedia ada); trigger betulkan rent_total/long_discount/est_total.

-- ===== Servis pemandu / charter (2026-12-15) =====
-- settings.charter_rates (jsonb, null = nilai asal CHARTER_DEF dalam js/common.js).
-- charter_trips (staf sahaja): ref Cxxxxxx, kind transfer|jam|harian|tour|pemandu, lokasi, tarikh/masa, pax, beg, vclass, est_total,
--   status baru→dicari→diagih→jalan→selesai|batal, pemandu (nama/telefon/kenderaan/kos, driver_ok = PSV/APAD disahkan), price_final, paid.
-- charter_submit(p jsonb) → {ref} (anon; validasi + had 5 permintaan / 10 minit / telefon).
-- documents.source_kind tambah 'trip'.

-- =====================================================================
-- QR bayaran (DuitNow QR) pada invois: settings.pay_qr_url (syarikat utama), fleet_owners.co_qr (rakan armada)
-- =====================================================================
alter table public.settings add column if not exists pay_qr_url text;
alter table public.fleet_owners add column if not exists co_qr text;
CREATE OR REPLACE FUNCTION public.doc_view(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d documents; s settings; w fleet_owners; pay jsonb; par text; co jsonb;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into d from documents where token = p_token and status <> 'batal';
  if not found then return null; end if;
  select * into s from settings where id = 1;
  if d.owner_id is not null then
    select * into w from fleet_owners where id = d.owner_id;
    co := jsonb_build_object('name', coalesce(w.co_name, w.name), 'brand', coalesce(w.co_name, w.name), 'address', w.co_address, 'whatsapp', coalesce(w.co_phone, w.phone),
      'logo', w.co_logo, 'no_default_logo', true, 'ssm', coalesce(w.co_ssm, w.ic_or_ssm), 'bank_name', coalesce(w.co_bank_name, w.bank_name),
      'bank_account', coalesce(w.co_bank_account, w.bank_account), 'bank_holder', w.co_bank_holder, 'terms', w.co_terms, 'stamp', w.co_stamp, 'signer', w.co_signer, 'qr', w.co_qr);
  else
    select jsonb_build_object('url', short_url, 'status', status, 'amount', amount, 'paid', amount_paid)
      into pay from payments where kind = 'manual' and target_id = d.id and status in ('menunggu','dibayar','separa') order by created_at desc limit 1;
    co := jsonb_build_object('name', s.name, 'brand', s.brand_title, 'address', s.address, 'whatsapp', s.whatsapp, 'logo', s.logo_url,
      'ssm', s.ssm_no, 'bank_name', s.bank_name, 'bank_account', s.bank_account, 'bank_holder', s.bank_holder,
      'terms', s.doc_terms, 'stamp', s.stamp_url, 'signer', s.signer_name, 'qr', s.pay_qr_url);
  end if;
  select number into par from documents where id = d.parent_id;
  return jsonb_build_object(
    'kind', d.kind, 'number', d.number, 'status', d.status, 'customer', d.customer, 'phone', d.phone, 'email', d.email,
    'address', d.address, 'company', d.company, 'issue_date', d.issue_date, 'due_date', d.due_date, 'items', d.items,
    'discount', d.discount, 'deposit', d.deposit, 'subtotal', d.subtotal, 'total', d.total, 'paid', d.paid,
    'pay_method', d.pay_method, 'pay_ref', d.pay_ref, 'notes', d.notes, 'parent', par, 'payment', pay, 'co', co);
end $function$;

CREATE OR REPLACE FUNCTION public.owner_update_company(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid := public.my_owner_id();
begin
  if oid is null then raise exception 'Bukan rakan armada'; end if;
  update fleet_owners set
    co_name = nullif(left(trim(p->>'co_name'), 120), ''), co_ssm = nullif(left(trim(p->>'co_ssm'), 40), ''),
    co_address = nullif(left(trim(p->>'co_address'), 300), ''), co_phone = nullif(left(trim(p->>'co_phone'), 30), ''),
    co_signer = nullif(left(trim(p->>'co_signer'), 80), ''), co_bank_name = nullif(left(trim(p->>'co_bank_name'), 60), ''),
    co_bank_account = nullif(left(trim(p->>'co_bank_account'), 40), ''), co_bank_holder = nullif(left(trim(p->>'co_bank_holder'), 100), ''),
    co_terms = nullif(left(trim(p->>'co_terms'), 1500), ''),
    co_logo = case when p ? 'co_logo' then nullif(p->>'co_logo', '') else co_logo end,
    co_stamp = case when p ? 'co_stamp' then nullif(p->>'co_stamp', '') else co_stamp end,
    co_qr = case when p ? 'co_qr' then nullif(p->>'co_qr', '') else co_qr end
  where id = oid;
end $function$;

CREATE OR REPLACE FUNCTION public.owner_portal_me()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w fleet_owners;
begin
  select * into w from fleet_owners where user_id = auth.uid() and not exists (select 1 from staff where user_id = auth.uid());
  if not found then return null; end if;
  if w.approved_at is null then return json_build_object('pending', true, 'owner', json_build_object('name', w.name, 'email', w.login_email)); end if;
  return json_build_object(
    'owner', json_build_object('id', w.id, 'name', w.name, 'phone', w.phone, 'share_percent', w.share_percent, 'bank_name', w.bank_name, 'bank_account', w.bank_account, 'ic_or_ssm', w.ic_or_ssm,
      'co_name', w.co_name, 'co_ssm', w.co_ssm, 'co_address', w.co_address, 'co_phone', w.co_phone, 'co_logo', w.co_logo, 'co_stamp', w.co_stamp, 'co_signer', w.co_signer,
      'co_bank_name', w.co_bank_name, 'co_bank_account', w.co_bank_account, 'co_bank_holder', w.co_bank_holder, 'co_terms', w.co_terms, 'co_qr', w.co_qr),
    'company', (select json_build_object('name', coalesce(brand_title, name), 'whatsapp', whatsapp) from settings where id = 1),
    'today', my_today(),
    'cars', coalesce((select json_agg(json_build_object('id', c.id, 'brand', c.brand, 'name', c.name, 'plate', c.plate, 'image_url', c.image_url,
        'category', c.category, 'color', c.color, 'price', c.price, 'deposit', c.deposit, 'status', c.status, 'odometer', c.odometer,
        'road_tax_expiry', c.road_tax_expiry, 'insurance_expiry', c.insurance_expiry) order by c.brand, c.name) from cars c where c.owner_id = w.id), '[]'::json),
    'sales', coalesce((select json_agg(json_build_object('car_id', s.car_id, 'start_date', s.start_date, 'end_date', s.end_date, 'days', s.days, 'total', s.total) order by s.start_date desc)
        from sales s join cars c on c.id = s.car_id where c.owner_id = w.id and s.start_date >= (my_today() - interval '13 months')), '[]'::json),
    'expenses', coalesce((select json_agg(json_build_object('car_id', e.car_id, 'spent_on', e.spent_on, 'category', e.category, 'amount', e.amount, 'note', e.note, 'receipt', e.receipt) order by e.spent_on desc)
        from car_expenses e join cars c on c.id = e.car_id where c.owner_id = w.id and e.spent_on >= (my_today() - interval '13 months')), '[]'::json),
    'busy', coalesce((select json_agg(json_build_object('car_id', k.car_id, 'start_date', k.start_date, 'end_date', k.end_date) order by k.start_date)
        from car_busy() k join cars c on c.id = k.car_id where c.owner_id = w.id and k.end_date > my_today()), '[]'::json));
end $function$;

-- =====================================================================
-- Resit bagi invois: amaun dibayar sahaja (19/12/2026)
-- Resit dengan parent_id invois disimpan sebagai satu baris "Bayaran bagi invois X" (atau deposit), total = paid.
-- doc_view tambah 'parent_total' & 'parent_paid_upto' (jumlah resit invois sama setakat resit ini) untuk paparan baki.
-- Definisi penuh doc_view terkini: lihat migrasi Supabase "receipt_paid_amount_only".
-- =====================================================================

-- ===== Sejarah perubahan / audit_log (2026-12-20) =====
-- audit_log: siapa (staf/rakan/sistem), bila, jadual, row_id, tambah/ubah/padam, label, changes {medan:[lama,baru]}.
-- Trigger zz_audit (audit_trg, security definer) pada car_blocks, documents, agreements, bookings, sales, cars, charter_trips,
--   promo_codes, payments, blacklist, car_expenses, car_fixed_costs, mileage, incidents, runner_jobs, staff, settings,
--   fleet_owners, agents, car_outsource, reviews, inspections. Staf baca sahaja (RLS); tiada insert/update/delete dari klien.

-- ===== Push notifikasi staf (2026-12-24) — dijalankan manual via SQL Editor (supabase/manual/staff_push.sql) =====
-- pg_net; push_config (push_key + VAPID dijana oleh Edge Function push-send), push_subs (telefon staf, RLS user sendiri).
-- notify_staff(title, body, url, user, tag) → net.http_post ke functions/v1/push-send (header x-push-key).
-- push_events() trigger zz_push: bookings, charter_trips, agreements(ditandatangan), fleet_applications, supply_offers, reviews(submitted), staff_requests.
-- grant select,update on push_config / select,update,delete on push_subs to service_role.

-- ===== Job luar / outside_jobs (2026-12-24) — migrasi "outside_jobs" =====
-- Kereta owner luar (bukan dalam armada): pelanggan bayar ke akaun syarikat, syarikat bayar owner, komisen = cust_price - owner_pay.
-- Lajur: ref (JLxxxxx), status aktif/selesai/batal, cust_*, car_label/plate, owner_name/phone/bank, start/end date+time (end inklusif),
--   pickup/return_place, handover owner/kita/pelanggan, cust_price, owner_pay, deposit, cust_paid, owner_paid_at, deposit_back, note.
-- RLS staf sahaja; zz_audit; zz_push (push_outside_job: notifikasi bila job luar baru).
-- push_runner_tomorrow() kini termasuk job luar keluar/pulang esok (cron 'runner-esok' 13:00 UTC = 9 malam MYT).
-- outside_jobs.staff_name (2026-12-24): staf yang dapat job; ringkasan 'Komisen ikut staf' bulan semasa di halaman Job luar.
-- 2026-12-24: push_events ditulis semula dengan if bersarang (rujukan new.submitted_at dll. menyebabkan ralat 'record new has no field' pada UPDATE jadual lain).
-- 2026-12-26: car_expenses.category tambah 'kerugian' (pelanggan tak bayar; kereta rakan → dicaj penuh kepada owner seperti kos lain).
-- owner_costs: kos yang pemilik bayar sendiri (cuci/minyak/servis/tayar/baiki/aksesori/lain) — rekod sahaja di portal rakan, tidak mengubah bayaran syarikat. RLS: pemilik CRUD kereta sendiri; staf select.
-- 2026-12-26: Push untuk rakan armada. push_subs.kind ('staf'|'owner'); siaran umum (tiada user) hanya ke kind 'staf' (push-send v2).
-- Trigger zz_push_owner pada car_blocks INSERT → push_owner_order(): notifikasi "Order baru: <plat>" kepada pemilik kereta (fleet_owners.user_id), tanpa maklumat peribadi pelanggan.
-- push_owner_test() untuk butang Uji di portal rakan. Portal rakan: rakan.webmanifest + sw-rakan.js (skop owner.html).
-- 2026-12-28: push_owner_order guna start_time/end_time sebagai teks (to_char(text) menyebabkan ralat simpan Jadual). Semua trigger push (push_events, push_outside_job, push_owner_order) kini dibalut exception: kegagalan notifikasi tidak lagi menghalang simpanan.
-- 2026-12-29: car_blocks.agent_fee & sales.agent_fee — komisen ejen (kos dalaman). Tidak dipapar pada invois/perjanjian. Jualan: stat 'Komisen ejen dibayar' & 'Bersih selepas runner & komisen'. Kos kereta (carMonth) tolak runner bersih + komisen.

-- 2026-12-31: job ejen tanpa harga — calc.no_price = true membolehkan perjanjian ditandatangan tanpa caj sewa
create or replace function public.agreement_ready(a agreements) returns boolean language sql immutable as $$
  select coalesce(a.vehicle->>'plate','') <> '' and coalesce(a.pickup->>'date','') <> ''
     and (coalesce(nullif(a.calc->>'charges','')::numeric, 0) > 0 or coalesce((a.calc->>'no_price')::boolean, false))
$$;
