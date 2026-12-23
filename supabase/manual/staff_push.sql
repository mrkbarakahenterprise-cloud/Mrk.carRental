-- Push notifikasi staf. Jalankan sekali dalam Supabase → SQL Editor (projek Klang Valley Car Rental).
create extension if not exists pg_net;

create table if not exists public.push_config (id int primary key default 1 check (id = 1), push_key text not null default encode(gen_random_bytes(24), 'hex'), vapid_public text, vapid_private text);
insert into public.push_config (id) values (1) on conflict do nothing;
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create table if not exists public.push_subs (
  id bigserial primary key,
  user_id uuid not null default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  last_ok timestamptz
);
alter table public.push_subs enable row level security;
drop policy if exists push_subs_own on public.push_subs;
create policy push_subs_own on public.push_subs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and is_staff());
grant select, insert, update, delete on public.push_subs to authenticated;
grant usage on sequence public.push_subs_id_seq to authenticated;

create or replace function public.push_public_key() returns text language sql stable security definer set search_path = public as $$ select vapid_public from push_config where id = 1 $$;
grant execute on function public.push_public_key() to authenticated;

create or replace function public.notify_staff(p_title text, p_body text, p_url text default 'admin.html#notis', p_user uuid default null, p_tag text default null)
returns void language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select push_key into k from push_config where id = 1;
  perform net.http_post(
    url := 'https://mcivapdznmacjdlmiywx.supabase.co/functions/v1/push-send',
    body := jsonb_build_object('title', p_title, 'body', p_body, 'url', p_url, 'user_id', p_user, 'tag', p_tag),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', k),
    timeout_milliseconds := 8000);
exception when others then null;
end $$;
revoke all on function public.notify_staff(text, text, text, uuid, text) from public, anon, authenticated;

create or replace function public.push_test() returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Staf sahaja'; end if;
  perform notify_staff('🔔 Notifikasi berfungsi!', 'Anda akan terima notifikasi tempahan baru, job runner esok, trip pemandu & perjanjian di telefon ini.', 'admin.html#notis', auth.uid(), 'ujian');
end $$;
grant execute on function public.push_test() to authenticated;

create or replace function public.push_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'bookings' and tg_op = 'INSERT' then
    perform notify_staff('🚗 Tempahan baru' || coalesce(' · ' || new.ref, ''), concat_ws(' · ', new.customer, new.car_label, to_char(new.start_date, 'DD/MM') || ' – ' || to_char(new.end_date, 'DD/MM'), case when new.est_total is not null then 'RM' || new.est_total end), 'admin.html#tempahan', null, 'bk-' || new.id);
  elsif tg_table_name = 'charter_trips' and tg_op = 'INSERT' then
    perform notify_staff('🧑‍✈️ Permintaan pemandu' || coalesce(' · ' || new.ref, ''), concat_ws(' · ', new.customer, new.kind, coalesce(new.pickup, '') || coalesce(' → ' || new.dropoff, ''), to_char(new.trip_date, 'DD/MM') || coalesce(' ' || new.trip_time, '')), 'admin.html#trip', null, 'tr-' || new.id);
  elsif tg_table_name = 'agreements' and tg_op = 'UPDATE' and new.status = 'ditandatangan' and old.status is distinct from 'ditandatangan' then
    perform notify_staff('✍️ Perjanjian ditandatangan · ' || new.ref, concat_ws(' · ', new.customer ->> 'name', new.vehicle ->> 'plate'), 'admin.html#perjanjian', null, 'ag-' || new.id);
  elsif tg_table_name = 'fleet_applications' and tg_op = 'INSERT' then
    perform notify_staff('🏢 Permohonan rakan armada', concat_ws(' · ', new.owner_name, new.brand || ' ' || new.model, new.plate), 'admin.html#fleet', null, 'fa-' || new.id);
  elsif tg_table_name = 'supply_offers' and tg_op = 'INSERT' then
    perform notify_staff('🔎 Tawaran pembekal', concat_ws(' · ', new.company, new.car, case when new.price_total is not null then 'RM' || new.price_total end), 'admin.html#pembekal', null, 'so-' || new.id);
  elsif tg_table_name = 'reviews' and tg_op = 'UPDATE' and new.submitted_at is not null and old.submitted_at is null then
    perform notify_staff('⭐ Ulasan baru', concat_ws(' · ', new.customer, new.rating || '★'), 'admin.html#ulasan', null, 'rv-' || new.id);
  elsif tg_table_name = 'staff_requests' and tg_op = 'INSERT' then
    perform notify_staff('🧑‍💼 Permohonan akses staf', coalesce(new.name, new.email), 'admin.html#utama', null, 'sr-' || new.user_id);
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['bookings','charter_trips','agreements','fleet_applications','supply_offers','reviews','staff_requests'] loop
    execute format('drop trigger if exists zz_push on public.%I', t);
    execute format('create trigger zz_push after insert or update on public.%I for each row execute function public.push_events()', t);
  end loop;
end $$;
