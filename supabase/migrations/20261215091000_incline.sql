-- =====================================================================
-- Наклон для бега: workout_sets.incline_pct и признак exercises.supports_incline.
-- =====================================================================

-- ---------- Упражнения: есть ли наклон ----------
alter table public.exercises
  add column supports_incline boolean not null default false,
  add constraint exercises_incline_only_cardio check (not supports_incline or kind = 'cardio');
comment on column public.exercises.supports_incline is 'Показывать поле «Наклон, %» у подходов. Только для кардио.';

update public.exercises set supports_incline = true
where user_id is null and name in ('Бег', 'Беговая дорожка', 'Ходьба');

-- Менять можно только у своих упражнений: политика exercises_update_own системные не пропускает
grant update (supports_incline) on table public.exercises to authenticated;

-- ---------- Подходы: наклон в процентах ----------
alter table public.workout_sets
  add column incline_pct numeric(3,1) check (incline_pct between -10 and 40);
comment on column public.workout_sets.incline_pct is 'Наклон, % (необязательно, только у кардио-подходов).';
grant update (incline_pct) on table public.workout_sets to authenticated;

create function private.check_set_incline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.incline_pct is not null and not exists (
    select 1 from public.workout_exercises we
    join public.exercises e on e.id = we.exercise_id
    where we.id = new.workout_exercise_id and e.kind = 'cardio'
  ) then
    raise exception 'INCLINE_ONLY_CARDIO' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_set_incline() from public, anon, authenticated;

create trigger check_incline before insert or update of incline_pct, workout_exercise_id on public.workout_sets
  for each row execute function private.check_set_incline();

-- ---------- Функции: те же, плюс incline_pct (права сохраняются) ----------
-- p_exercises: [{exercise_id, note, sets: [{reps, weight_kg, duration_sec, distance_m, incline_pct, is_done}]}]
create or replace function public.save_workout_content(p_workout_id uuid, p_exercises jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ex jsonb;
  st jsonb;
  ex_pos integer := 0;
  set_pos integer;
  we_id uuid;
begin
  if jsonb_typeof(p_exercises) is distinct from 'array' or jsonb_array_length(p_exercises) > 100 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  perform 1 from public.workouts w where w.id = p_workout_id and w.user_id = (select auth.uid()) for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  delete from public.workout_exercises where workout_id = p_workout_id;

  for ex in select value from jsonb_array_elements(p_exercises) loop
    insert into public.workout_exercises (workout_id, exercise_id, position, note)
    values (p_workout_id, (ex->>'exercise_id')::uuid, ex_pos, nullif(btrim(ex->>'note'), ''))
    returning id into we_id;
    ex_pos := ex_pos + 1;
    set_pos := 0;
    if jsonb_typeof(ex->'sets') = 'array' then
      if jsonb_array_length(ex->'sets') > 100 then
        raise exception 'INVALID_PAYLOAD' using errcode = '22023';
      end if;
      for st in select value from jsonb_array_elements(ex->'sets') loop
        if num_nonnulls(st->>'reps', st->>'duration_sec', st->>'distance_m') > 0 then
          insert into public.workout_sets (workout_exercise_id, position, reps, weight_kg, duration_sec, distance_m, incline_pct, is_done)
          values (we_id, set_pos, (st->>'reps')::integer, (st->>'weight_kg')::numeric, (st->>'duration_sec')::integer,
                  (st->>'distance_m')::numeric, (st->>'incline_pct')::numeric, coalesce((st->>'is_done')::boolean, false));
          set_pos := set_pos + 1;
        end if;
      end loop;
    end if;
  end loop;
end;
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
              from public.workout_sets s where s.workout_exercise_id = we.id) as sets
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where we.exercise_id = e.id
      and we.user_id = (select auth.uid())
      and w.status = 'completed'
      and exists (select 1 from public.workout_sets s2 where s2.workout_exercise_id = we.id)
    order by w.started_at desc, we.position
    limit least(greatest(coalesce(p_limit, 1), 1), 50)
  ) h;
$$;

create or replace function public.exercise_sessions(p_exercise_id uuid, p_since timestamptz default null)
returns table (
  workout_id uuid,
  started_at timestamptz,
  title text,
  best_weight numeric,      -- самый тяжёлый подход (кг)
  best_e1rm numeric,        -- расчётный максимум на 1 раз (Эпли), подходы до 12 повторов
  tonnage numeric,          -- сумма вес × повторы
  max_reps int,             -- больше всего повторов за подход
  best_duration int,        -- самое долгое время подхода (сек)
  total_distance numeric,   -- сумма дистанции (м)
  paired_duration int,      -- сумма времени по подходам, где есть и время, и дистанция
  paired_distance numeric,  -- сумма дистанции по тем же подходам
  sets jsonb                -- подходы по порядку: reps, weight_kg, duration_sec, distance_m, incline_pct
)
language sql
stable
security invoker
set search_path = ''
as $$
  select w.id, w.started_at, w.title,
    max(s.weight_kg) filter (where s.reps >= 1),
    max(s.weight_kg * (1 + s.reps / 30.0)) filter (where s.reps between 1 and 12 and s.weight_kg > 0),
    coalesce(sum(s.weight_kg * s.reps), 0),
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
  where s.user_id = (select auth.uid()) and we.exercise_id = p_exercise_id and w.status = 'completed'
    and (p_since is null or w.started_at >= p_since)
  group by w.id, w.started_at, w.title
  order by w.started_at;
$$;
