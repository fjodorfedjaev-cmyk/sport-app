-- =====================================================================
-- 1) Считаются только отмеченные подходы (is_done): история «в прошлый раз», аналитика,
--    рекорды, цели и ИИ-разбор пропускают неотмеченные подходы старых тренировок.
--    Старые данные не удаляются.
-- 2) Общий рекорд для похожих упражнений: exercises.record_group («Бег» у системных
--    «Бег» и «Беговая дорожка»). Клиент колонку не меняет (нет права UPDATE на неё).
-- 3) update_templates_from_workout: отмеченные подходы завершённой тренировки переносятся
--    во ВСЕ шаблоны пользователя с этим упражнением — одной транзакцией, только если эта
--    тренировка самая свежая по упражнению. Заменяет update_template_from_workout
--    (старая удаляется отдельной миграцией после выкладки нового приложения).
-- =====================================================================

-- ---------- 2. Группа рекордов ----------
alter table public.exercises
  add column record_group text check (record_group is null or char_length(record_group) between 1 and 40);
comment on column public.exercises.record_group is
  'Общая категория рекордов (например, «Бег» для бега и беговой дорожки). Пусто — рекорды по самому упражнению.';

update public.exercises set record_group = 'Бег'
where user_id is null and name in ('Бег', 'Беговая дорожка');

-- ---------- 1. Только отмеченные подходы ----------
create or replace function public.analytics_summary(p_from timestamptz, p_to timestamptz)
returns table (
  workouts int,
  duration_min int,
  tonnage_kg numeric,
  distance_m numeric,
  weight_last numeric,
  weight_before numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with w as (
    select w.id, w.duration_min
    from public.workouts w
    where w.user_id = (select auth.uid()) and w.status = 'completed'
      and w.started_at >= p_from and w.started_at < p_to
  ), s as (
    select s.weight_kg, s.reps, s.distance_m, e.tracking, e.load_per_hand
    from public.workout_sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
    join w on w.id = we.workout_id
    join public.exercises e on e.id = we.exercise_id
    where s.user_id = (select auth.uid())
  )
  select
    (select count(*)::int from w),
    (select coalesce(sum(w.duration_min), 0)::int from w),
    (select coalesce(sum(s.weight_kg * s.reps * case when s.load_per_hand then 2 else 1 end) filter (where s.tracking = 'weight_reps'), 0) from s),
    (select coalesce(sum(s.distance_m), 0) from s),
    (select x.weight_kg from public.weight_entries x
      where x.user_id = (select auth.uid()) and x.measured_at >= p_from and x.measured_at < p_to
      order by x.measured_at desc, x.created_at desc limit 1),
    (select x.weight_kg from public.weight_entries x
      where x.user_id = (select auth.uid()) and x.measured_at < p_from
      order by x.measured_at desc, x.created_at desc limit 1)
  where (select auth.uid()) is not null;
$$;

create or replace function public.analytics_exercises()
returns table (exercise_id uuid, name text, kind text, tracking text, is_archived boolean, sessions int, last_at timestamptz,
               load_per_hand boolean, reps_per_side boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.id, e.name, e.kind::text, e.tracking::text, e.is_archived,
         count(distinct w.id)::int, max(w.started_at), e.load_per_hand, e.reps_per_side
  from public.workout_exercises we
  join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
  join public.exercises e on e.id = we.exercise_id
  where we.user_id = (select auth.uid()) and w.status = 'completed'
    and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done)
  group by e.id, e.name, e.kind, e.tracking, e.is_archived, e.load_per_hand, e.reps_per_side;
$$;

create or replace function public.exercise_sessions(p_exercise_id uuid, p_since timestamptz default null)
returns table (
  workout_id uuid,
  started_at timestamptz,
  title text,
  best_weight numeric,      -- самый тяжёлый подход (кг; для гантелей — одна гантель)
  best_e1rm numeric,        -- расчётный максимум на 1 раз (Эпли), подходы до 12 повторов
  tonnage numeric,          -- сумма вес × повторы (для веса на руку ×2)
  max_reps int,
  best_duration int,
  total_distance numeric,
  paired_duration int,
  paired_distance numeric,
  sets jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select w.id, w.started_at, w.title,
    max(s.weight_kg) filter (where s.reps >= 1),
    max(s.weight_kg * (1 + s.reps / 30.0)) filter (where s.reps between 1 and 12 and s.weight_kg > 0),
    coalesce(sum(s.weight_kg * s.reps * case when e.load_per_hand then 2 else 1 end), 0),
    max(s.reps),
    max(s.duration_sec),
    coalesce(sum(s.distance_m), 0),
    sum(s.duration_sec) filter (where s.duration_sec > 0 and s.distance_m > 0)::int,
    sum(s.distance_m) filter (where s.duration_sec > 0 and s.distance_m > 0),
    jsonb_agg(jsonb_build_object('reps', s.reps, 'weight_kg', s.weight_kg, 'duration_sec', s.duration_sec, 'distance_m', s.distance_m, 'incline_pct', s.incline_pct)
              order by we.position, s.position)
  from public.workout_sets s
  join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
  join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
  join public.exercises e on e.id = we.exercise_id
  where s.user_id = (select auth.uid()) and we.exercise_id = p_exercise_id and w.status = 'completed'
    and (p_since is null or w.started_at >= p_since)
  group by w.id, w.started_at, w.title
  order by w.started_at;
$$;

create or replace function public.exercise_history(p_exercise_ids uuid[], p_limit integer default 1)
returns table (exercise_id uuid, workout_id uuid, started_at timestamptz, title text, sets jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.id, h.workout_id, h.started_at, h.title, h.sets
  from unnest(p_exercise_ids[1:200]) as e(id)
  cross join lateral (
    select w.id as workout_id, w.started_at, w.title,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'reps', s.reps, 'weight_kg', s.weight_kg,
                     'duration_sec', s.duration_sec, 'distance_m', s.distance_m, 'incline_pct', s.incline_pct) order by s.position), '[]'::jsonb)
              from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done) as sets
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where we.exercise_id = e.id
      and we.user_id = (select auth.uid())
      and w.status = 'completed'
      and exists (select 1 from public.workout_sets s2 where s2.workout_exercise_id = we.id and s2.is_done)
    order by w.started_at desc, we.position
    limit least(greatest(coalesce(p_limit, 1), 1), 50)
  ) h;
$$;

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
        and exists (select 1 from public.workout_sets s0 where s0.workout_exercise_id = we.id and s0.is_done);

      if v_type = 'exercise_weight' then
        select s.weight_kg, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed'
          and s.weight_kg is not null and s.reps >= v_reps
        order by s.weight_kg desc, w.started_at asc
        limit 1;
      elsif v_type = 'exercise_reps' then
        select s.reps, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed' and s.reps is not null
        order by s.reps desc, w.started_at asc
        limit 1;
      elsif not v_timed then
        select s.distance_m, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
        join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
        where s.user_id = uid and we.exercise_id = v_ex and w.status = 'completed' and s.distance_m is not null
        order by s.distance_m desc, w.started_at asc
        limit 1;
      elsif v_target is not null then
        -- Лучшее время среди подходов, где дистанция не меньше цели
        select s.duration_sec, w.started_at into value, value_at
        from public.workout_sets s
        join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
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

create or replace function private.wr_goal_value(p_user_id uuid, p_goal public.goals, p_at timestamptz)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v numeric;
begin
  if p_goal.type = 'body_weight' then
    select w.weight_kg into v from public.weight_entries w
    where w.user_id = p_user_id and w.measured_at < p_at
    order by w.measured_at desc, w.created_at desc limit 1;
  elsif p_goal.type = 'measurement' then
    select (to_jsonb(m) ->> p_goal.measurement_field)::numeric into v from public.body_measurements m
    where m.user_id = p_user_id and m.measured_at < p_at and (to_jsonb(m) ->> p_goal.measurement_field) is not null
    order by m.measured_at desc, m.created_at desc limit 1;
  elsif p_goal.type in ('exercise_weight', 'exercise_reps', 'cardio') then
    select case
             when p_goal.type = 'exercise_weight' then max(s.weight_kg) filter (where s.reps >= coalesce(p_goal.target_reps, 1))
             when p_goal.type = 'exercise_reps' then max(s.reps)
             when p_goal.target_duration_sec is null then max(s.distance_m)
             else min(s.duration_sec) filter (where s.distance_m >= p_goal.target_value)
           end into v
    from public.workout_sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
    join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
    where s.user_id = p_user_id and we.exercise_id = p_goal.exercise_id
      and w.status = 'completed' and w.started_at < p_at;
  end if;
  return v;
end;
$$;

create or replace function public.weekly_review_stats(p_user_id uuid, p_week_start date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_tz text;
  v_birth date;
  v_height numeric;
  v_sex text;
  v_wso smallint;
  v_units jsonb;
  t_from timestamptz;            -- начало недели 7 (8 недель назад)
  t_end timestamptz;             -- конец разбираемой недели
  v_buckets jsonb;
  v_weeks jsonb;
  v_strength jsonb;
  v_cardio jsonb;
  v_weight jsonb;
  v_meas jsonb := '{}'::jsonb;
  v_goals jsonb;
  v_planned jsonb;
  v_notes jsonb;
  v_f text;
  v_last numeric; v_last_at timestamptz; v_prev numeric;
  v_wcount int; v_mcount int;
  m0 jsonb; m1 jsonb; w0 jsonb; w1 jsonb;
begin
  select coalesce(p.timezone, 'UTC'), p.birth_date, p.height_cm, p.sex, coalesce(s.week_starts_on, 1),
         jsonb_build_object('weight', s.weight_unit, 'length', s.length_unit, 'distance', s.distance_unit)
    into v_tz, v_birth, v_height, v_sex, v_wso, v_units
  from public.user_settings s left join public.profiles p on p.id = s.user_id
  where s.user_id = p_user_id;
  if v_tz is null then
    return null;
  end if;

  t_from := (p_week_start - 49)::timestamp at time zone v_tz;
  t_end := (p_week_start + 7)::timestamp at time zone v_tz;

  drop table if exists pg_temp.wr_w;
  drop table if exists pg_temp.wr_s;

  create temp table wr_w on commit drop as
  select w.id as wid, w.started_at, (w.started_at at time zone v_tz)::date as d,
         (p_week_start - (w.started_at at time zone v_tz)::date + 6) / 7 as wi,
         w.duration_min, w.title, w.note
  from public.workouts w
  where w.user_id = p_user_id and w.status = 'completed' and w.started_at >= t_from and w.started_at < t_end;

  create temp table wr_s on commit drop as
  select w.wid, w.started_at, w.d, w.wi, e.id as eid, e.name, e.kind, e.tracking, e.muscle_group,
         e.load_per_hand, e.reps_per_side, we.position as epos, s.position as spos,
         s.reps, s.weight_kg, s.duration_sec, s.distance_m, s.incline_pct
  from pg_temp.wr_w w
  join public.workout_exercises we on we.workout_id = w.wid and we.user_id = p_user_id
  join public.exercises e on e.id = we.exercise_id
  join public.workout_sets s on s.workout_exercise_id = we.id and s.user_id = p_user_id and s.is_done;

  -- Показатели по корзинам: недели 0–4 и два «месяца» по 4 недели.
  with b(k, lo, hi) as (
    values ('w0', 0, 0), ('w1', 1, 1), ('w2', 2, 2), ('w3', 3, 3), ('w4', 4, 4), ('m0', 0, 3), ('m1', 4, 7)
  ), wk as (
    select b.k, count(w.wid)::int as workouts, coalesce(sum(w.duration_min), 0)::int as minutes
    from b left join pg_temp.wr_w w on w.wi between b.lo and b.hi
    group by b.k
  ), st as (
    select b.k,
      round(coalesce(sum(s.weight_kg * s.reps * case when s.load_per_hand then 2 else 1 end)
                     filter (where s.tracking = 'weight_reps'), 0), 1) as tonnage_kg,
      count(s.wid) filter (where s.kind = 'strength')::int as sets,
      round(coalesce(sum(s.distance_m) filter (where s.kind = 'cardio'), 0)) as cardio_distance_m,
      coalesce(sum(s.duration_sec) filter (where s.kind = 'cardio'), 0)::int as cardio_duration_sec,
      round(sum(s.duration_sec) filter (where s.kind = 'cardio' and s.distance_m > 0 and s.duration_sec > 0) * 1000.0
            / nullif(sum(s.distance_m) filter (where s.kind = 'cardio' and s.distance_m > 0 and s.duration_sec > 0), 0)) as cardio_pace_sec_per_km,
      round(avg(s.incline_pct) filter (where s.kind = 'cardio'), 1) as cardio_incline_avg_pct
    from b left join pg_temp.wr_s s on s.wi between b.lo and b.hi
    group by b.k
  ), mg as (
    select x.k, jsonb_object_agg(x.muscle_group, x.n order by x.muscle_group) as by_muscle
    from (
      select b.k, s.muscle_group, count(*)::int as n
      from b join pg_temp.wr_s s on s.wi between b.lo and b.hi
      where s.kind = 'strength' and s.muscle_group is not null
      group by b.k, s.muscle_group
    ) x group by x.k
  )
  select jsonb_object_agg(wk.k, jsonb_build_object(
           'workouts', wk.workouts, 'minutes', wk.minutes, 'tonnage_kg', st.tonnage_kg, 'sets', st.sets,
           'sets_by_muscle', coalesce(mg.by_muscle, '{}'::jsonb),
           'cardio_distance_m', st.cardio_distance_m, 'cardio_duration_sec', st.cardio_duration_sec,
           'cardio_pace_sec_per_km', st.cardio_pace_sec_per_km, 'cardio_incline_avg_pct', st.cardio_incline_avg_pct))
    into v_buckets
  from wk join st on st.k = wk.k left join mg on mg.k = wk.k;

  select jsonb_agg((v_buckets -> ('w' || g)) || jsonb_build_object('week_start', p_week_start - 7 * g) order by g)
    into v_weeks
  from generate_series(0, 4) g;

  w0 := v_buckets -> 'w0'; w1 := v_buckets -> 'w1';
  m0 := v_buckets -> 'm0'; m1 := v_buckets -> 'm1';
  m0 := m0 || jsonb_build_object('sets_by_muscle_avg_week',
          coalesce((select jsonb_object_agg(k, round(v::numeric / 4, 1)) from jsonb_each_text(m0 -> 'sets_by_muscle') as t(k, v)), '{}'::jsonb));
  m1 := m1 || jsonb_build_object('sets_by_muscle_avg_week',
          coalesce((select jsonb_object_agg(k, round(v::numeric / 4, 1)) from jsonb_each_text(m1 -> 'sets_by_muscle') as t(k, v)), '{}'::jsonb));

  -- Силовые упражнения за 8 недель: выполнения (подход = [повторы, кг, сек]), лучший подход,
  -- расчётный максимум (Эпли), тренд: up — последняя тренировка лучшая, plateau — 3+ тренировки без
  -- улучшения, down — последняя хуже лучшей прежней на 5%+, steady — 1–2 без улучшения, insufficient — одна.
  with sess as (
    select s.eid, s.wid, min(s.started_at) as started_at, min(s.d) as d, min(s.wi) as wi,
           jsonb_agg(jsonb_build_array(s.reps, s.weight_kg, s.duration_sec) order by s.spos) as sets,
           round(max(s.weight_kg * (1 + s.reps / 30.0)) filter (where s.weight_kg > 0 and s.reps between 1 and 12), 1) as e1rm_kg,
           max(s.reps) as max_reps, max(s.duration_sec) as max_duration_sec,
           min(s.tracking) as tracking, bool_or(s.weight_kg > 0) as has_weight
    from pg_temp.wr_s s where s.kind = 'strength'
    group by s.eid, s.wid
  ), sm as (
    -- Мера прогресса: с весом — расчётный максимум, на время — лучшее время, иначе — повторы.
    select sess.*, case when bool_or(sess.has_weight) over (partition by sess.eid) then sess.e1rm_kg
                        when sess.tracking = 'duration' then sess.max_duration_sec
                        else sess.max_reps end as metric
    from sess
  ), m as (
    select sm.*,
           row_number() over (partition by sm.eid order by sm.started_at) as rn,
           count(*) over (partition by sm.eid) as n,
           max(sm.metric) over (partition by sm.eid order by sm.started_at
             rows between unbounded preceding and 1 preceding) as prev_best
    from sm
  ), agg as (
    select m.eid, max(m.n) as n,
           coalesce(max(m.rn) filter (where m.metric is not null and (m.prev_best is null or m.metric > m.prev_best)), 0) as last_pr_rn,
           (array_agg(m.metric order by m.rn desc))[1] as last_metric,
           (array_agg(m.prev_best order by m.rn desc))[1] as best_before_last,
           bool_or(m.wi = 0) as done_last_week,
           jsonb_agg(jsonb_build_object('date', m.d, 'sets', m.sets, 'e1rm_kg', m.e1rm_kg, 'max_reps', m.max_reps, 'max_duration_sec', m.max_duration_sec)
                     order by m.rn) as sessions
    from m group by m.eid
  ), best as (
    select distinct on (s.eid) s.eid, jsonb_build_object('date', s.d, 'reps', s.reps, 'weight_kg', s.weight_kg) as best_set
    from pg_temp.wr_s s where s.kind = 'strength' and s.reps is not null
    order by s.eid, s.weight_kg desc nulls last, s.reps desc, s.started_at
  ), ex as (
    select distinct on (s.eid) s.eid, s.name, s.muscle_group, s.tracking, s.load_per_hand, s.reps_per_side
    from pg_temp.wr_s s where s.kind = 'strength'
  )
  select jsonb_agg(jsonb_build_object(
           'exercise', ex.name, 'muscle_group', ex.muscle_group, 'tracking', ex.tracking,
           'per_hand', ex.load_per_hand, 'per_side', ex.reps_per_side,
           'done_last_week', agg.done_last_week, 'sessions', agg.sessions, 'best_set', best.best_set,
           'sessions_without_progress', agg.n - agg.last_pr_rn,
           'trend', case
             when agg.n < 2 then 'insufficient'
             when agg.last_metric < 0.95 * agg.best_before_last then 'down'
             when agg.n - agg.last_pr_rn >= 3 then 'plateau'
             when agg.n - agg.last_pr_rn = 0 then 'up'
             else 'steady' end)
         order by agg.done_last_week desc, ex.name)
    into v_strength
  from agg join ex on ex.eid = agg.eid left join best on best.eid = agg.eid;

  -- Кардио за 8 недель: по неделям и самая длинная тренировка.
  with per_wk as (
    select s.eid, s.wi, count(distinct s.wid)::int as sessions,
           round(coalesce(sum(s.distance_m), 0)) as distance_m, coalesce(sum(s.duration_sec), 0)::int as duration_sec,
           round(sum(s.duration_sec) filter (where s.distance_m > 0 and s.duration_sec > 0) * 1000.0
                 / nullif(sum(s.distance_m) filter (where s.distance_m > 0 and s.duration_sec > 0), 0)) as pace_sec_per_km,
           round(avg(s.incline_pct), 1) as incline_avg_pct
    from pg_temp.wr_s s where s.kind = 'cardio'
    group by s.eid, s.wi
  ), longest as (
    select distinct on (x.eid) x.eid, jsonb_build_object('date', x.d, 'distance_m', x.dist, 'duration_sec', x.dur) as longest
    from (
      select s.eid, s.wid, min(s.d) as d, round(sum(s.distance_m)) as dist, sum(s.duration_sec)::int as dur
      from pg_temp.wr_s s where s.kind = 'cardio' group by s.eid, s.wid
    ) x
    order by x.eid, x.dist desc nulls last, x.dur desc nulls last
  ), ex as (
    select distinct on (s.eid) s.eid, s.name, s.tracking from pg_temp.wr_s s where s.kind = 'cardio'
  )
  select jsonb_agg(jsonb_build_object(
           'exercise', ex.name, 'tracking', ex.tracking,
           'done_last_week', exists (select 1 from per_wk p where p.eid = ex.eid and p.wi = 0),
           'by_week', (select jsonb_agg(jsonb_build_object('week_start', p_week_start - 7 * p.wi, 'sessions', p.sessions,
                         'distance_m', p.distance_m, 'duration_sec', p.duration_sec, 'pace_sec_per_km', p.pace_sec_per_km,
                         'incline_avg_pct', p.incline_avg_pct) order by p.wi)
                       from per_wk p where p.eid = ex.eid),
           'longest', l.longest) order by ex.name)
    into v_cardio
  from ex left join longest l on l.eid = ex.eid;

  -- Вес тела: средний за неделю за 12 недель.
  select jsonb_agg(jsonb_build_object('week_start', p_week_start - 7 * x.wi, 'avg_kg', x.avg_kg, 'entries', x.n) order by x.wi)
    into v_weight
  from (
    select (p_week_start - (w.measured_at at time zone v_tz)::date + 6) / 7 as wi,
           round(avg(w.weight_kg), 2) as avg_kg, count(*)::int as n
    from public.weight_entries w
    where w.user_id = p_user_id
      and w.measured_at >= (p_week_start - 77)::timestamp at time zone v_tz and w.measured_at < t_end
    group by 1
  ) x;

  select count(*) into v_wcount from public.weight_entries w
  where w.user_id = p_user_id and w.measured_at >= (p_week_start::timestamp at time zone v_tz) and w.measured_at < t_end;
  select count(*) into v_mcount from public.body_measurements m
  where m.user_id = p_user_id and m.measured_at >= (p_week_start::timestamp at time zone v_tz) and m.measured_at < t_end;

  -- Замеры: последнее значение на конец недели и изменение за 4 недели.
  foreach v_f in array array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct'] loop
    v_last := null; v_last_at := null; v_prev := null;
    select (to_jsonb(m) ->> v_f)::numeric, m.measured_at into v_last, v_last_at from public.body_measurements m
    where m.user_id = p_user_id and m.measured_at < t_end and (to_jsonb(m) ->> v_f) is not null
    order by m.measured_at desc, m.created_at desc limit 1;
    if v_last is not null then
      select (to_jsonb(m) ->> v_f)::numeric into v_prev from public.body_measurements m
      where m.user_id = p_user_id and m.measured_at < t_end - interval '28 days' and (to_jsonb(m) ->> v_f) is not null
      order by m.measured_at desc, m.created_at desc limit 1;
      v_meas := v_meas || jsonb_build_object(v_f, jsonb_build_object(
        'last', v_last, 'last_date', (v_last_at at time zone v_tz)::date,
        'month_ago', v_prev, 'change_month', v_last - v_prev));
    end if;
  end loop;

  -- Активные цели: значение на конец недели, неделю и 4 недели назад.
  select jsonb_agg(jsonb_build_object(
           'type', g.type, 'title', g.title, 'exercise', e.name, 'per_hand', e.load_per_hand, 'per_side', e.reps_per_side,
           'measurement_field', g.measurement_field, 'target_value', g.target_value, 'target_reps', g.target_reps,
           'target_duration_sec', g.target_duration_sec, 'target_weeks', g.target_weeks, 'start_value', g.start_value,
           'deadline', g.deadline, 'created', (g.created_at at time zone v_tz)::date, 'reached', g.reached_at is not null,
           'current', case when g.type = 'frequency' then (w0 ->> 'workouts')::numeric
                           else private.wr_goal_value(p_user_id, g, t_end) end,
           'week_ago', case when g.type = 'frequency' then (w1 ->> 'workouts')::numeric
                            else private.wr_goal_value(p_user_id, g, t_end - interval '7 days') end,
           'month_ago', case when g.type = 'frequency' then round((m0 ->> 'workouts')::numeric / 4, 1)
                             else private.wr_goal_value(p_user_id, g, t_end - interval '28 days') end)
         order by g.created_at)
    into v_goals
  from public.goals g left join public.exercises e on e.id = g.exercise_id
  where g.user_id = p_user_id and g.status = 'active';

  -- Запланированные тренировки на неделю вперёд.
  select jsonb_agg(jsonb_build_object('date', w.planned_date, 'title', w.title,
           'exercises', (select jsonb_agg(e.name order by we.position) from public.workout_exercises we
                         join public.exercises e on e.id = we.exercise_id
                         where we.workout_id = w.id and we.user_id = p_user_id)) order by w.planned_date)
    into v_planned
  from public.workouts w
  where w.user_id = p_user_id and w.status = 'planned'
    and w.planned_date between p_week_start + 7 and p_week_start + 13;

  -- Заметки за 4 недели (там может быть боль).
  select jsonb_agg(x.j order by x.d) into v_notes
  from (
    select w.d, jsonb_build_object('date', w.d, 'workout', w.title, 'note', left(w.note, 300)) as j
    from pg_temp.wr_w w where w.wi <= 3 and coalesce(btrim(w.note), '') <> ''
    union all
    select w.d, jsonb_build_object('date', w.d, 'workout', w.title, 'exercise', e.name, 'note', left(we.note, 300))
    from pg_temp.wr_w w
    join public.workout_exercises we on we.workout_id = w.wid and we.user_id = p_user_id
    join public.exercises e on e.id = we.exercise_id
    where w.wi <= 3 and coalesce(btrim(we.note), '') <> ''
    limit 40
  ) x;

  return jsonb_build_object(
    'version', 1,
    'week_start', p_week_start,
    'week_end', p_week_start + 6,
    'week_starts_on', v_wso,
    'units', v_units,
    'profile', jsonb_build_object(
      'age', case when v_birth is not null then extract(year from age(p_week_start + 7, v_birth))::int end,
      'height_cm', v_height, 'sex', v_sex),
    'has_activity', (w0 ->> 'workouts')::int > 0 or v_wcount > 0 or v_mcount > 0,
    'last_week', jsonb_build_object('workouts', (w0 ->> 'workouts')::int, 'weigh_ins', v_wcount, 'measurements', v_mcount),
    'weeks', v_weeks,
    'week_vs_prev', jsonb_build_object('cur', w0, 'prev', w1,
      'change_pct', (select jsonb_object_agg(k, private.wr_pct((w0 ->> k)::numeric, (w1 ->> k)::numeric))
                     from unnest(array['workouts','minutes','tonnage_kg','sets','cardio_distance_m','cardio_duration_sec','cardio_pace_sec_per_km']) k)),
    'month_vs_prev', jsonb_build_object('cur', m0, 'prev', m1,
      'change_pct', (select jsonb_object_agg(k, private.wr_pct((m0 ->> k)::numeric, (m1 ->> k)::numeric))
                     from unnest(array['workouts','minutes','tonnage_kg','sets','cardio_distance_m','cardio_duration_sec','cardio_pace_sec_per_km']) k)),
    'strength', coalesce(v_strength, '[]'::jsonb),
    'cardio', coalesce(v_cardio, '[]'::jsonb),
    'body', jsonb_build_object('weight_weekly', coalesce(v_weight, '[]'::jsonb), 'measurements', v_meas),
    'goals', coalesce(v_goals, '[]'::jsonb),
    'planned_next_week', coalesce(v_planned, '[]'::jsonb),
    'notes', coalesce(v_notes, '[]'::jsonb)
  );
end;
$$;

-- ---------- 2. Рекорды по группам ----------
-- group_key — общий ключ категории (record_group или само упражнение), group_name — её название.
-- exercise_id/exercise_name — упражнение, в котором поставлен рекорд.
drop function public.personal_records();
create function public.personal_records()
returns table (
  exercise_id uuid, exercise_name text, tracking text, record text,
  value numeric, reps int, weight_kg numeric, duration_sec int, distance_m numeric,
  workout_id uuid, achieved_at timestamptz, load_per_hand boolean, reps_per_side boolean,
  group_key text, group_name text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select e.id as exercise_id, e.name as exercise_name, e.tracking::text as tracking,
           e.load_per_hand, e.reps_per_side,
           case when e.record_group is not null then 'group:' || e.record_group else e.id::text end as group_key,
           coalesce(e.record_group, e.name) as group_name,
           s.reps, s.weight_kg, s.duration_sec, s.distance_m, w.id as workout_id, w.started_at
    from public.workout_sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id and s.is_done
    join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
    join public.exercises e on e.id = we.exercise_id
    where s.user_id = (select auth.uid()) and w.status = 'completed'
  ), c as (
    select b.*, 'best_weight'::text as record, b.weight_kg as value, 1 as dir
      from b where b.tracking = 'weight_reps' and b.weight_kg > 0 and b.reps >= 1
    union all
    select b.*, 'weight_' || n, b.weight_kg, 1
      from b cross join (values (3), (5), (10)) as v(n)
      where b.tracking = 'weight_reps' and b.weight_kg > 0 and b.reps >= v.n
    union all
    select b.*, 'max_reps', b.reps, 1
      from b where b.tracking in ('weight_reps', 'reps') and b.reps >= 1
    union all
    select b.*, 'max_duration', b.duration_sec, 1
      from b where b.tracking in ('duration', 'cardio') and b.duration_sec > 0
    union all
    select b.*, 'max_distance', b.distance_m, 1
      from b where b.tracking = 'cardio' and b.distance_m > 0
    union all
    select b.*, 'best_pace', b.duration_sec / (b.distance_m / 1000.0), -1
      from b where b.tracking = 'cardio' and b.distance_m >= 1000 and b.duration_sec > 0
  )
  select distinct on (c.group_key, c.record)
    c.exercise_id, c.exercise_name, c.tracking, c.record,
    round(c.value, 2), c.reps, c.weight_kg, c.duration_sec, c.distance_m, c.workout_id, c.started_at,
    c.load_per_hand, c.reps_per_side, c.group_key, c.group_name
  from c
  order by c.group_key, c.record, c.value * c.dir desc,
           coalesce(c.weight_kg, 0) desc,
           c.started_at asc;
$$;
revoke all on function public.personal_records() from public, anon;
grant execute on function public.personal_records() to authenticated;

-- ---------- 3. Новые подходы обновляют все шаблоны ----------
-- Для каждого упражнения тренировки с отмеченными подходами, если эта тренировка — самая
-- свежая завершённая по упражнению (по started_at), во всех шаблонах пользователя подходы
-- этого упражнения заменяются отмеченными подходами (в том же порядке). Повторы упражнения
-- сопоставляются по порядку; лишние вхождения в шаблоне получают подходы первого вхождения.
-- Упражнения шаблонов, которых не было в тренировке, и порядок упражнений не меняются.
-- p_add_new = true — в шаблон, по которому начата тренировка, добавляются упражнения,
-- которых в нём не было. Возвращает названия шаблонов, где что-то изменилось.
create function public.update_templates_from_workout(p_workout_id uuid, p_add_new boolean default false)
returns text[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_template uuid;
  v_started timestamptz;
  v_pos integer;
  v_te uuid;
  v_changed uuid[] := '{}';
  v_old jsonb;
  v_new jsonb;
  r record;
begin
  select w.template_id, w.started_at into v_template, v_started
  from public.workouts w
  where w.id = p_workout_id and w.user_id = uid and w.status = 'completed';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Все шаблоны пользователя меняются в одной транзакции; блокировка — от параллельных правок
  perform 1 from public.workout_templates t where t.user_id = uid order by t.id for update;

  for r in
    with we as (
      select we.id, we.exercise_id,
             row_number() over (partition by we.exercise_id order by we.position, we.id) as k
      from public.workout_exercises we
      where we.workout_id = p_workout_id and we.user_id = uid
        and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done)
    ), fresh as (
      select we.* from we
      where not exists (
        select 1
        from public.workout_exercises we2
        join public.workouts w2 on w2.id = we2.workout_id and w2.user_id = we2.user_id
        where we2.user_id = uid and we2.exercise_id = we.exercise_id
          and w2.status = 'completed' and w2.id <> p_workout_id
          and (w2.started_at > v_started or (w2.started_at = v_started and w2.id > p_workout_id))
          and exists (select 1 from public.workout_sets s2 where s2.workout_exercise_id = we2.id and s2.is_done)
      )
    ), te as (
      select te.id, te.template_id, te.exercise_id,
             row_number() over (partition by te.template_id, te.exercise_id order by te.position, te.id) as k
      from public.template_exercises te
      where te.user_id = uid
    )
    select te.id as te_id, te.template_id, coalesce(m.id, f1.id) as we_id
    from te
    join fresh f1 on f1.exercise_id = te.exercise_id and f1.k = 1
    left join fresh m on m.exercise_id = te.exercise_id and m.k = te.k
  loop
    select coalesce(jsonb_agg(jsonb_build_array(ts.reps, ts.weight_kg, ts.duration_sec, ts.distance_m, ts.incline_pct) order by ts.position, ts.id), '[]')
      into v_old from public.template_sets ts where ts.template_exercise_id = r.te_id;
    select coalesce(jsonb_agg(jsonb_build_array(s.reps, s.weight_kg, s.duration_sec, s.distance_m, s.incline_pct) order by s.position, s.id), '[]')
      into v_new from public.workout_sets s where s.workout_exercise_id = r.we_id and s.is_done;
    continue when v_old = v_new;

    delete from public.template_sets where template_exercise_id = r.te_id;
    insert into public.template_sets (template_exercise_id, position, reps, weight_kg, duration_sec, distance_m, incline_pct)
    select r.te_id, (row_number() over (order by s.position, s.id) - 1)::int,
           s.reps, s.weight_kg, s.duration_sec, s.distance_m, s.incline_pct
    from public.workout_sets s
    where s.workout_exercise_id = r.we_id and s.is_done;
    if not r.template_id = any(v_changed) then
      v_changed := v_changed || r.template_id;
    end if;
  end loop;

  if p_add_new and v_template is not null
     and exists (select 1 from public.workout_templates t where t.id = v_template and t.user_id = uid) then
    select coalesce(max(te.position), -1) + 1 into v_pos from public.template_exercises te where te.template_id = v_template;
    for r in
      select we.id as we_id, we.exercise_id
      from public.workout_exercises we
      where we.workout_id = p_workout_id and we.user_id = uid
        and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done)
      order by we.position, we.id
    loop
      continue when exists (select 1 from public.template_exercises te where te.template_id = v_template and te.exercise_id = r.exercise_id);
      exit when v_pos >= 100;
      insert into public.template_exercises (template_id, exercise_id, position)
      values (v_template, r.exercise_id, v_pos)
      returning id into v_te;
      insert into public.template_sets (template_exercise_id, position, reps, weight_kg, duration_sec, distance_m, incline_pct)
      select v_te, (row_number() over (order by s.position, s.id) - 1)::int,
             s.reps, s.weight_kg, s.duration_sec, s.distance_m, s.incline_pct
      from public.workout_sets s
      where s.workout_exercise_id = r.we_id and s.is_done;
      v_pos := v_pos + 1;
      if not v_template = any(v_changed) then
        v_changed := v_changed || v_template;
      end if;
    end loop;
  end if;

  return coalesce((select array_agg(t.name order by t.name) from public.workout_templates t where t.id = any(v_changed)), '{}');
end;
$$;
revoke all on function public.update_templates_from_workout(uuid, boolean) from public, anon;
grant execute on function public.update_templates_from_workout(uuid, boolean) to authenticated;
