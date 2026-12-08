-- =====================================================================
-- Избранные упражнения.
-- Строка = «упражнение в избранном у пользователя». По шаблону personal_table.sql:
-- владелец → auth.users on delete cascade, RLS «только владелец и только активный»,
-- никаких политик для админа. Менять строку нечего: только добавить или удалить.
-- В избранное можно добавить только системное или своё упражнение
-- (тот же триггер private.check_exercise_available, что у тренировок и шаблонов).
-- =====================================================================

create table public.exercise_favorites (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id  uuid not null references public.exercises (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index exercise_favorites_exercise_idx on public.exercise_favorites (exercise_id);

create trigger check_exercise before insert or update of exercise_id, user_id on public.exercise_favorites
  for each row execute function private.check_exercise_available();

alter table public.exercise_favorites enable row level security;
revoke all on table public.exercise_favorites from anon, authenticated;
grant select, insert, delete on table public.exercise_favorites to authenticated;
-- UPDATE не выдаётся вовсе

create policy exercise_favorites_select_own on public.exercise_favorites
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy exercise_favorites_insert_own on public.exercise_favorites
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy exercise_favorites_delete_own on public.exercise_favorites
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ВАЖНО: никаких политик «для админа» на спортивные данные.
