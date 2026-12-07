-- =====================================================================
-- Ур. Бога — 5. Тренировки и упражнения
-- =====================================================================
-- Все таблицы с личными данными — по шаблону supabase/templates/personal_table.sql:
--   user_id default auth.uid() → auth.users on delete cascade, RLS «только владелец
--   и только активный пользователь», UPDATE только для колонок значений,
--   никаких политик для администратора.
-- В базе всегда килограммы, метры и секунды.
--
-- Целостность обеспечивает база, а не только интерфейс:
--   * дочерняя строка принадлежит тому же пользователю, что и родитель
--     (составные внешние ключи (родитель, user_id) → unique (id, user_id));
--   * ссылаться можно только на системное или своё упражнение (триггер),
--     на свой шаблон и свою тренировку (составные ключи);
--   * упражнение, которое уже встречается в тренировках или шаблонах,
--     удалить нельзя — только отправить в архив (внешний ключ NO ACTION).

-- ---------------------------------------------------------------------
-- Упражнения: системные (user_id is null) и свои
-- ---------------------------------------------------------------------
create table public.exercises (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  kind          text not null check (kind in ('strength', 'cardio')),
  tracking      text not null check (tracking in ('weight_reps', 'reps', 'duration', 'cardio')),
  muscle_group  text check (muscle_group in ('chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'full_body')),
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint exercises_kind_tracking check (
    (kind = 'strength' and tracking in ('weight_reps', 'reps', 'duration') and muscle_group is not null)
    or (kind = 'cardio' and tracking in ('cardio', 'duration') and muscle_group is null)
  )
);
comment on table public.exercises is
  'Упражнения. user_id is null — системное (видно всем активным, менять нельзя). tracking: weight_reps — вес×повторы, reps — повторы, duration — время, cardio — время и дистанция.';

-- Имя уникально у пользователя без учёта регистра; системные — уникальны между собой
create unique index exercises_user_name_uq on public.exercises (user_id, lower(name)) where user_id is not null;
create unique index exercises_system_name_uq on public.exercises (lower(name)) where user_id is null;

create or replace function private.validate_exercise_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  -- Тип и способ учёта нельзя менять, если упражнение уже где-то записано:
  -- иначе старые подходы потеряют смысл
  if tg_op = 'UPDATE' and (new.kind is distinct from old.kind or new.tracking is distinct from old.tracking) then
    if exists (select 1 from public.workout_exercises we where we.exercise_id = old.id)
       or exists (select 1 from public.template_exercises te where te.exercise_id = old.id) then
      raise exception 'EXERCISE_TRACKING_LOCKED' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_exercise_row() from public, anon, authenticated;

create trigger set_updated_at before update on public.exercises
  for each row execute function private.set_updated_at();
create trigger validate_row before insert or update on public.exercises
  for each row execute function private.validate_exercise_row();

alter table public.exercises enable row level security;
revoke all on table public.exercises from anon, authenticated;
grant select, insert, delete on table public.exercises to authenticated;
grant update (name, kind, tracking, muscle_group, is_archived) on table public.exercises to authenticated;

-- Читать: системные и свои. Менять и удалять: только свои (системные — никто из клиентов)
create policy exercises_select_own_or_system on public.exercises
  for select to authenticated
  using ((user_id is null or user_id = (select auth.uid())) and (select private.is_active_user()));

create policy exercises_insert_own on public.exercises
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));

create policy exercises_update_own on public.exercises
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));

create policy exercises_delete_own on public.exercises
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Шаблоны тренировок
-- ---------------------------------------------------------------------
create table public.workout_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  note        text check (note is null or char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint workout_templates_id_user_uq unique (id, user_id)
);
comment on table public.workout_templates is 'Шаблоны тренировок пользователя.';

create index workout_templates_user_idx on public.workout_templates (user_id, name);

create or replace function private.trim_name_note()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.note := nullif(btrim(new.note), '');
  return new;
end;
$$;
revoke all on function private.trim_name_note() from public, anon, authenticated;

create trigger set_updated_at before update on public.workout_templates
  for each row execute function private.set_updated_at();
create trigger trim_text before insert or update on public.workout_templates
  for each row execute function private.trim_name_note();

alter table public.workout_templates enable row level security;
revoke all on table public.workout_templates from anon, authenticated;
grant select, insert, delete on table public.workout_templates to authenticated;
grant update (name, note) on table public.workout_templates to authenticated;

create policy workout_templates_select_own on public.workout_templates
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_templates_insert_own on public.workout_templates
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_templates_update_own on public.workout_templates
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy workout_templates_delete_own on public.workout_templates
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Тренировки: запланированная → идёт → завершена
-- ---------------------------------------------------------------------
create table public.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status        text not null check (status in ('planned', 'in_progress', 'completed')),
  title         text check (title is null or char_length(title) <= 80),
  template_id   uuid,
  planned_date  date check (planned_date is null or planned_date between date '2000-01-01' and date '2100-12-31'),
  started_at    timestamptz,
  finished_at   timestamptz,
  duration_min  integer check (duration_min is null or duration_min between 1 and 600),
  note          text check (note is null or char_length(note) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint workouts_id_user_uq unique (id, user_id),
  -- Шаблон — только свой; при удалении шаблона ссылка обнуляется
  constraint workouts_template_fk foreign key (template_id, user_id)
    references public.workout_templates (id, user_id) on delete set null (template_id),
  constraint workouts_planned_needs_date check (status <> 'planned' or planned_date is not null),
  constraint workouts_in_progress_needs_start check (status <> 'in_progress' or started_at is not null),
  constraint workouts_completed_needs_start_duration check (status <> 'completed' or (started_at is not null and duration_min is not null)),
  constraint workouts_finish_after_start check (finished_at is null or started_at is null or finished_at >= started_at)
);
comment on table public.workouts is 'Тренировки. status: planned (нужна planned_date), in_progress (нужен started_at), completed (started_at и duration_min).';

-- Не больше одной идущей тренировки на пользователя
create unique index workouts_one_in_progress_uq on public.workouts (user_id) where status = 'in_progress';
create index workouts_user_started_idx on public.workouts (user_id, started_at desc);
create index workouts_user_planned_idx on public.workouts (user_id, planned_date) where status = 'planned';
create index workouts_template_idx on public.workouts (template_id);

create or replace function private.validate_workout_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.title := nullif(btrim(new.title), '');
  new.note := nullif(btrim(new.note), '');
  if new.started_at is not null then
    if new.started_at > now() + interval '1 hour' then
      raise exception 'STARTED_AT_IN_FUTURE' using errcode = '22023';
    end if;
    if new.started_at < timestamptz '1900-01-01 00:00:00+00' then
      raise exception 'STARTED_AT_TOO_OLD' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_workout_row() from public, anon, authenticated;

create trigger set_updated_at before update on public.workouts
  for each row execute function private.set_updated_at();
create trigger validate_row before insert or update on public.workouts
  for each row execute function private.validate_workout_row();

alter table public.workouts enable row level security;
revoke all on table public.workouts from anon, authenticated;
grant select, insert, delete on table public.workouts to authenticated;
grant update (status, title, template_id, planned_date, started_at, finished_at, duration_min, note)
  on table public.workouts to authenticated;

create policy workouts_select_own on public.workouts
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workouts_insert_own on public.workouts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workouts_update_own on public.workouts
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy workouts_delete_own on public.workouts
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Проверка: упражнение системное или принадлежит владельцу строки
-- ---------------------------------------------------------------------
create or replace function private.check_exercise_available()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.exercises e
    where e.id = new.exercise_id and (e.user_id is null or e.user_id = new.user_id)
  ) then
    raise exception 'EXERCISE_NOT_AVAILABLE' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function private.check_exercise_available() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Упражнения внутри тренировки
-- ---------------------------------------------------------------------
create table public.workout_exercises (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id   uuid not null,
  -- NO ACTION: удалить упражнение, которое есть в тренировках, нельзя (ошибка 23503)
  exercise_id  uuid not null references public.exercises (id),
  position     integer not null default 0 check (position between 0 and 999),
  note         text check (note is null or char_length(note) <= 200),
  created_at   timestamptz not null default now(),
  constraint workout_exercises_id_user_uq unique (id, user_id),
  constraint workout_exercises_workout_fk foreign key (workout_id, user_id)
    references public.workouts (id, user_id) on delete cascade
);
create index workout_exercises_workout_idx on public.workout_exercises (workout_id, user_id, position);
create index workout_exercises_exercise_idx on public.workout_exercises (exercise_id);

create trigger check_exercise before insert or update of exercise_id, user_id on public.workout_exercises
  for each row execute function private.check_exercise_available();

alter table public.workout_exercises enable row level security;
revoke all on table public.workout_exercises from anon, authenticated;
grant select, insert, delete on table public.workout_exercises to authenticated;
grant update (position, note) on table public.workout_exercises to authenticated;

create policy workout_exercises_select_own on public.workout_exercises
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_exercises_insert_own on public.workout_exercises
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_exercises_update_own on public.workout_exercises
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy workout_exercises_delete_own on public.workout_exercises
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Подходы
-- ---------------------------------------------------------------------
create table public.workout_sets (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_exercise_id  uuid not null,
  position             integer not null default 0 check (position between 0 and 999),
  reps                 integer check (reps between 1 and 1000),
  weight_kg            numeric(6,2) check (weight_kg between 0 and 1000),
  duration_sec         integer check (duration_sec between 1 and 86400),
  distance_m           numeric(9,1) check (distance_m between 0 and 1000000),
  is_done              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint workout_sets_exercise_fk foreign key (workout_exercise_id, user_id)
    references public.workout_exercises (id, user_id) on delete cascade,
  constraint workout_sets_not_empty check (num_nonnulls(reps, duration_sec, distance_m) >= 1)
);
create index workout_sets_exercise_idx on public.workout_sets (workout_exercise_id, user_id, position);

create trigger set_updated_at before update on public.workout_sets
  for each row execute function private.set_updated_at();

alter table public.workout_sets enable row level security;
revoke all on table public.workout_sets from anon, authenticated;
grant select, insert, delete on table public.workout_sets to authenticated;
grant update (position, reps, weight_kg, duration_sec, distance_m, is_done) on table public.workout_sets to authenticated;

create policy workout_sets_select_own on public.workout_sets
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_sets_insert_own on public.workout_sets
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy workout_sets_update_own on public.workout_sets
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy workout_sets_delete_own on public.workout_sets
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Упражнения внутри шаблона
-- ---------------------------------------------------------------------
create table public.template_exercises (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_id          uuid not null,
  exercise_id          uuid not null references public.exercises (id),
  position             integer not null default 0 check (position between 0 and 999),
  target_sets          integer not null default 3 check (target_sets between 1 and 20),
  target_reps          integer check (target_reps between 1 and 1000),
  target_weight_kg     numeric(6,2) check (target_weight_kg between 0 and 1000),
  target_duration_sec  integer check (target_duration_sec between 1 and 86400),
  target_distance_m    numeric(9,1) check (target_distance_m between 0 and 1000000),
  created_at           timestamptz not null default now(),
  constraint template_exercises_template_fk foreign key (template_id, user_id)
    references public.workout_templates (id, user_id) on delete cascade
);
create index template_exercises_template_idx on public.template_exercises (template_id, user_id, position);
create index template_exercises_exercise_idx on public.template_exercises (exercise_id);

create trigger check_exercise before insert or update of exercise_id, user_id on public.template_exercises
  for each row execute function private.check_exercise_available();

alter table public.template_exercises enable row level security;
revoke all on table public.template_exercises from anon, authenticated;
grant select, insert, delete on table public.template_exercises to authenticated;
grant update (position, target_sets, target_reps, target_weight_kg, target_duration_sec, target_distance_m)
  on table public.template_exercises to authenticated;

create policy template_exercises_select_own on public.template_exercises
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy template_exercises_insert_own on public.template_exercises
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_active_user()));
create policy template_exercises_update_own on public.template_exercises
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy template_exercises_delete_own on public.template_exercises
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));

-- ---------------------------------------------------------------------
-- Функции для приложения (SECURITY INVOKER: работают с правами и RLS вызывающего)
-- ---------------------------------------------------------------------

-- Полная замена содержимого тренировки одним действием (автосохранение, завершение, правка).
-- Пустые подходы (без повторов, времени и дистанции) не сохраняются.
-- p_exercises: [{exercise_id, note, sets: [{reps, weight_kg, duration_sec, distance_m, is_done}]}]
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
          insert into public.workout_sets (workout_exercise_id, position, reps, weight_kg, duration_sec, distance_m, is_done)
          values (we_id, set_pos, (st->>'reps')::integer, (st->>'weight_kg')::numeric, (st->>'duration_sec')::integer,
                  (st->>'distance_m')::numeric, coalesce((st->>'is_done')::boolean, false));
          set_pos := set_pos + 1;
        end if;
      end loop;
    end if;
  end loop;
end;
$$;
revoke all on function public.save_workout_content(uuid, jsonb) from public, anon;
grant execute on function public.save_workout_content(uuid, jsonb) to authenticated;

-- Полная замена упражнений шаблона.
-- p_exercises: [{exercise_id, target_sets, target_reps, target_weight_kg, target_duration_sec, target_distance_m}]
create or replace function public.save_template_content(p_template_id uuid, p_exercises jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ex jsonb;
  ex_pos integer := 0;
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
    insert into public.template_exercises (template_id, exercise_id, position, target_sets, target_reps,
                                           target_weight_kg, target_duration_sec, target_distance_m)
    values (p_template_id, (ex->>'exercise_id')::uuid, ex_pos, coalesce((ex->>'target_sets')::integer, 3),
            (ex->>'target_reps')::integer, (ex->>'target_weight_kg')::numeric,
            (ex->>'target_duration_sec')::integer, (ex->>'target_distance_m')::numeric);
    ex_pos := ex_pos + 1;
  end loop;
end;
$$;
revoke all on function public.save_template_content(uuid, jsonb) from public, anon;
grant execute on function public.save_template_content(uuid, jsonb) to authenticated;

-- Последние выполнения упражнений (из завершённых тренировок), до p_limit на упражнение.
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
                     'duration_sec', s.duration_sec, 'distance_m', s.distance_m) order by s.position), '[]'::jsonb)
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
revoke all on function public.exercise_history(uuid[], integer) from public, anon;
grant execute on function public.exercise_history(uuid[], integer) to authenticated;

-- ---------------------------------------------------------------------
-- Системные упражнения
-- ---------------------------------------------------------------------
insert into public.exercises (user_id, name, kind, tracking, muscle_group) values
  -- Грудь
  (null, 'Жим штанги лёжа',                  'strength', 'weight_reps', 'chest'),
  (null, 'Жим гантелей лёжа',                'strength', 'weight_reps', 'chest'),
  (null, 'Жим штанги на наклонной скамье',   'strength', 'weight_reps', 'chest'),
  (null, 'Жим гантелей на наклонной скамье', 'strength', 'weight_reps', 'chest'),
  (null, 'Разводка гантелей лёжа',           'strength', 'weight_reps', 'chest'),
  (null, 'Сведение рук в кроссовере',        'strength', 'weight_reps', 'chest'),
  (null, 'Жим в тренажёре от груди',         'strength', 'weight_reps', 'chest'),
  (null, 'Отжимания',                        'strength', 'reps',        'chest'),
  (null, 'Отжимания на брусьях',             'strength', 'reps',        'chest'),
  -- Спина
  (null, 'Подтягивания',                     'strength', 'reps',        'back'),
  (null, 'Тяга верхнего блока',              'strength', 'weight_reps', 'back'),
  (null, 'Тяга штанги в наклоне',            'strength', 'weight_reps', 'back'),
  (null, 'Тяга гантели в наклоне',           'strength', 'weight_reps', 'back'),
  (null, 'Тяга горизонтального блока',       'strength', 'weight_reps', 'back'),
  (null, 'Становая тяга',                    'strength', 'weight_reps', 'back'),
  (null, 'Гиперэкстензия',                   'strength', 'reps',        'back'),
  (null, 'Шраги со штангой',                 'strength', 'weight_reps', 'back'),
  -- Ноги
  (null, 'Приседания со штангой',            'strength', 'weight_reps', 'legs'),
  (null, 'Приседания',                       'strength', 'reps',        'legs'),
  (null, 'Жим ногами',                       'strength', 'weight_reps', 'legs'),
  (null, 'Выпады с гантелями',               'strength', 'weight_reps', 'legs'),
  (null, 'Болгарские выпады',                'strength', 'weight_reps', 'legs'),
  (null, 'Румынская тяга',                   'strength', 'weight_reps', 'legs'),
  (null, 'Сгибание ног в тренажёре',         'strength', 'weight_reps', 'legs'),
  (null, 'Разгибание ног в тренажёре',       'strength', 'weight_reps', 'legs'),
  (null, 'Ягодичный мост со штангой',        'strength', 'weight_reps', 'legs'),
  (null, 'Подъём на носки',                  'strength', 'weight_reps', 'legs'),
  -- Плечи
  (null, 'Жим штанги стоя',                  'strength', 'weight_reps', 'shoulders'),
  (null, 'Жим гантелей сидя',                'strength', 'weight_reps', 'shoulders'),
  (null, 'Махи гантелями в стороны',         'strength', 'weight_reps', 'shoulders'),
  (null, 'Махи гантелями в наклоне',         'strength', 'weight_reps', 'shoulders'),
  (null, 'Тяга штанги к подбородку',         'strength', 'weight_reps', 'shoulders'),
  -- Руки
  (null, 'Подъём штанги на бицепс',          'strength', 'weight_reps', 'arms'),
  (null, 'Подъём гантелей на бицепс',        'strength', 'weight_reps', 'arms'),
  (null, 'Молотки с гантелями',              'strength', 'weight_reps', 'arms'),
  (null, 'Французский жим',                  'strength', 'weight_reps', 'arms'),
  (null, 'Разгибание рук на блоке',          'strength', 'weight_reps', 'arms'),
  (null, 'Жим лёжа узким хватом',            'strength', 'weight_reps', 'arms'),
  -- Пресс
  (null, 'Планка',                           'strength', 'duration',    'core'),
  (null, 'Боковая планка',                   'strength', 'duration',    'core'),
  (null, 'Скручивания',                      'strength', 'reps',        'core'),
  (null, 'Подъём ног в висе',                'strength', 'reps',        'core'),
  (null, 'Русские скручивания',              'strength', 'reps',        'core'),
  (null, 'Ролик для пресса',                 'strength', 'reps',        'core'),
  -- Всё тело
  (null, 'Берпи',                            'strength', 'reps',        'full_body'),
  (null, 'Махи гирей',                       'strength', 'weight_reps', 'full_body'),
  (null, 'Трастеры',                         'strength', 'weight_reps', 'full_body'),
  (null, 'Взятие штанги на грудь',           'strength', 'weight_reps', 'full_body'),
  -- Кардио
  (null, 'Бег',                              'cardio',   'cardio',      null),
  (null, 'Беговая дорожка',                  'cardio',   'cardio',      null),
  (null, 'Велосипед',                        'cardio',   'cardio',      null),
  (null, 'Велотренажёр',                     'cardio',   'cardio',      null),
  (null, 'Эллипс',                           'cardio',   'cardio',      null),
  (null, 'Гребной тренажёр',                 'cardio',   'cardio',      null),
  (null, 'Ходьба',                           'cardio',   'cardio',      null),
  (null, 'Плавание',                         'cardio',   'cardio',      null),
  (null, 'Скакалка',                         'cardio',   'duration',    null);
