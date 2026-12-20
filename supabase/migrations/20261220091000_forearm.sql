-- =====================================================================
-- Замер «Предплечье»: body_measurements.forearm_cm (15–60 см).
-- Новый ключ разрешён в настройках замеров и в целях вида «замер».
-- Тем, у кого включены все прежние замеры, предплечье добавляется автоматически.
-- =====================================================================

alter table public.body_measurements
  add column forearm_cm numeric(5,1) check (forearm_cm between 15 and 60);
comment on column public.body_measurements.forearm_cm is 'Предплечье, см.';

alter table public.body_measurements
  drop constraint body_measurements_not_empty,
  add constraint body_measurements_not_empty check (
    num_nonnulls(chest_cm, waist_cm, hips_cm, shoulders_cm, neck_cm, biceps_cm, forearm_cm, thigh_cm, calf_cm, body_fat_pct) >= 1
  );

grant update (forearm_cm) on table public.body_measurements to authenticated;

-- ---------- Настройки: какие замеры показывать ----------
alter table public.user_settings
  drop constraint user_settings_measurement_fields_valid,
  alter column measurement_fields set default array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct']::text[],
  add constraint user_settings_measurement_fields_valid check (
    cardinality(measurement_fields) between 1 and 10
    and measurement_fields <@ array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
    and private.text_array_is_set(measurement_fields)
  );

update public.user_settings
set measurement_fields = array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
where measurement_fields @> array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
  and not ('forearm_cm' = any (measurement_fields));

-- ---------- Цели вида «замер» ----------
alter table public.goals
  drop constraint goals_measurement_field_check,
  add constraint goals_measurement_field_check check (
    measurement_field in ('chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct')
  );

-- Текущие значения целей: то же, плюс forearm_cm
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

    elsif v_type = 'measurement' and v_field in ('chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct') then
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
