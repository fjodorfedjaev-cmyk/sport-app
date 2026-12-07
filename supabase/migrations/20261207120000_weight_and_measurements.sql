-- =====================================================================
-- Ур. Бога — 4. Вес и замеры тела
-- =====================================================================
-- Обе таблицы — по шаблону supabase/templates/personal_table.sql:
--   user_id → auth.users on delete cascade, RLS «только владелец и только
--   активный пользователь», никаких политик для администратора.
-- Значения всегда в метрических единицах (кг, см). Пересчёт — в приложении.

-- ---------------------------------------------------------------------
-- Общая проверка даты измерения и заметки
-- ---------------------------------------------------------------------
create or replace function private.validate_measurement_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.measured_at > now() + interval '1 hour' then
    raise exception 'MEASURED_AT_IN_FUTURE' using errcode = '22023';
  end if;
  if new.measured_at < timestamptz '1900-01-01 00:00:00+00' then
    raise exception 'MEASURED_AT_TOO_OLD' using errcode = '22023';
  end if;
  new.note := nullif(btrim(new.note), '');
  return new;
end;
$$;
revoke all on function private.validate_measurement_row() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Взвешивания: сколько угодно записей в день
-- ---------------------------------------------------------------------
create table public.weight_entries (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_at  timestamptz not null default now(),
  weight_kg    numeric(5,2) not null check (weight_kg between 20 and 400),
  note         text check (note is null or char_length(note) <= 200),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.weight_entries is 'История взвешиваний. Вес всегда в килограммах.';

create index weight_entries_user_time_idx on public.weight_entries (user_id, measured_at desc);

create trigger set_updated_at before update on public.weight_entries
  for each row execute function private.set_updated_at();
create trigger validate_row before insert or update on public.weight_entries
  for each row execute function private.validate_measurement_row();

alter table public.weight_entries enable row level security;
revoke all on table public.weight_entries from anon, authenticated;
grant select, insert, delete on table public.weight_entries to authenticated;
-- Менять можно только сами значения: не владельца, не id, не даты создания
grant update (measured_at, weight_kg, note) on table public.weight_entries to authenticated;

create policy weight_entries_select_own on public.weight_entries
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy weight_entries_insert_own on public.weight_entries
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy weight_entries_update_own on public.weight_entries
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));

create policy weight_entries_delete_own on public.weight_entries
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Замеры тела: один раз замеров = одна строка
-- ---------------------------------------------------------------------
create table public.body_measurements (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_at   timestamptz not null default now(),
  chest_cm      numeric(5,1) check (chest_cm     between 40 and 250),
  waist_cm      numeric(5,1) check (waist_cm     between 40 and 250),
  hips_cm       numeric(5,1) check (hips_cm      between 40 and 250),
  shoulders_cm  numeric(5,1) check (shoulders_cm between 50 and 250),
  neck_cm       numeric(5,1) check (neck_cm      between 20 and 80),
  biceps_cm     numeric(5,1) check (biceps_cm    between 10 and 80),
  thigh_cm      numeric(5,1) check (thigh_cm     between 20 and 120),
  calf_cm       numeric(5,1) check (calf_cm      between 15 and 80),
  body_fat_pct  numeric(4,1) check (body_fat_pct between 2 and 70),
  note          text check (note is null or char_length(note) <= 200),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint body_measurements_not_empty check (
    num_nonnulls(chest_cm, waist_cm, hips_cm, shoulders_cm, neck_cm, biceps_cm, thigh_cm, calf_cm, body_fat_pct) >= 1
  )
);
comment on table public.body_measurements is 'Замеры тела. Обхваты всегда в сантиметрах, жир — в процентах.';

create index body_measurements_user_time_idx on public.body_measurements (user_id, measured_at desc);

create trigger set_updated_at before update on public.body_measurements
  for each row execute function private.set_updated_at();
create trigger validate_row before insert or update on public.body_measurements
  for each row execute function private.validate_measurement_row();

alter table public.body_measurements enable row level security;
revoke all on table public.body_measurements from anon, authenticated;
grant select, insert, delete on table public.body_measurements to authenticated;
grant update (measured_at, chest_cm, waist_cm, hips_cm, shoulders_cm, neck_cm, biceps_cm, thigh_cm, calf_cm, body_fat_pct, note)
  on table public.body_measurements to authenticated;

create policy body_measurements_select_own on public.body_measurements
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy body_measurements_insert_own on public.body_measurements
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy body_measurements_update_own on public.body_measurements
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));

create policy body_measurements_delete_own on public.body_measurements
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Настройки: какие замеры показывать в форме
-- ---------------------------------------------------------------------
create or replace function private.text_array_is_set(a text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select array_position(a, null) is null
     and (select count(*) = count(distinct x) from unnest(a) as x);
$$;
revoke all on function private.text_array_is_set(text[]) from public, anon;
grant execute on function private.text_array_is_set(text[]) to authenticated;

alter table public.user_settings
  add column measurement_fields text[] not null
    default array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct']::text[],
  add constraint user_settings_measurement_fields_valid check (
    cardinality(measurement_fields) between 1 and 9
    and measurement_fields <@ array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
    and private.text_array_is_set(measurement_fields)
  );

grant update (measurement_fields) on table public.user_settings to authenticated;
