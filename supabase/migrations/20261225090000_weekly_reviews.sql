-- =====================================================================
-- Еженедельный ИИ-разбор тренировок
--  * user_settings.ai_review_enabled — переключатель (по умолчанию выключен);
--  * weekly_reviews — разборы: пользователь только читает свои строки,
--    пишет только серверная функция weekly-review (роль service_role);
--  * weekly_review_stats — все цифры недели считает база, модель их только толкует;
--  * pg_cron раз в час вызывает weekly-review через pg_net со своим секретом из Vault.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ---------- Настройка ----------
alter table public.user_settings
  add column ai_review_enabled boolean not null default false;
comment on column public.user_settings.ai_review_enabled is 'Еженедельный ИИ-разбор включён (данные уходят в Anthropic).';
grant update (ai_review_enabled) on table public.user_settings to authenticated;

-- ---------- Таблица разборов ----------
create table public.weekly_reviews (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  week_start    date not null,
  status        text not null default 'pending' check (status in ('pending', 'ok', 'error', 'empty')),
  stats         jsonb,
  content       jsonb,
  model         text check (char_length(model) <= 100),
  input_tokens  integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  error_text    text check (char_length(error_text) <= 500),
  attempts      smallint not null default 0 check (attempts between 0 and 10),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, week_start)
);
comment on table public.weekly_reviews is 'ИИ-разбор недели. pending — готовится, ok — готов, error — ошибка (до 3 попыток), empty — записей за неделю не было.';

create index weekly_reviews_user_week_idx on public.weekly_reviews (user_id, week_start desc);

create trigger set_updated_at before update on public.weekly_reviews
  for each row execute function private.set_updated_at();

alter table public.weekly_reviews enable row level security;
revoke all on table public.weekly_reviews from anon, authenticated;
-- Клиент только читает. Вставка и изменение — только service_role (функция weekly-review).
grant select on table public.weekly_reviews to authenticated;

create policy weekly_reviews_select_own on public.weekly_reviews
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active_user()));
-- Никаких политик на запись и никаких политик для админа.

-- ---------- Секрет для крона ----------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'weekly_review_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'weekly_review_cron_secret',
      'Секрет, с которым pg_cron вызывает функцию weekly-review');
  end if;
end $$;

-- Проверка секрета: вызывает только функция weekly-review (service_role).
create or replace function public.weekly_review_check_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_secret, '') <> '' and exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'weekly_review_cron_secret' and s.decrypted_secret = p_secret);
$$;
revoke all on function public.weekly_review_check_secret(text) from public, anon, authenticated;
grant execute on function public.weekly_review_check_secret(text) to service_role;

-- ---------- Какая неделя разбирается ----------
-- Последняя законченная неделя пользователя (начало недели — из настроек) и наступило ли
-- уже 06:00 первого дня новой недели по часовому поясу профиля.
create or replace function private.weekly_review_week(p_user_id uuid, p_now timestamptz default now())
returns table (week_start date, due boolean)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz text;
  v_wso smallint;
  v_local timestamp;
  v_cur date;
begin
  select coalesce(p.timezone, 'UTC'), coalesce(s.week_starts_on, 1) into v_tz, v_wso
  from public.user_settings s left join public.profiles p on p.id = s.user_id
  where s.user_id = p_user_id;
  if v_tz is null then
    return;
  end if;
  begin
    v_local := p_now at time zone v_tz;
  exception when others then
    v_local := p_now at time zone 'UTC';
  end;
  v_cur := case when v_wso = 1
                then v_local::date - (extract(isodow from v_local)::int - 1)
                else v_local::date - extract(dow from v_local)::int end;
  week_start := v_cur - 7;
  due := v_local >= v_cur + interval '6 hours';
  return next;
end;
$$;
revoke all on function private.weekly_review_week(uuid, timestamptz) from public;

create or replace function public.weekly_review_week(p_user_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select w.week_start from private.weekly_review_week(p_user_id) w;
$$;
revoke all on function public.weekly_review_week(uuid) from public, anon, authenticated;
grant execute on function public.weekly_review_week(uuid) to service_role;

-- ---------- Захват разбора (защита от двойного запуска, не больше 3 попыток) ----------
-- Возвращает 'claimed', если можно делать разбор, иначе текущий статус строки.
create or replace function public.weekly_review_claim(p_user_id uuid, p_week_start date)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v text;
begin
  -- Зависшая попытка (функция упала, не записав результат) считается ошибкой.
  update public.weekly_reviews set status = 'error', error_text = 'Разбор прервался. Попробуем ещё раз.'
  where user_id = p_user_id and week_start = p_week_start
    and status = 'pending' and updated_at < now() - interval '15 minutes';

  insert into public.weekly_reviews as r (user_id, week_start, status, attempts)
  values (p_user_id, p_week_start, 'pending', 1)
  on conflict (user_id, week_start) do update
    set status = 'pending', attempts = r.attempts + 1, error_text = null
    where r.status = 'error' and r.attempts < 3
  returning 'claimed' into v;

  if v is null then
    select r.status into v from public.weekly_reviews r where r.user_id = p_user_id and r.week_start = p_week_start;
  end if;
  return v;
end;
$$;
revoke all on function public.weekly_review_claim(uuid, date) from public, anon, authenticated;
grant execute on function public.weekly_review_claim(uuid, date) to service_role;

-- ---------- Вспомогательное ----------
create or replace function private.wr_pct(p_cur numeric, p_prev numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_cur is null or p_prev is null or p_prev = 0 then null
              else round((p_cur - p_prev) / p_prev * 100) end;
$$;

-- Значение цели на момент p_at (только завершённые тренировки, данные владельца).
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
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
    join public.workouts w on w.id = we.workout_id and w.user_id = we.user_id
    where s.user_id = p_user_id and we.exercise_id = p_goal.exercise_id
      and w.status = 'completed' and w.started_at < p_at;
  end if;
  return v;
end;
$$;

-- ---------- Цифры для разбора ----------
-- Всё в метрике (кг, м, сек, см). Неделя 0 — разбираемая, 1 — позапрошлая и т. д.
-- Вызывает только функция weekly-review (service_role) с id пользователя.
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
  join public.workout_sets s on s.workout_exercise_id = we.id and s.user_id = p_user_id;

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
-- service_role (функция weekly-review) вызывает вспомогательные функции из private.
grant usage on schema private to service_role;
revoke all on function public.weekly_review_stats(uuid, date) from public, anon, authenticated;
grant execute on function public.weekly_review_stats(uuid, date) to service_role;
revoke all on function private.wr_pct(numeric, numeric) from public;
revoke all on function private.wr_goal_value(uuid, public.goals, timestamptz) from public;
grant execute on function private.wr_pct(numeric, numeric) to service_role;
grant execute on function private.wr_goal_value(uuid, public.goals, timestamptz) to service_role;
grant execute on function private.weekly_review_week(uuid, timestamptz) to service_role;

-- ---------- Расписание ----------
-- Раз в час: кому пора (06:00 первого дня недели или позже по поясу профиля, разбор включён,
-- аккаунт не заблокирован, за прошлую неделю разбора нет или ошибка и попыток < 3) —
-- по одному вызову weekly-review на пользователя.
create or replace function private.weekly_review_dispatch()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_secret text;
  v_n integer := 0;
  r record;
begin
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'weekly_review_cron_secret';
  if v_secret is null then
    raise warning 'weekly_review_cron_secret не найден';
    return 0;
  end if;

  for r in
    select st.user_id, w.week_start
    from public.user_settings st
    join public.user_roles ur on ur.user_id = st.user_id and not ur.is_blocked
    cross join lateral private.weekly_review_week(st.user_id) w
    where st.ai_review_enabled and w.due
      and not exists (
        select 1 from public.weekly_reviews wr
        where wr.user_id = st.user_id and wr.week_start = w.week_start
          and (wr.status in ('ok', 'empty') or wr.attempts >= 3
               or (wr.status = 'pending' and wr.updated_at > now() - interval '15 minutes')))
    limit 50
  loop
    perform net.http_post(
      url := 'https://zcnlpmklrtpubqfqhgwz.supabase.co/functions/v1/weekly-review',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
      body := jsonb_build_object('user_id', r.user_id, 'week_start', r.week_start),
      timeout_milliseconds := 150000);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function private.weekly_review_dispatch() from public;

select cron.schedule('weekly-review', '7 * * * *', 'select private.weekly_review_dispatch()');
