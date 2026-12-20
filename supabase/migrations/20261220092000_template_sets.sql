-- =====================================================================
-- Подходы шаблона по отдельности: таблица template_sets.
-- Раньше у упражнения шаблона была одна цель (target_sets × target_reps × target_weight_kg);
-- теперь каждый подход хранится строкой. Старые цели переносятся как target_sets одинаковых
-- подходов. Колонки target_* удаляются отдельной миграцией после проверки.
--
-- Шаблон обновляется по завершённой тренировке функцией update_template_from_workout
-- (одна функция = одна транзакция, шаблон не останется наполовину обновлённым).
-- =====================================================================

-- Составной ключ: подход шаблона принадлежит тому же пользователю, что и упражнение шаблона
alter table public.template_exercises
  add constraint template_exercises_id_user_uq unique (id, user_id);

create table public.template_sets (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_exercise_id  uuid not null,
  position              integer not null default 0 check (position between 0 and 999),
  reps                  integer check (reps between 1 and 1000),
  weight_kg             numeric(6,2) check (weight_kg between 0 and 1000),
  duration_sec          integer check (duration_sec between 1 and 86400),
  distance_m            numeric(9,1) check (distance_m between 0 and 1000000),
  incline_pct           numeric(3,1) check (incline_pct between -10 and 40),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint template_sets_exercise_fk foreign key (template_exercise_id, user_id)
    references public.template_exercises (id, user_id) on delete cascade
);
comment on table public.template_sets is
  'Подходы упражнения в шаблоне (кг, метры, секунды, наклон в %). Пустой подход допустим — это «запланированный подход без значений».';

create index template_sets_exercise_idx on public.template_sets (template_exercise_id, user_id, position);

create trigger set_updated_at before update on public.template_sets
  for each row execute function private.set_updated_at();

-- Наклон — только у кардио (как у подходов тренировки)
create function private.check_template_set_incline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.incline_pct is not null and not exists (
    select 1 from public.template_exercises te
    join public.exercises e on e.id = te.exercise_id
    where te.id = new.template_exercise_id and e.kind = 'cardio'
  ) then
    raise exception 'INCLINE_ONLY_CARDIO' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_template_set_incline() from public, anon, authenticated;

create trigger check_incline before insert or update of incline_pct, template_exercise_id on public.template_sets
  for each row execute function private.check_template_set_incline();

alter table public.template_sets enable row level security;
revoke all on table public.template_sets from anon, authenticated;
grant select, insert, delete on table public.template_sets to authenticated;
grant update (position, reps, weight_kg, duration_sec, distance_m, incline_pct) on table public.template_sets to authenticated;

create policy template_sets_select_own on public.template_sets
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy template_sets_insert_own on public.template_sets
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy template_sets_update_own on public.template_sets
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy template_sets_delete_own on public.template_sets
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
-- Никаких политик для админа: шаблоны — спортивные данные пользователя.

-- ---------- Перенос старых целей: target_sets одинаковых подходов ----------
insert into public.template_sets (user_id, template_exercise_id, position, reps, weight_kg, duration_sec, distance_m)
select te.user_id, te.id, g.n - 1, te.target_reps, te.target_weight_kg, te.target_duration_sec, te.target_distance_m
from public.template_exercises te
cross join lateral generate_series(1, te.target_sets) as g(n);

-- ---------- Сохранение шаблона: упражнения и их подходы одним вызовом ----------
-- p_exercises: [{exercise_id, sets: [{reps, weight_kg, duration_sec, distance_m, incline_pct}]}]
create or replace function public.save_template_content(p_template_id uuid, p_exercises jsonb)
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
  te_id uuid;
begin
  if jsonb_typeof(p_exercises) is distinct from 'array' or jsonb_array_length(p_exercises) > 100 then
    raise exception 'INVALID_PAYLOAD' using errcode = '22023';
  end if;
  perform 1 from public.workout_templates t where t.id = p_template_id and t.user_id = (select auth.uid()) for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  delete from public.template_exercises where template_id = p_template_id;

  for ex in select value from jsonb_array_elements(p_exercises) loop
    insert into public.template_exercises (template_id, exercise_id, position)
    values (p_template_id, (ex->>'exercise_id')::uuid, ex_pos)
    returning id into te_id;
    ex_pos := ex_pos + 1;
    set_pos := 0;
    if jsonb_typeof(ex->'sets') = 'array' then
      if jsonb_array_length(ex->'sets') > 100 then
        raise exception 'INVALID_PAYLOAD' using errcode = '22023';
      end if;
      for st in select value from jsonb_array_elements(ex->'sets') loop
        insert into public.template_sets (template_exercise_id, position, reps, weight_kg, duration_sec, distance_m, incline_pct)
        values (te_id, set_pos, (st->>'reps')::integer, (st->>'weight_kg')::numeric, (st->>'duration_sec')::integer,
                (st->>'distance_m')::numeric, (st->>'incline_pct')::numeric);
        set_pos := set_pos + 1;
      end loop;
    end if;
  end loop;
end;
$$;

-- ---------- Шаблон запоминает последнюю завершённую тренировку ----------
-- Для упражнений шаблона, у которых в тренировке есть подходы с «сделано», подходы шаблона
-- заменяются этими подходами (в том же порядке). Остальные упражнения шаблона не меняются,
-- порядок упражнений тоже. p_add_new = true — упражнения тренировки, которых нет в шаблоне
-- (и у которых есть сделанные подходы), добавляются в конец шаблона.
-- Одно и то же упражнение, встречающееся несколько раз, сопоставляется по порядку.
create function public.update_template_from_workout(p_workout_id uuid, p_add_new boolean default false)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_template uuid;
  v_pos integer;
  v_te uuid;
  r record;
begin
  select w.template_id into v_template
  from public.workouts w
  where w.id = p_workout_id and w.user_id = uid and w.status = 'completed';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_template is null then
    return;
  end if;
  -- Шаблон могли удалить — тогда обновлять нечего
  perform 1 from public.workout_templates t where t.id = v_template and t.user_id = uid for update;
  if not found then
    return;
  end if;

  for r in
    with te as (
      select te.id, te.exercise_id, row_number() over (partition by te.exercise_id order by te.position, te.id) as k
      from public.template_exercises te
      where te.template_id = v_template and te.user_id = uid
    ), we as (
      select we.id, we.exercise_id, row_number() over (partition by we.exercise_id order by we.position, we.id) as k
      from public.workout_exercises we
      where we.workout_id = p_workout_id and we.user_id = uid
        and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done)
    )
    select te.id as te_id, we.id as we_id
    from te join we on we.exercise_id = te.exercise_id and we.k = te.k
  loop
    delete from public.template_sets where template_exercise_id = r.te_id;
    insert into public.template_sets (template_exercise_id, position, reps, weight_kg, duration_sec, distance_m, incline_pct)
    select r.te_id, (row_number() over (order by s.position, s.id) - 1)::int,
           s.reps, s.weight_kg, s.duration_sec, s.distance_m, s.incline_pct
    from public.workout_sets s
    where s.workout_exercise_id = r.we_id and s.is_done;
  end loop;

  if p_add_new then
    select coalesce(max(te.position), -1) + 1 into v_pos from public.template_exercises te where te.template_id = v_template;
    for r in
      select we.id as we_id, we.exercise_id
      from public.workout_exercises we
      where we.workout_id = p_workout_id and we.user_id = uid
        and exists (select 1 from public.workout_sets s where s.workout_exercise_id = we.id and s.is_done)
      order by we.position, we.id
    loop
      -- Упражнение уже есть в шаблоне (в том числе только что добавленное) — пропускаем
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
    end loop;
  end if;
end;
$$;
revoke all on function public.update_template_from_workout(uuid, boolean) from public, anon;
grant execute on function public.update_template_from_workout(uuid, boolean) to authenticated;
