-- =====================================================================
-- ШАБЛОН для будущих таблиц с личными данными
-- (тренировки, упражнения пользователя, измерения тела, цели, рекорды, отчёты)
-- Скопируй в новую миграцию supabase/migrations/<дата>_<название>.sql,
-- замени body_measurements и колонки на свои.
-- =====================================================================

create table public.body_measurements (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_at  timestamptz not null default now(),
  -- ... свои колонки с check-ограничениями ...
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index body_measurements_user_time_idx on public.body_measurements (user_id, measured_at desc);

create trigger set_updated_at before update on public.body_measurements
  for each row execute function private.set_updated_at();

alter table public.body_measurements enable row level security;
revoke all on table public.body_measurements from anon, authenticated;
grant select, insert, delete on table public.body_measurements to authenticated;
-- Менять можно только значения: перечислите свои колонки (не user_id, id, created_at)
grant update (measured_at /* , свои колонки */) on table public.body_measurements to authenticated;

-- Владелец и только активный (не заблокированный) пользователь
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

-- ВАЖНО: никаких политик «для админа» на спортивные данные.
-- Админка видит только данные аккаунта (см. admin_list_users).
