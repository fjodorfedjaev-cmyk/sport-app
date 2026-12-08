-- =====================================================================
-- Ур. Бога — 6. Цели
-- =====================================================================
-- Таблица по шаблону supabase/templates/personal_table.sql:
--   user_id default auth.uid() → auth.users on delete cascade, RLS «только владелец
--   и только активный пользователь», UPDATE только для колонок значений
--   (вид цели, упражнение, замер, владелец и created_at не меняются),
--   никаких политик для администратора.
--
-- В базе всё метрическое. Единицы target_value / start_value / final_value зависят от вида:
--   body_weight      — кг (вес тела)
--   exercise_weight  — кг (рабочий вес; target_reps — «на сколько раз», null = от 1 повтора)
--   exercise_reps    — повторы за один подход
--   cardio           — метры (дистанция). Если задано target_duration_sec («5 км быстрее 25 минут»),
--                      то start_value / final_value — лучшее время в секундах на этой дистанции
--   frequency        — тренировок в неделю; target_weeks — сколько недель подряд.
--                      start_value / final_value — недель подряд
--   measurement      — см или % (поле замера measurement_field)
-- Прогресс считает приложение по записям пользователя (функция goal_values ниже — security invoker).

create table public.goals (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type                  text not null check (type in ('body_weight', 'exercise_weight', 'exercise_reps', 'cardio', 'frequency', 'measurement')),
  title                 text not null check (char_length(title) between 1 and 80),
  -- NO ACTION: упражнение, на которое ссылается цель, удалить нельзя — только в архив
  exercise_id           uuid references public.exercises (id),
  measurement_field     text check (measurement_field in ('chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct')),
  target_value          numeric(10,2) not null,
  target_reps           integer check (target_reps between 1 and 1000),
  target_duration_sec   integer check (target_duration_sec between 1 and 360000),
  target_weeks          integer check (target_weeks between 1 and 52),
  start_value           numeric(10,2) check (start_value >= 0),
  deadline              date check (deadline between date '2000-01-01' and date '2200-12-31'),
  status                text not null default 'active' check (status in ('active', 'completed')),
  reached_at            timestamptz,
  reach_prompt_answered boolean not null default false,
  completed_at          timestamptz,
  final_value           numeric(10,2) check (final_value >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- Обязательные поля для каждого вида
  constraint goals_type_fields check (
    ((type in ('exercise_weight', 'exercise_reps', 'cardio')) = (exercise_id is not null))
    and ((type = 'measurement') = (measurement_field is not null))
    and ((type = 'frequency') = (target_weeks is not null))
    and (target_reps is null or type = 'exercise_weight')
    and (target_duration_sec is null or type = 'cardio')
  ),
  -- Разумные диапазоны цели в единицах вида
  constraint goals_target_range check (
    case type
      when 'body_weight'     then target_value between 20 and 400
      when 'exercise_weight' then target_value between 0.5 and 1000
      when 'exercise_reps'   then target_value between 1 and 10000 and target_value = trunc(target_value)
      when 'cardio'          then target_value between 10 and 1000000
      when 'frequency'       then target_value between 1 and 14 and target_value = trunc(target_value)
      when 'measurement'     then target_value between 1 and 250
      else false
    end
  ),
  constraint goals_completed check ((status = 'completed') = (completed_at is not null))
);
comment on table public.goals is
  'Цели пользователя. Единицы значений зависят от вида (см. миграцию 20261208100000_goals.sql). Прогресс считается по записям пользователя.';

create index goals_user_status_idx on public.goals (user_id, status, created_at desc);
create index goals_exercise_idx on public.goals (exercise_id) where exercise_id is not null;

-- Проверки, которые не выразить через check:
--   * упражнение — системное или своё и подходящего вида;
--   * не больше 30 активных целей.
-- Триггер работает с правами вызывающего (security invoker), поэтому видит только
-- системные и собственные упражнения и собственные цели.
create or replace function private.validate_goal_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tracking text;
  v_active int;
begin
  new.title := btrim(new.title);

  if new.exercise_id is not null and (tg_op = 'INSERT' or new.exercise_id is distinct from old.exercise_id) then
    select e.tracking into v_tracking
    from public.exercises e
    where e.id = new.exercise_id and (e.user_id is null or e.user_id = new.user_id);
    if v_tracking is null then
      raise exception 'EXERCISE_NOT_AVAILABLE' using errcode = '23503';
    end if;
    if not (
      (new.type = 'exercise_weight' and v_tracking = 'weight_reps')
      or (new.type = 'exercise_reps' and v_tracking in ('reps', 'weight_reps'))
      or (new.type = 'cardio' and v_tracking = 'cardio')
    ) then
      raise exception 'GOAL_EXERCISE_MISMATCH' using errcode = '22023';
    end if;
  end if;

  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    select count(*) into v_active
    from public.goals g
    where g.user_id = new.user_id and g.status = 'active' and g.id <> new.id;
    if v_active >= 30 then
      raise exception 'GOAL_LIMIT' using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.validate_goal_row() from public, anon, authenticated;

create trigger set_updated_at before update on public.goals
  for each row execute function private.set_updated_at();
create trigger validate_row before insert or update on public.goals
  for each row execute function private.validate_goal_row();

alter table public.goals enable row level security;
revoke all on table public.goals from anon, authenticated;
grant select, insert, delete on table public.goals to authenticated;
-- Менять можно только значения (не вид, не упражнение/замер, не владельца и не created_at)
grant update (title, target_value, target_reps, target_duration_sec, target_weeks, start_value, deadline,
              status, reached_at, reach_prompt_answered, completed_at, final_value)
  on table public.goals to authenticated;

create policy goals_select_own on public.goals
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy goals_insert_own on public.goals
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy goals_update_own on public.goals
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy goals_delete_own on public.goals
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
-- ВАЖНО: никаких политик «для админа».

-- Способ учёта упражнения нельзя менять и тогда, когда на него ссылается цель
create or replace function private.validate_exercise_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  if tg_op = 'UPDATE' and (new.kind is distinct from old.kind or new.tracking is distinct from old.tracking) then
    if exists (select 1 from public.workout_exercises we where we.exercise_id = old.id)
       or exists (select 1 from public.template_exercises te where te.exercise_id = old.id)
       or exists (select 1 from public.goals g where g.exercise_id = old.id) then
      raise exception 'EXERCISE_TRACKING_LOCKED' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_exercise_row() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Текущие значения для целей (и для подсказки «сейчас: …» при создании).
-- p_specs — массив [{key, type, exercise_id, measurement_field, target_reps, target_value, timed}].
-- Возвращает для каждого key: value (лучшее/последнее значение в единицах вида),
-- value_at (когда оно получено), last_at (дата последней подходящей записи).
-- SECURITY INVOKER + явный фильтр по auth.uid(): только данные самого пользователя.
-- Учитываются только завершённые тренировки. frequency считает приложение.
-- ---------------------------------------------------------------------
create or replace function public.goal_values(p_specs jsonb)
returns table (key text, value numeric, value_at timestamptz, last_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  spec jsonb;
  v_type text;
  v_ex uuid;
  v_field text;
  v_reps int;
  v_target numeric;
  v_timed boolean;
begin
  if uid is null or p_specs is null or jsonb_typeof(p_specs) <> 'array' then
    return;
  end if;

  for spec in select t.x from jsonb_array_elements(p_specs) with ordinality as t(x, i) where t.i <= 60 loop
    key := spec ->> 'key';
    value := null; value_at := null; last_at := null;
    v_type := spec ->> 'type';
    v_ex := case when (spec ->> 'exercise_id') ~ '^[0-9a-fA-F-]{36}$' then (spec ->> 'exercise_id')::uuid end;
    v_field := spec ->> 'measurement_field';
    v_reps := greatest(coalesce(case when (spec ->> 'target_reps') ~ '^\d{1,4}$' then (spec ->> 'target_reps')::int end, 1), 1);
    v_target := case when (spec ->> 'target_value') ~ '^\d{1,9}(\.\d+)?$' then (spec ->> 'target_value')::numeric end;
    v_timed := coalesce((spec ->> 'timed')::boolean, false);

    if v_type = 'body_weight' then
      select w.weight_kg, w.measured_at, w.measured_at into value, value_at, last_at
      from public.weight_entries w
      where w.user_id = uid
      order by w.measured_at desc, w.created_at desc
      limit 1;

    elsif v_type = 'measurement' and v_field in ('chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct') then
      select (to_jsonb(m) ->> v_field)::numeric, m.measured_at, m.measured_at into value, value_at, last_at
      from public.body_measurements m
      where m.user_id = uid and (to_jsonb(m) ->> v_field) is not null
      order by m.measured_at desc, m.created_at desc
      limit 1;

    elsif v_type in ('exercise_weight', 'exercise_reps', 'cardio') and v_ex is not null then
      select max(w.started_at) into last_at
      from public.workout_exercises we
      join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
      where we.user_id = uid and we.exercise_id = v_ex and w.status = 'completed'
        and exists (select 1 from public.workout_sets s0 where s0.workout_exercise_id = we.id);

      if v_type = 'exercise_weight' then
        select s.weight_kg, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed'
          and s.weight_kg is not null and s.reps >= v_reps
        order by s.weight_kg desc, w.started_at asc
        limit 1;
      elsif v_type = 'exercise_reps' then
        select s.reps, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed' and s.reps is not null
        order by s.reps desc, w.started_at asc
        limit 1;
      elsif not v_timed then
        select s.distance_m, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed' and s.distance_m is not null
        order by s.distance_m desc, w.started_at asc
        limit 1;
      elsif v_target is not null then
        -- Лучшее время среди подходов, где дистанция не меньше цели
        select s.duration_sec, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed'
          and s.distance_m >= v_target and s.duration_sec is not null
        order by s.duration_sec asc, w.started_at asc
        limit 1;
      end if;
    end if;

    return next;
  end loop;
end;
$$;
revoke all on function public.goal_values(jsonb) from public, anon;
grant execute on function public.goal_values(jsonb) to authenticated;
