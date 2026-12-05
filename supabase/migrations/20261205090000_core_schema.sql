-- =====================================================================
-- Ур. Бога — 1. Базовая схема: роли, профили, настройки
-- =====================================================================
-- Правило проекта: каждая таблица с личными данными
--   * имеет user_id → auth.users(id) on delete cascade;
--   * включает RLS;
--   * открывает строки только владельцу И только активному (не заблокированному) пользователю.
-- Шаблон для будущих таблиц: supabase/templates/personal_table.sql

-- Служебная схема: функции отсюда не видны через API (PostgREST),
-- но их можно вызывать внутри политик RLS.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- Роли и доступ
-- ---------------------------------------------------------------------
create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  role        public.app_role not null default 'user',
  is_blocked  boolean not null default false,
  blocked_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.user_roles is
  'Роль и статус доступа. Пользователь может только читать свою строку; менять — только функции администратора.';

-- ---------------------------------------------------------------------
-- Профили
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 40),
  avatar_path   text check (avatar_path is null or char_length(avatar_path) <= 200),
  birth_date    date check (birth_date is null or birth_date >= date '1900-01-01'),
  height_cm     numeric(4,1) check (height_cm is null or height_cm between 50 and 272),
  sex           text check (sex is null or sex in ('male', 'female', 'other')),
  timezone      text not null default 'Europe/Tallinn' check (char_length(timezone) <= 64),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.profiles is
  'Личный профиль. Вес сюда не пишется: для веса будет отдельная история измерений.';

-- ---------------------------------------------------------------------
-- Настройки
-- ---------------------------------------------------------------------
create table public.user_settings (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  weight_unit      text not null default 'kg'  check (weight_unit in ('kg', 'lb')),
  length_unit      text not null default 'cm'  check (length_unit in ('cm', 'in')),
  distance_unit    text not null default 'km'  check (distance_unit in ('km', 'mi')),
  time_format      text not null default '24h' check (time_format in ('24h', '12h')),
  week_starts_on   smallint not null default 1 check (week_starts_on in (0, 1)),
  -- Порядок и видимость карточек главной: [{"id":"current_weight","visible":true}, ...]
  -- Пустой массив = порядок по умолчанию из кода.
  dashboard_cards  jsonb not null default '[]'::jsonb
                   check (jsonb_typeof(dashboard_cards) = 'array' and pg_column_size(dashboard_cards) <= 4096),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Служебные триггеры
-- ---------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_updated_at before update on public.user_roles
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.user_settings
  for each row execute function private.set_updated_at();

-- Проверка профиля: дата рождения не в будущем, часовой пояс существует.
create or replace function private.validate_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.display_name := btrim(new.display_name);
  if new.birth_date is not null and new.birth_date > current_date then
    raise exception 'BIRTH_DATE_IN_FUTURE' using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.timezone is distinct from old.timezone)
     and not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'INVALID_TIMEZONE' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger validate_profile before insert or update on public.profiles
  for each row execute function private.validate_profile();

-- Защита ролей: даже если кто-то по ошибке добавит политику на запись,
-- клиент (anon/authenticated) не сможет напрямую изменить таблицу ролей.
create or replace function private.guard_user_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger guard_user_roles before insert or update or delete on public.user_roles
  for each row execute function private.guard_user_roles();

revoke all on function private.set_updated_at()   from public, anon, authenticated;
revoke all on function private.validate_profile() from public, anon, authenticated;
revoke all on function private.guard_user_roles() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Функции-помощники для политик RLS
-- ---------------------------------------------------------------------
create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and not r.is_blocked
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.role = 'admin' and not r.is_blocked
  );
$$;

revoke all on function private.is_active_user() from public, anon;
revoke all on function private.is_admin()       from public, anon;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_admin()       to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security + права на уровне колонок
-- ---------------------------------------------------------------------
alter table public.user_roles    enable row level security;
alter table public.profiles      enable row level security;
alter table public.user_settings enable row level security;

revoke all on table public.user_roles, public.profiles, public.user_settings from anon, authenticated;

-- user_roles: только чтение своей строки
grant select on table public.user_roles to authenticated;
create policy user_roles_select_own on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- profiles: читать и менять только свой профиль; created_at/id менять нельзя
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_path, birth_date, height_cm, sex, timezone)
  on table public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) and (select private.is_active_user()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active_user()))
  with check (id = (select auth.uid()));

-- user_settings: читать и менять только свои настройки
grant select on table public.user_settings to authenticated;
grant update (weight_unit, length_unit, distance_unit, time_format, week_starts_on, dashboard_cards)
  on table public.user_settings to authenticated;
create policy user_settings_select_own on public.user_settings
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy user_settings_update_own on public.user_settings
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
