-- =====================================================================
-- Гантели и гиперэкстензия.
--  * exercises.load_per_hand — вес указан за одну гантель («кг/рука»);
--    тоннаж для таких упражнений считается ×2, рекорды и цели — по одной гантели.
--  * exercises.reps_per_side — повторы делаются на каждую сторону по очереди.
--  * «Гиперэкстензия»: вес и повторы (вес необязательный — пустой = свой вес).
-- Старые подходы не пересчитываются: в них уже вес одной гантели.
-- =====================================================================

alter table public.exercises
  add column load_per_hand boolean not null default false,
  add column reps_per_side boolean not null default false,
  add constraint exercises_load_per_hand_weight check (not load_per_hand or tracking = 'weight_reps'),
  add constraint exercises_reps_per_side_reps check (not reps_per_side or tracking in ('weight_reps', 'reps'));
comment on column public.exercises.load_per_hand is 'Вес — одна гантель («на руку»). Тоннаж ×2.';
comment on column public.exercises.reps_per_side is 'Повторы — на каждую сторону (руку/ногу) по очереди.';

-- Свои упражнения пользователь меняет сам; системные политика exercises_update_own не пропускает
grant update (load_per_hand, reps_per_side) on table public.exercises to authenticated;

update public.exercises set load_per_hand = true
where user_id is null and name in (
  'Выпады с гантелями', 'Жим гантелей лёжа', 'Жим гантелей на наклонной скамье', 'Жим гантелей сидя',
  'Махи гантелями в наклоне', 'Махи гантелями в стороны', 'Молотки с гантелями', 'Подъём гантелей на бицепс',
  'Разводка гантелей лёжа', 'Тяга гантели в наклоне');

update public.exercises set reps_per_side = true
where user_id is null and name in ('Тяга гантели в наклоне', 'Выпады с гантелями');

-- Гиперэкстензия: «повторы» → «вес и повторы». Триггер validate_row запрещает менять способ учёта
-- у использованного упражнения; здесь это безопасно (старые подходы — повторы без веса), поэтому
-- на время обновления триггер выключаем.
alter table public.exercises disable trigger validate_row;
update public.exercises set tracking = 'weight_reps' where user_id is null and name = 'Гиперэкстензия' and tracking = 'reps';
alter table public.exercises enable trigger validate_row;

-- ---------- Аналитика: тоннаж ×2 для веса на руку ----------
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
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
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
  join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
  join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
  join public.exercises e on e.id = we.exercise_id
  where s.user_id = (select auth.uid()) and we.exercise_id = p_exercise_id and w.status = 'completed'
    and (p_since is null or w.started_at >= p_since)
  group by w.id, w.started_at, w.title
  order by w.started_at;
$$;

-- Признаки нужны экранам для подписей «кг/рука» и «на каждую сторону»: меняется набор колонок,
-- поэтому функции пересоздаются (права выдаются заново).
drop function public.analytics_exercises();
create function public.analytics_exercises()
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
    and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id)
  group by e.id, e.name, e.kind, e.tracking, e.is_archived, e.load_per_hand, e.reps_per_side;
$$;

drop function public.personal_records();
create function public.personal_records()
returns table (
  exercise_id uuid, exercise_name text, tracking text, record text,
  value numeric, reps int, weight_kg numeric, duration_sec int, distance_m numeric,
  workout_id uuid, achieved_at timestamptz, load_per_hand boolean, reps_per_side boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select e.id as exercise_id, e.name as exercise_name, e.tracking::text as tracking,
           e.load_per_hand, e.reps_per_side,
           s.reps, s.weight_kg, s.duration_sec, s.distance_m, w.id as workout_id, w.started_at
    from public.workout_sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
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
  select distinct on (c.exercise_id, c.record)
    c.exercise_id, c.exercise_name, c.tracking, c.record,
    round(c.value, 2), c.reps, c.weight_kg, c.duration_sec, c.distance_m, c.workout_id, c.started_at,
    c.load_per_hand, c.reps_per_side
  from c
  order by c.exercise_id, c.record, c.value * c.dir desc,
           coalesce(c.weight_kg, 0) desc,
           c.started_at asc;
$$;

revoke all on function public.analytics_exercises() from public, anon;
revoke all on function public.personal_records() from public, anon;
grant execute on function public.analytics_exercises() to authenticated;
grant execute on function public.personal_records() to authenticated;
