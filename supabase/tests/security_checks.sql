-- =====================================================================
-- Проверка безопасности (RLS, роли, приглашения, изоляция данных)
-- Запуск: Supabase → SQL Editor → вставить файл целиком → Run.
-- Создаёт временных пользователей *@test.local и удаляет их в конце.
-- В результате должна быть таблица, где во всех строках ok = true.
-- =====================================================================
create temp table t_results (n serial, check_name text, ok boolean, detail text);

do $$
declare
  tok_a text := encode(extensions.gen_random_bytes(24),'hex');
  tok_b text := encode(extensions.gen_random_bytes(24),'hex');
  tok_c text := encode(extensions.gen_random_bytes(24),'hex');
  tok_d text := encode(extensions.gen_random_bytes(24),'hex');
  ua uuid := gen_random_uuid();
  ub uuid := gen_random_uuid();
  n int; m int; j jsonb; t text; ok boolean;
  total_users int;
  wa uuid; wb uuid; ma uuid; mb uuid;
  ex_sys uuid; ex_a uuid; ex_b uuid; tp_a uuid; tp_b uuid; tp_x uuid; te_a uuid;
  wk_a uuid; wk_b uuid; wk_x uuid; we_a uuid; st_a uuid;
  ts_a uuid; ts_b uuid; wk_t uuid; ex_db uuid; ex_hyp uuid; ex_own uuid;
  gl_a uuid; gl_b uuid; ex_g uuid; ex_reps uuid;
  ex_run uuid; we_i uuid; st_i uuid; wk_i uuid;
  rv_a uuid; rv_b uuid;
  tp_a2 uuid; te_a2 uuid; tp_b2 uuid; wk_old uuid; wk_run uuid; ex_tm uuid; names text[]; wa_n int; j_t text; j_g text;
  r text[] := '{}';
begin
  insert into public.invitations(token_hash, role, note) values (private.hash_token(tok_a),'admin','test');
  insert into public.invitations(token_hash, role, note) values (private.hash_token(tok_b),'user','test');
  insert into public.invitations(token_hash, role, note, revoked_at) values (private.hash_token(tok_c),'user','test', now());
  insert into public.invitations(token_hash, role, note, email) values (private.hash_token(tok_d),'user','test', 'bound@test.local');

  -- Регистрация без приглашения / с отозванным / на чужую почту
  begin
    insert into auth.users(id, aud, role, email, raw_user_meta_data)
    values (gen_random_uuid(),'authenticated','authenticated','noinvite@test.local','{}');
    r := r || 'FAIL|signup without invite is blocked|user was created'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INVITE_REQUIRED' then 'OK' else 'FAIL' end || '|signup without invite is blocked|' || sqlerrm);
  end;
  begin
    insert into auth.users(id, aud, role, email, raw_user_meta_data)
    values (gen_random_uuid(),'authenticated','authenticated','revoked@test.local', jsonb_build_object('invite_token', tok_c));
    r := r || 'FAIL|revoked invite is rejected|user was created'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INVITE_INVALID' then 'OK' else 'FAIL' end || '|revoked invite is rejected|' || sqlerrm);
  end;
  begin
    insert into auth.users(id, aud, role, email, raw_user_meta_data)
    values (gen_random_uuid(),'authenticated','authenticated','other@test.local', jsonb_build_object('invite_token', tok_d));
    r := r || 'FAIL|email-bound invite rejects other email|user was created'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INVITE_EMAIL_MISMATCH' then 'OK' else 'FAIL' end || '|email-bound invite rejects other email|' || sqlerrm);
  end;

  -- Два аккаунта: А (админ) и Б (обычный)
  insert into auth.users(id, aud, role, email, raw_user_meta_data)
  values (ua,'authenticated','authenticated','a@test.local', jsonb_build_object('invite_token', tok_a, 'display_name','Тест А','timezone','Europe/Tallinn'));
  insert into auth.users(id, aud, role, email, raw_user_meta_data)
  values (ub,'authenticated','authenticated','b@test.local', jsonb_build_object('invite_token', tok_b, 'display_name','Тест Б','timezone','Nowhere/Bad'));

  select count(*) into n from public.profiles where id in (ua, ub);
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|profiles auto-created on signup|' || n);
  select count(*) into total_users from auth.users;
  select count(*) into n from public.user_settings where user_id in (ua, ub) and weight_unit='kg' and length_unit='cm' and distance_unit='km' and time_format='24h';
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|default settings kg/cm/km/24h|' || n);
  t := (select role::text from public.user_roles where user_id = ua) || '/' || (select role::text from public.user_roles where user_id = ub);
  r := r || (case when t = 'admin/user' then 'OK' else 'FAIL' end || '|roles taken from invitation|' || t);
  select timezone into t from public.profiles where id = ub;
  r := r || (case when t = 'Europe/Tallinn' then 'OK' else 'FAIL' end || '|bad timezone falls back|' || t);
  begin
    insert into auth.users(id, aud, role, email, raw_user_meta_data)
    values (gen_random_uuid(),'authenticated','authenticated','reuse@test.local', jsonb_build_object('invite_token', tok_b));
    r := r || 'FAIL|used invite cannot be reused|user was created'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INVITE_INVALID' then 'OK' else 'FAIL' end || '|used invite cannot be reused|' || sqlerrm);
  end;

  -- ===== Вес и замеры: данные А и проверки значений =====
  insert into public.weight_entries(user_id, weight_kg, measured_at) values (ua, 80, now() - interval '1 day') returning id into wa;
  insert into public.body_measurements(user_id, waist_cm) values (ua, 85) returning id into ma;
  select measurement_fields = array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','forearm_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
    into ok from public.user_settings where user_id = ub;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|default measurement_fields = all 10|' || coalesce(ok::text, 'null'));
  begin
    insert into public.weight_entries(user_id, weight_kg, measured_at) values (ua, 80, now() + interval '2 hours');
    r := r || 'FAIL|weight in the future is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'MEASURED_AT_IN_FUTURE' then 'OK' else 'FAIL' end || '|weight in the future is rejected|' || sqlerrm);
  end;
  begin
    insert into public.body_measurements(user_id, waist_cm, measured_at) values (ua, 80, timestamptz '1899-12-31 00:00:00+00');
    r := r || 'FAIL|measurement before 1900 is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'MEASURED_AT_TOO_OLD' then 'OK' else 'FAIL' end || '|measurement before 1900 is rejected|' || sqlerrm);
  end;
  begin
    insert into public.weight_entries(user_id, weight_kg) values (ua, 10);
    r := r || 'FAIL|weight out of range is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|weight out of range is rejected|' || sqlerrm);
  end;
  begin
    insert into public.weight_entries(user_id, weight_kg, note) values (ua, 80, repeat('x', 201));
    r := r || 'FAIL|note longer than 200 is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|note longer than 200 is rejected|' || sqlerrm);
  end;
  begin
    insert into public.body_measurements(user_id, note) values (ua, 'пусто');
    r := r || 'FAIL|empty measurement is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|empty measurement is rejected|' || sqlerrm);
  end;
  begin
    insert into public.body_measurements(user_id, neck_cm) values (ua, 90);
    r := r || 'FAIL|measurement out of range is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|measurement out of range is rejected|' || sqlerrm);
  end;

  -- ===== Тренировки: данные А и проверки целостности (от имени postgres) =====
  select id into ex_sys from public.exercises where user_id is null and name = 'Жим штанги лёжа';
  select count(*) into n from public.exercises where user_id is null;
  r := r || (case when ex_sys is not null and n >= 40 then 'OK' else 'FAIL' end || '|system exercises are seeded|count=' || n);
  select count(*) into n from public.exercises where user_id is null and name in ('Подтягивания') and tracking = 'reps';
  select n + count(*) into n from public.exercises where user_id is null and name = 'Планка' and tracking = 'duration';
  select n + count(*) into n from public.exercises where user_id is null and name = 'Бег' and kind = 'cardio' and tracking = 'cardio' and muscle_group is null;
  r := r || (case when n = 3 then 'OK' else 'FAIL' end || '|system tracking: pull-ups=reps, plank=duration, run=cardio|' || n);
  insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (ua, '  Моё упражнение А  ', 'strength', 'weight_reps', 'chest') returning id into ex_a;
  insert into public.workout_templates(user_id, name) values (ua, 'Шаблон А') returning id into tp_a;
  insert into public.template_exercises(user_id, template_id, exercise_id) values (ua, tp_a, ex_a) returning id into te_a;
  insert into public.template_sets(user_id, template_exercise_id, position, reps, weight_kg) values (ua, te_a, 0, 8, 60) returning id into ts_a;
  insert into public.workouts(user_id, status, started_at, duration_min, template_id) values (ua, 'completed', now() - interval '2 hours', 60, tp_a) returning id into wk_a;
  insert into public.workout_exercises(user_id, workout_id, exercise_id) values (ua, wk_a, ex_a) returning id into we_a;
  insert into public.workout_sets(user_id, workout_exercise_id, reps, weight_kg, is_done) values (ua, we_a, 8, 60, true) returning id into st_a;
  -- Второй шаблон А с системным упражнением (его не должна менять тренировка Б) и бег А на 9999 м
  insert into public.workout_templates(user_id, name) values (ua, 'Шаблон А2') returning id into tp_a2;
  insert into public.template_exercises(user_id, template_id, exercise_id) values (ua, tp_a2, ex_sys) returning id into te_a2;
  insert into public.template_sets(user_id, template_exercise_id, position, reps, weight_kg) values (ua, te_a2, 0, 3, 33);
  insert into public.workouts(user_id, status, started_at, duration_min) values (ua, 'completed', now() - interval '30 days', 60) returning id into wk_x;
  insert into public.workout_exercises(user_id, workout_id, exercise_id)
    select ua, wk_x, e.id from public.exercises e where e.user_id is null and e.name = 'Бег' returning id into we_i;
  insert into public.workout_sets(user_id, workout_exercise_id, duration_sec, distance_m, is_done) values (ua, we_i, 3000, 9999, true);
  select count(*) into n from public.exercises where user_id is null and record_group = 'Бег' and name in ('Бег', 'Беговая дорожка');
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|run and treadmill share record group|count=' || n);
  select count(*) into n from public.exercises where id = ex_a and name = 'Моё упражнение А';
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|exercise name is trimmed|rows=' || n);
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (ua, 'моё УПРАЖНЕНИЕ а', 'strength', 'reps', 'back');
    r := r || 'FAIL|exercise name unique per user (case-insensitive)|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23505' then 'OK' else 'FAIL' end || '|exercise name unique per user (case-insensitive)|' || sqlerrm);
  end;
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (ua, 'Без группы', 'strength', 'reps', null);
    r := r || 'FAIL|strength exercise needs muscle group|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|strength exercise needs muscle group|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status) values (ua, 'planned');
    r := r || 'FAIL|planned workout needs date|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|planned workout needs date|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status) values (ua, 'in_progress');
    r := r || 'FAIL|in_progress workout needs started_at|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|in_progress workout needs started_at|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status, started_at) values (ua, 'completed', now() - interval '1 hour');
    r := r || 'FAIL|completed workout needs duration|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|completed workout needs duration|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status, started_at, duration_min) values (ua, 'completed', now() - interval '1 hour', 601);
    r := r || 'FAIL|duration over 600 min is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|duration over 600 min is rejected|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status, started_at) values (ua, 'in_progress', now() + interval '3 hours');
    r := r || 'FAIL|workout start in the future is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'STARTED_AT_IN_FUTURE' then 'OK' else 'FAIL' end || '|workout start in the future is rejected|' || sqlerrm);
  end;
  begin
    insert into public.workout_sets(user_id, workout_exercise_id, weight_kg) values (ua, we_a, 50);
    r := r || 'FAIL|empty set is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|empty set is rejected|' || sqlerrm);
  end;
  begin
    insert into public.workout_sets(user_id, workout_exercise_id, reps) values (ua, we_a, 1001);
    r := r || 'FAIL|reps over 1000 are rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|reps over 1000 are rejected|' || sqlerrm);
  end;
  begin
    insert into public.workout_exercises(user_id, workout_id, exercise_id) values (ub, wk_a, ex_sys);
    r := r || 'FAIL|child row must have parent owner user_id|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|child row must have parent owner user_id|' || sqlerrm);
  end;
  begin
    insert into public.workouts(user_id, status, started_at) values (ua, 'in_progress', now()) returning id into wk_x;
    insert into public.workouts(user_id, status, started_at) values (ua, 'in_progress', now());
    r := r || 'FAIL|second in_progress workout is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23505' then 'OK' else 'FAIL' end || '|second in_progress workout is rejected|' || sqlerrm);
  end;
  begin
    delete from public.exercises where id = ex_a;
    r := r || 'FAIL|used own exercise cannot be deleted|deleted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|used own exercise cannot be deleted|' || sqlerrm);
  end;
  begin
    update public.exercises set tracking = 'reps' where id = ex_a;
    r := r || 'FAIL|tracking of used exercise is locked|updated'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_TRACKING_LOCKED' then 'OK' else 'FAIL' end || '|tracking of used exercise is locked|' || sqlerrm);
  end;
  update public.exercises set is_archived = true where id = ex_a;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|used own exercise can be archived|rows=' || n);
  -- Избранное А: системное и своё упражнение
  insert into public.exercise_favorites(user_id, exercise_id) values (ua, ex_sys), (ua, ex_a);
  select count(*) into n from public.exercise_favorites where user_id = ua;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|A can favorite system and own exercise|rows=' || n);
  begin
    insert into public.exercise_favorites(user_id, exercise_id) values (ua, ex_sys);
    r := r || 'FAIL|exercise cannot be favorited twice|inserted'::text;
  exception when unique_violation then r := r || 'OK|exercise cannot be favorited twice|unique'::text; end;
  insert into public.workout_templates(user_id, name) values (ua, 'Временный') returning id into tp_x;
  insert into public.workouts(user_id, status, planned_date, template_id) values (ua, 'planned', current_date, tp_x) returning id into wk_x;
  delete from public.workout_templates where id = tp_x;
  select count(*) into n from public.workouts where id = wk_x and template_id is null;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|deleting template keeps workout (template_id = null)|rows=' || n);

  -- ===== Наклон и настройки отдыха: данные А и проверки значений =====
  select count(*) into n from public.user_settings where user_id in (ua, ub)
    and rest_seconds is null and rest_auto_start and rest_vibrate and keep_awake;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|rest time not chosen by default, flags on|rows=' || n);
  update public.user_settings set rest_seconds = 120 where user_id = ua;
  select string_agg(name, ',' order by name) into t from public.exercises where user_id is null and supports_incline;
  r := r || (case when t = 'Бег,Беговая дорожка,Ходьба' then 'OK' else 'FAIL' end || '|system exercises with incline|' || coalesce(t, 'null'));
  select id into ex_run from public.exercises where user_id is null and name = 'Бег';
  insert into public.workout_exercises(user_id, workout_id, exercise_id) values (ua, wk_x, ex_run) returning id into we_i;
  insert into public.workout_sets(user_id, workout_exercise_id, duration_sec, incline_pct) values (ua, we_i, 600, 4) returning id into st_i;
  r := r || 'OK|cardio set accepts incline|'::text;
  begin
    update public.workout_sets set incline_pct = 40.1 where id = st_i;
    r := r || 'FAIL|incline above 40 is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|incline above 40 is rejected|' || sqlerrm);
  end;
  begin
    update public.workout_sets set incline_pct = -10.1 where id = st_i;
    r := r || 'FAIL|incline below -10 is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|incline below -10 is rejected|' || sqlerrm);
  end;
  begin
    update public.workout_sets set incline_pct = 1 where id = st_a;
    r := r || 'FAIL|incline on strength set is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INCLINE_ONLY_CARDIO' then 'OK' else 'FAIL' end || '|incline on strength set is rejected|' || sqlerrm);
  end;
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group, supports_incline) values (ua, 'Жим с наклоном', 'strength', 'reps', 'chest', true);
    r := r || 'FAIL|incline flag on strength exercise is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|incline flag on strength exercise is rejected|' || sqlerrm);
  end;

  -- ===== Гантели, гиперэкстензия, предплечье, подходы шаблона: данные А и проверки значений =====
  select count(*) filter (where load_per_hand), count(*) filter (where reps_per_side) into n, m from public.exercises where user_id is null;
  r := r || (case when n = 10 and m = 2 then 'OK' else 'FAIL' end || '|system dumbbell flags: 10 per hand, 2 per side|' || n || '/' || m);
  select tracking::text into t from public.exercises where user_id is null and name = 'Гиперэкстензия';
  r := r || (case when t = 'weight_reps' then 'OK' else 'FAIL' end || '|hyperextension tracks weight and reps|' || coalesce(t, 'null'));
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group, load_per_hand) values (ua, 'Скручивания с гантелей', 'strength', 'reps', 'core', true);
    r := r || 'FAIL|per-hand flag only for weight and reps|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|per-hand flag only for weight and reps|' || sqlerrm);
  end;
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group, reps_per_side) values (ua, 'Планка боковая', 'strength', 'duration', 'core', true);
    r := r || 'FAIL|per-side flag not for duration|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|per-side flag not for duration|' || sqlerrm);
  end;
  begin
    insert into public.body_measurements(user_id, forearm_cm) values (ua, 14.9);
    r := r || 'FAIL|forearm below 15 cm is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|forearm below 15 cm is rejected|' || sqlerrm);
  end;
  begin
    insert into public.body_measurements(user_id, forearm_cm) values (ua, 60.1);
    r := r || 'FAIL|forearm above 60 cm is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|forearm above 60 cm is rejected|' || sqlerrm);
  end;
  insert into public.body_measurements(user_id, forearm_cm) values (ua, 30.5);
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|forearm 30.5 cm is accepted|rows=' || n);
  select count(*) into n from public.user_settings where user_id = ua and 'forearm_cm' = any (measurement_fields) and cardinality(measurement_fields) = 10;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|new user has forearm among 10 measurement fields|' || 'rows=' || n);
  begin
    update public.template_sets set reps = 0 where id = ts_a;
    r := r || 'FAIL|template set reps 0 is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|template set reps 0 is rejected|' || sqlerrm);
  end;
  begin
    update public.template_sets set weight_kg = 1000.01 where id = ts_a;
    r := r || 'FAIL|template set weight above 1000 is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|template set weight above 1000 is rejected|' || sqlerrm);
  end;
  begin
    update public.template_sets set incline_pct = 2 where id = ts_a;
    r := r || 'FAIL|template set incline only for cardio|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INCLINE_ONLY_CARDIO' then 'OK' else 'FAIL' end || '|template set incline only for cardio|' || sqlerrm);
  end;
  begin
    insert into public.template_sets(user_id, template_exercise_id, reps) values (ub, te_a, 5);
    r := r || 'FAIL|template set user must match template exercise|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|template set user must match template exercise|' || sqlerrm);
  end;
  insert into public.template_sets(user_id, template_exercise_id) values (ua, te_a);
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|empty template set is allowed (planned set)|rows=' || n);

  -- ===== Цели: данные А и проверки значений =====
  insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', '  Вес 75 кг  ', 75) returning id into gl_a;
  select count(*) into n from public.goals where id = gl_a and title = 'Вес 75 кг' and status = 'active' and not reach_prompt_answered;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|goal created with trimmed title and defaults|rows=' || n);
  insert into public.goals(user_id, type, title, exercise_id, target_value, target_reps) values (ua, 'exercise_weight', null, ex_a, 100, 5);
  select count(*) into n from public.goals where user_id = ua and exercise_id = ex_a and title is null;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|goal without own title keeps title null (auto)|rows=' || n);
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', '   ', 75);
    r := r || 'FAIL|blank goal title is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|blank goal title is rejected|' || sqlerrm);
  end;
  r := r || 'OK|exercise_weight goal with own weight_reps exercise|'::text;
  select id into ex_reps from public.exercises where user_id is null and name = 'Подтягивания';
  insert into public.goals(user_id, type, title, exercise_id, target_value) values (ua, 'exercise_reps', 'Подтягивания 20', ex_reps, 20);
  r := r || 'OK|exercise_reps goal with reps exercise|'::text;
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'exercise_weight', 'Без упражнения', 100);
    r := r || 'FAIL|exercise goal requires exercise_id|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|exercise goal requires exercise_id|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value, target_reps) values (ua, 'body_weight', 'Вес', 75, 5);
    r := r || 'FAIL|target_reps only for exercise_weight|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|target_reps only for exercise_weight|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'frequency', '3 в неделю', 3);
    r := r || 'FAIL|frequency requires target_weeks|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|frequency requires target_weeks|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value, target_weeks) values (ua, 'frequency', '2,5 в неделю', 2.5, 4);
    r := r || 'FAIL|frequency target must be whole|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|frequency target must be whole|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, measurement_field, target_value) values (ua, 'measurement', 'Плохое поле', 'nose_cm', 10);
    r := r || 'FAIL|measurement field must be one of 9 keys|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|measurement field must be one of 9 keys|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'measurement', 'Без поля', 80);
    r := r || 'FAIL|measurement goal requires field|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|measurement goal requires field|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', 'Вес 500', 500);
    r := r || 'FAIL|goal target out of range is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|goal target out of range is rejected|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, exercise_id, target_value) values (ua, 'exercise_weight', 'Подтягивания 100 кг', ex_reps, 100);
    r := r || 'FAIL|exercise_weight rejects reps-only exercise|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'GOAL_EXERCISE_MISMATCH' then 'OK' else 'FAIL' end || '|exercise_weight rejects reps-only exercise|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, exercise_id, target_value) values (ua, 'cardio', 'Жим 5 км', ex_sys, 5000);
    r := r || 'FAIL|cardio goal rejects strength exercise|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'GOAL_EXERCISE_MISMATCH' then 'OK' else 'FAIL' end || '|cardio goal rejects strength exercise|' || sqlerrm);
  end;
  begin
    insert into public.goals(user_id, type, title, target_value, status) values (ua, 'body_weight', 'Без даты', 75, 'completed');
    r := r || 'FAIL|completed goal requires completed_at|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|completed goal requires completed_at|' || sqlerrm);
  end;
  insert into public.goals(user_id, type, title, target_value) select ua, 'body_weight', 'limit', 70 from generate_series(1, 27);
  select count(*) into n from public.goals where user_id = ua and status = 'active';
  r := r || (case when n = 30 then 'OK' else 'FAIL' end || '|30 active goals allowed|active=' || n);
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', '31-я', 70);
    r := r || 'FAIL|31st active goal is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'GOAL_LIMIT' then 'OK' else 'FAIL' end || '|31st active goal is rejected|' || sqlerrm);
  end;
  update public.goals set status = 'completed', completed_at = now() where id = gl_a;
  insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', 'limit', 70);
  begin
    update public.goals set status = 'active', completed_at = null where id = gl_a;
    r := r || 'FAIL|returning goal over limit is rejected|updated'::text;
  exception when others then
    r := r || (case when sqlerrm = 'GOAL_LIMIT' then 'OK' else 'FAIL' end || '|returning goal over limit is rejected|' || sqlerrm);
  end;
  delete from public.goals where user_id = ua and title = 'limit';
  update public.goals set status = 'active', completed_at = null where id = gl_a;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|completed goal can return to active|rows=' || n);
  insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (ua, 'Упражнение для цели', 'strength', 'weight_reps', 'legs') returning id into ex_g;
  insert into public.goals(user_id, type, title, exercise_id, target_value) values (ua, 'exercise_weight', 'Цель', ex_g, 50);
  begin
    delete from public.exercises where id = ex_g;
    r := r || 'FAIL|exercise used in goal cannot be deleted|deleted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|exercise used in goal cannot be deleted|' || sqlerrm);
  end;
  begin
    update public.exercises set tracking = 'reps' where id = ex_g;
    r := r || 'FAIL|tracking of exercise used in goal is locked|updated'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_TRACKING_LOCKED' then 'OK' else 'FAIL' end || '|tracking of exercise used in goal is locked|' || sqlerrm);
  end;

  -- ===== Еженедельный ИИ-разбор: строки пишет только сервер (здесь — от имени postgres) =====
  select count(*) into n from public.user_settings where user_id in (ua, ub) and not ai_review_enabled;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|AI review is off by default|rows=' || n);
  insert into public.weekly_reviews(user_id, week_start, status, content) values (ua, date '2026-01-05', 'ok', '{"summary":"A"}') returning id into rv_a;
  insert into public.weekly_reviews(user_id, week_start, status, content) values (ub, date '2026-01-05', 'ok', '{"summary":"B"}') returning id into rv_b;
  begin
    insert into public.weekly_reviews(user_id, week_start, status) values (ua, date '2026-01-05', 'ok');
    r := r || 'FAIL|one review per user and week|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23505' then 'OK' else 'FAIL' end || '|one review per user and week|' || sqlerrm);
  end;
  begin
    insert into public.weekly_reviews(user_id, week_start, status) values (ua, date '2026-01-19', 'done');
    r := r || 'FAIL|review status is checked|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|review status is checked|' || sqlerrm);
  end;
  -- Попытки: не больше 3 за неделю, готовый разбор не повторяется
  t := public.weekly_review_claim(ua, date '2026-01-12');
  t := t || ',' || public.weekly_review_claim(ua, date '2026-01-12');
  update public.weekly_reviews set status = 'error' where user_id = ua and week_start = date '2026-01-12';
  t := t || ',' || public.weekly_review_claim(ua, date '2026-01-12');
  update public.weekly_reviews set status = 'error' where user_id = ua and week_start = date '2026-01-12';
  t := t || ',' || public.weekly_review_claim(ua, date '2026-01-12');
  update public.weekly_reviews set status = 'error' where user_id = ua and week_start = date '2026-01-12';
  t := t || ',' || public.weekly_review_claim(ua, date '2026-01-12') || ',' || public.weekly_review_claim(ua, date '2026-01-05');
  select attempts into n from public.weekly_reviews where user_id = ua and week_start = date '2026-01-12';
  r := r || (case when t = 'claimed,pending,claimed,claimed,error,ok' and n = 3 then 'OK' else 'FAIL' end || '|review claim: max 3 attempts, done week not repeated|' || t || ' attempts=' || n);
  delete from public.weekly_reviews where user_id = ua and week_start = date '2026-01-12';
  j := public.weekly_review_stats(ua, (current_date - 14));
  r := r || (case when j ? 'weeks' and j ? 'has_activity' and not (j::text like '%@test.local%') and not (j::text like '%Тест А%') then 'OK' else 'FAIL' end || '|review stats built, no email or name inside|' || left(j::text, 80));
  select count(*) into n from public.weekly_review_week(ua) w where w is not null;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|review week is computed for user|rows=' || n);
  ok := public.weekly_review_check_secret('wrong-secret');
  r := r || (case when not ok then 'OK' else 'FAIL' end || '|wrong cron secret is rejected|' || ok);

  -- ===== Пользователь Б =====
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.profiles;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B sees only own profile|rows=' || n);
  select count(*) into n from public.profiles where id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A profile|rows=' || n);
  select count(*) into n from public.user_settings where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A settings|rows=' || n);
  select count(*) into n from public.user_roles;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B sees only own role row|rows=' || n);
  update public.profiles set display_name = 'hacked' where id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A profile|rows=' || n);
  update public.user_settings set weight_unit = 'lb' where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A settings|rows=' || n);
  update public.profiles set display_name = 'Тест Б2', height_cm = 180 where id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can update own profile|rows=' || n);
  begin
    update public.user_roles set role = 'admin' where user_id = ub;
    r := r || 'FAIL|B cannot change own role|updated'::text;
  exception when others then r := r || ('OK|B cannot change own role|' || sqlerrm); end;
  begin
    update public.profiles set created_at = now() - interval '1 year' where id = ub;
    r := r || 'FAIL|B cannot change registration date|updated'::text;
  exception when others then r := r || ('OK|B cannot change registration date|' || sqlerrm); end;
  begin
    insert into public.profiles(id, display_name) values (gen_random_uuid(), 'x');
    r := r || 'FAIL|B cannot insert profiles|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert profiles|' || sqlerrm); end;
  begin
    delete from public.user_settings where user_id = ub;
    r := r || 'FAIL|B cannot delete settings|deleted'::text;
  exception when others then r := r || ('OK|B cannot delete settings|' || sqlerrm); end;

  -- Б и вес/замеры А
  select count(*) into n from public.weight_entries where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A weights|rows=' || n);
  select count(*) into n from public.body_measurements where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A measurements|rows=' || n);
  update public.weight_entries set weight_kg = 99 where id = wa;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A weight|rows=' || n);
  update public.body_measurements set waist_cm = 99 where id = ma;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A measurement|rows=' || n);
  delete from public.weight_entries where id = wa;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A weight|rows=' || n);
  delete from public.body_measurements where id = ma;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A measurement|rows=' || n);
  begin
    insert into public.weight_entries(user_id, weight_kg) values (ua, 70);
    r := r || 'FAIL|B cannot insert weight with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert weight with A user_id|' || sqlerrm); end;
  begin
    insert into public.body_measurements(user_id, waist_cm) values (ua, 70);
    r := r || 'FAIL|B cannot insert measurement with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert measurement with A user_id|' || sqlerrm); end;

  -- Б и свои записи
  insert into public.weight_entries(weight_kg, note) values (70.5, '  утро  ') returning id into wb;
  select count(*) into n from public.weight_entries where id = wb and user_id = ub and note = 'утро';
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B adds own weight (owner by default, note trimmed)|rows=' || n);
  insert into public.body_measurements(chest_cm, body_fat_pct) values (100, 15) returning id into mb;
  r := r || 'OK|B adds own partial measurement|'::text;
  update public.weight_entries set weight_kg = 71 where id = wb;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can update own weight|rows=' || n);
  begin
    update public.weight_entries set user_id = ua where id = wb;
    r := r || 'FAIL|B cannot move own weight to A|updated'::text;
  exception when others then r := r || ('OK|B cannot move own weight to A|' || sqlerrm); end;
  delete from public.body_measurements where id = mb;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can delete own measurement|rows=' || n);
  insert into public.body_measurements(waist_cm) values (80) returning id into mb;
  update public.user_settings set measurement_fields = array['waist_cm','chest_cm'] where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can choose measurement fields|rows=' || n);
  begin
    update public.user_settings set measurement_fields = array[]::text[] where user_id = ub;
    r := r || 'FAIL|empty measurement_fields rejected|updated'::text;
  exception when others then r := r || ('OK|empty measurement_fields rejected|' || sqlerrm); end;
  begin
    update public.user_settings set measurement_fields = array['waist_cm','waist_cm'] where user_id = ub;
    r := r || 'FAIL|duplicate measurement_fields rejected|updated'::text;
  exception when others then r := r || ('OK|duplicate measurement_fields rejected|' || sqlerrm); end;
  begin
    update public.user_settings set measurement_fields = array['weight_kg'] where user_id = ub;
    r := r || 'FAIL|unknown measurement field rejected|updated'::text;
  exception when others then r := r || ('OK|unknown measurement field rejected|' || sqlerrm); end;
  begin
    perform count(*) from public.invitations;
    r := r || 'FAIL|B cannot read invitations table|read ok'::text;
  exception when others then r := r || ('OK|B cannot read invitations table|' || sqlerrm); end;
  begin
    perform * from public.admin_list_users();
    r := r || 'FAIL|B cannot call admin_list_users|returned rows'::text;
  exception when others then
    r := r || (case when sqlerrm = 'FORBIDDEN' then 'OK' else 'FAIL' end || '|B cannot call admin_list_users|' || sqlerrm);
  end;
  begin
    perform public.create_invitation(null, 'test', 7);
    r := r || 'FAIL|B cannot create invitations|created'::text;
  exception when others then
    r := r || (case when sqlerrm = 'FORBIDDEN' then 'OK' else 'FAIL' end || '|B cannot create invitations|' || sqlerrm);
  end;
  begin
    perform public.admin_set_user_role(ub, 'admin');
    r := r || 'FAIL|B cannot promote self via RPC|done'::text;
  exception when others then
    r := r || (case when sqlerrm = 'FORBIDDEN' then 'OK' else 'FAIL' end || '|B cannot promote self via RPC|' || sqlerrm);
  end;
  begin
    perform private.create_owner_invitation();
    r := r || 'FAIL|B cannot call owner bootstrap|done'::text;
  exception when others then r := r || ('OK|B cannot call owner bootstrap|' || sqlerrm); end;

  -- Б и тренировки
  select count(*) into n from public.exercises where user_id is null;
  r := r || (case when n >= 40 then 'OK' else 'FAIL' end || '|B sees system exercises|rows=' || n);
  select count(*) into n from public.exercises where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A exercises|rows=' || n);
  select count(*) into n from public.workouts where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A workouts|rows=' || n);
  select count(*) into n from public.workout_exercises where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A workout_exercises|rows=' || n);
  select count(*) into n from public.workout_sets where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A workout_sets|rows=' || n);
  select count(*) into n from public.workout_templates where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A templates|rows=' || n);
  select count(*) into n from public.template_exercises where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A template_exercises|rows=' || n);
  select count(*) into n from public.exercise_history(array[ex_a, ex_sys], 10);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B exercise_history shows nothing of A|rows=' || n);

  update public.exercises set name = 'взлом' where id = ex_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A exercise|rows=' || n);
  update public.workouts set title = 'взлом' where id = wk_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A workout|rows=' || n);
  update public.workout_exercises set note = 'взлом' where id = we_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A workout_exercise|rows=' || n);
  update public.workout_sets set reps = 99 where id = st_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A set|rows=' || n);
  update public.workout_templates set name = 'взлом' where id = tp_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A template|rows=' || n);
  update public.template_exercises set position = 9 where id = te_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A template_exercise|rows=' || n);

  delete from public.workout_sets where id = st_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A set|rows=' || n);
  delete from public.workout_exercises where id = we_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A workout_exercise|rows=' || n);
  delete from public.workouts where id = wk_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A workout|rows=' || n);
  delete from public.template_exercises where id = te_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A template_exercise|rows=' || n);
  delete from public.workout_templates where id = tp_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A template|rows=' || n);
  delete from public.exercises where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A exercises|rows=' || n);

  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (ua, 'чужое', 'strength', 'reps', 'core');
    r := r || 'FAIL|B cannot insert exercise with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert exercise with A user_id|' || sqlerrm); end;
  begin
    insert into public.workouts(user_id, status, planned_date) values (ua, 'planned', current_date);
    r := r || 'FAIL|B cannot insert workout with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert workout with A user_id|' || sqlerrm); end;
  begin
    insert into public.workout_templates(user_id, name) values (ua, 'чужой');
    r := r || 'FAIL|B cannot insert template with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert template with A user_id|' || sqlerrm); end;
  begin
    insert into public.workout_sets(user_id, workout_exercise_id, reps) values (ua, we_a, 5);
    r := r || 'FAIL|B cannot insert set with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert set with A user_id|' || sqlerrm); end;
  begin
    insert into public.workout_exercises(workout_id, exercise_id) values (wk_a, ex_sys);
    r := r || 'FAIL|B cannot add exercise to A workout|inserted'::text;
  exception when others then r := r || ('OK|B cannot add exercise to A workout|' || sqlerrm); end;
  begin
    insert into public.workout_sets(workout_exercise_id, reps) values (we_a, 5);
    r := r || 'FAIL|B cannot add set to A workout_exercise|inserted'::text;
  exception when others then r := r || ('OK|B cannot add set to A workout_exercise|' || sqlerrm); end;
  begin
    insert into public.template_exercises(template_id, exercise_id) values (tp_a, ex_sys);
    r := r || 'FAIL|B cannot add exercise to A template|inserted'::text;
  exception when others then r := r || ('OK|B cannot add exercise to A template|' || sqlerrm); end;
  begin
    insert into public.workouts(status, planned_date, template_id) values ('planned', current_date, tp_a);
    r := r || 'FAIL|B cannot reference A template|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|B cannot reference A template|' || sqlerrm);
  end;

  -- Системные упражнения
  update public.exercises set name = 'взлом' where id = ex_sys;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update system exercise|rows=' || n);
  delete from public.exercises where id = ex_sys;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete system exercise|rows=' || n);
  begin
    insert into public.exercises(user_id, name, kind, tracking, muscle_group) values (null, 'Новое системное', 'strength', 'reps', 'core');
    r := r || 'FAIL|B cannot create system exercise|inserted'::text;
  exception when others then r := r || ('OK|B cannot create system exercise|' || sqlerrm); end;

  -- Свои тренировки Б
  insert into public.exercises(name, kind, tracking) values ('Бег в горку', 'cardio', 'cardio') returning id into ex_b;
  select count(*) into n from public.exercises where id = ex_b and user_id = ub;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B creates own exercise (owner by default)|rows=' || n);
  insert into public.exercises(name, kind, tracking, muscle_group) values ('моё упражнение а', 'strength', 'reps', 'back');
  r := r || 'OK|same exercise name allowed for another user|'::text;
  begin
    insert into public.workouts(status, started_at) values ('in_progress', now()) returning id into wk_b;
    perform public.save_workout_content(wk_a, '[]'::jsonb);
    r := r || 'FAIL|B cannot save content into A workout|saved'::text;
  exception when others then
    r := r || (case when sqlerrm = 'NOT_FOUND' then 'OK' else 'FAIL' end || '|B cannot save content into A workout|' || sqlerrm);
  end;
  select count(*) into n from public.workouts where user_id = ub and status = 'in_progress';
  insert into public.workouts(status, started_at) values ('in_progress', now()) returning id into wk_b;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B starts a workout|prev=' || n);
  begin
    insert into public.workouts(status, started_at) values ('in_progress', now());
    r := r || 'FAIL|B second in_progress workout is rejected|inserted'::text;
  exception when others then
    r := r || (case when sqlstate = '23505' then 'OK' else 'FAIL' end || '|B second in_progress workout is rejected|' || sqlerrm);
  end;
  begin
    perform public.save_workout_content(wk_b, jsonb_build_array(jsonb_build_object('exercise_id', ex_a, 'sets', '[]'::jsonb)));
    r := r || 'FAIL|B cannot use A exercise in own workout|saved'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_NOT_AVAILABLE' then 'OK' else 'FAIL' end || '|B cannot use A exercise in own workout|' || sqlerrm);
  end;
  begin
    insert into public.workout_templates(name) values ('Шаблон Б') returning id into tp_b;
    insert into public.template_exercises(template_id, exercise_id) values (tp_b, ex_a);
    r := r || 'FAIL|B cannot use A exercise in own template|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_NOT_AVAILABLE' then 'OK' else 'FAIL' end || '|B cannot use A exercise in own template|' || sqlerrm);
  end;
  insert into public.workout_templates(name) values ('Шаблон Б') returning id into tp_b;
  perform public.save_template_content(tp_b, jsonb_build_array(jsonb_build_object('exercise_id', ex_sys, 'sets', jsonb_build_array(
    jsonb_build_object('reps', 10, 'weight_kg', 50), jsonb_build_object('reps', 10, 'weight_kg', 50), jsonb_build_object('weight_kg', 50), '{}'::jsonb))));
  select count(*) into n from public.template_sets ts join public.template_exercises te on te.id = ts.template_exercise_id
    where te.template_id = tp_b and ts.user_id = ub;
  r := r || (case when n = 4 then 'OK' else 'FAIL' end || '|B saves own template content with sets|sets=' || n);
  perform public.save_workout_content(wk_b, jsonb_build_array(
    jsonb_build_object('exercise_id', ex_sys, 'sets', jsonb_build_array(
      jsonb_build_object('reps', 8, 'weight_kg', 60, 'is_done', true),
      jsonb_build_object('reps', null, 'weight_kg', 60))),
    jsonb_build_object('exercise_id', ex_b, 'sets', jsonb_build_array(
      jsonb_build_object('duration_sec', 1800, 'distance_m', 5000, 'is_done', true)))));
  select count(*) into n from public.workout_sets s join public.workout_exercises we on we.id = s.workout_exercise_id where we.workout_id = wk_b;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|save_workout_content skips empty sets|sets=' || n);
  update public.workouts set status = 'completed', duration_min = 45, finished_at = now() where id = wk_b;
  select count(*) into n from public.exercise_history(array[ex_sys, ex_b], 5);
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|B exercise_history shows own completed|rows=' || n);
  begin
    delete from public.exercises where id = ex_b;
    r := r || 'FAIL|B cannot delete own used exercise|deleted'::text;
  exception when others then
    r := r || (case when sqlstate = '23503' then 'OK' else 'FAIL' end || '|B cannot delete own used exercise|' || sqlerrm);
  end;
  update public.exercises set is_archived = true where id = ex_b;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can archive own exercise|rows=' || n);
  begin
    update public.workouts set user_id = ua where id = wk_b;
    r := r || 'FAIL|B cannot move own workout to A|updated'::text;
  exception when others then r := r || ('OK|B cannot move own workout to A|' || sqlerrm); end;
  begin
    update public.workouts set created_at = now() - interval '1 year' where id = wk_b;
    r := r || 'FAIL|B cannot change workout created_at|updated'::text;
  exception when others then r := r || ('OK|B cannot change workout created_at|' || sqlerrm); end;
  begin
    update public.exercises set user_id = null where id = ex_b;
    r := r || 'FAIL|B cannot turn own exercise into system|updated'::text;
  exception when others then r := r || ('OK|B cannot turn own exercise into system|' || sqlerrm); end;

  -- Б и избранное
  select count(*) into n from public.exercise_favorites where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A favorites|rows=' || n);
  delete from public.exercise_favorites where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A favorites|rows=' || n);
  begin
    update public.exercise_favorites set user_id = ub where user_id = ua;
    r := r || 'FAIL|B cannot update favorites|updated'::text;
  exception when others then r := r || ('OK|B cannot update favorites|' || sqlerrm); end;
  begin
    insert into public.exercise_favorites(user_id, exercise_id) values (ua, ex_sys);
    r := r || 'FAIL|B cannot insert favorite with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert favorite with A user_id|' || sqlerrm); end;
  begin
    insert into public.exercise_favorites(exercise_id) values (ex_a);
    r := r || 'FAIL|B cannot favorite A exercise|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_NOT_AVAILABLE' then 'OK' else 'FAIL' end || '|B cannot favorite A exercise|' || sqlerrm);
  end;
  insert into public.exercise_favorites(exercise_id) values (ex_sys), (ex_b);
  select count(*) into n from public.exercise_favorites;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|B can favorite system and own exercise, sees only own|rows=' || n);

  -- Б, наклон и настройки отдыха
  update public.user_settings set rest_seconds = 30, keep_awake = false where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A rest settings|rows=' || n);
  update public.user_settings set rest_seconds = 105, rest_auto_start = false, rest_vibrate = false, keep_awake = false where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can update own rest settings|rows=' || n);
  begin
    update public.user_settings set rest_seconds = 14 where user_id = ub;
    r := r || 'FAIL|rest below 15 s is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|rest below 15 s is rejected|' || sqlerrm);
  end;
  begin
    update public.user_settings set rest_seconds = 601 where user_id = ub;
    r := r || 'FAIL|rest above 600 s is rejected|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|rest above 600 s is rejected|' || sqlerrm);
  end;
  update public.exercises set supports_incline = false where id = ex_run;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot change supports_incline of system exercise|rows=' || n);
  update public.exercises set supports_incline = true where user_id is null and name = 'Велосипед';
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot enable supports_incline on system exercise|rows=' || n);
  update public.exercises set supports_incline = true where id = ex_b;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can set supports_incline on own cardio exercise|rows=' || n);
  select count(*) into n from public.workout_sets where id = st_i;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A incline|rows=' || n);
  update public.workout_sets set incline_pct = 9 where id = st_i;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A incline|rows=' || n);
  insert into public.workouts(status, planned_date) values ('planned', current_date) returning id into wk_i;
  perform public.save_workout_content(wk_i, jsonb_build_array(jsonb_build_object('exercise_id', ex_run, 'sets', jsonb_build_array(
    jsonb_build_object('duration_sec', 600, 'incline_pct', -2.5), jsonb_build_object('duration_sec', 600), jsonb_build_object('incline_pct', 3)))));
  select count(*), count(*) filter (where s.incline_pct = -2.5) into n, m
    from public.workout_sets s join public.workout_exercises we on we.id = s.workout_exercise_id where we.workout_id = wk_i;
  r := r || (case when n = 2 and m = 1 then 'OK' else 'FAIL' end || '|save_workout_content stores incline|sets=' || n || ' with incline=' || m);
  begin
    perform public.save_workout_content(wk_i, jsonb_build_array(jsonb_build_object('exercise_id', ex_sys, 'sets', jsonb_build_array(jsonb_build_object('reps', 5, 'incline_pct', 3)))));
    r := r || 'FAIL|save_workout_content rejects incline on strength|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'INCLINE_ONLY_CARDIO' then 'OK' else 'FAIL' end || '|save_workout_content rejects incline on strength|' || sqlerrm);
  end;
  begin
    perform public.save_workout_content(wk_i, jsonb_build_array(jsonb_build_object('exercise_id', ex_run, 'sets', jsonb_build_array(jsonb_build_object('duration_sec', 5, 'incline_pct', 41)))));
    r := r || 'FAIL|save_workout_content rejects incline out of range|accepted'::text;
  exception when others then
    r := r || (case when sqlstate = '23514' then 'OK' else 'FAIL' end || '|save_workout_content rejects incline out of range|' || sqlerrm);
  end;
  delete from public.workouts where id = wk_i;
  update public.workout_sets s set incline_pct = 6 from public.workout_exercises we where we.id = s.workout_exercise_id and we.workout_id = wk_b and we.exercise_id = ex_b;
  select (h.sets->0->>'incline_pct')::numeric = 6 into ok from public.exercise_history(array[ex_b], 1) h;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|exercise_history returns own incline|' || coalesce(ok::text, 'null'));
  select (h.sets->0->>'incline_pct')::numeric = 6 into ok from public.exercise_sessions(ex_b, null) h;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|exercise_sessions returns own incline|' || coalesce(ok::text, 'null'));

  -- Б и настройки главной (карточка «Вес»)
  update public.user_settings set dashboard_cards = '[{"id":"weight","visible":false}]' where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot change A dashboard cards|rows=' || n);
  update public.user_settings set dashboard_cards = '[{"id":"weekly_workouts","visible":true},{"id":"weight","visible":false}]' where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can save own dashboard with weight card|rows=' || n);

  -- Б и цели
  select count(*) into n from public.goals where user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A goals|rows=' || n);
  update public.goals set title = 'взлом' where id = gl_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A goal|rows=' || n);
  delete from public.goals where id = gl_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A goal|rows=' || n);
  begin
    insert into public.goals(user_id, type, title, target_value) values (ua, 'body_weight', 'Чужая', 70);
    r := r || 'FAIL|B cannot insert goal with A user_id|inserted'::text;
  exception when others then r := r || ('OK|B cannot insert goal with A user_id|' || sqlerrm); end;
  begin
    insert into public.goals(type, title, exercise_id, target_value) values ('exercise_weight', 'Чужое упражнение', ex_a, 100);
    r := r || 'FAIL|B cannot use A exercise in goal|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_NOT_AVAILABLE' then 'OK' else 'FAIL' end || '|B cannot use A exercise in goal|' || sqlerrm);
  end;
  begin
    insert into public.goals(type, title, exercise_id, target_value) values ('exercise_weight', 'Бег 100 кг', ex_b, 100);
    r := r || 'FAIL|B goal rejects wrong exercise kind|inserted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'GOAL_EXERCISE_MISMATCH' then 'OK' else 'FAIL' end || '|B goal rejects wrong exercise kind|' || sqlerrm);
  end;
  insert into public.goals(type, title, exercise_id, target_value, target_duration_sec) values ('cardio', 'Бег в горку 5 км < 25 мин', ex_b, 5000, 1500) returning id into gl_b;
  select count(*) into n from public.goals where id = gl_b and user_id = ub;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B creates own cardio goal|rows=' || n);
  begin
    update public.goals set user_id = ua where id = gl_b;
    r := r || 'FAIL|B cannot move own goal to A|updated'::text;
  exception when others then r := r || ('OK|B cannot move own goal to A|' || sqlerrm); end;
  begin
    update public.goals set type = 'body_weight' where id = gl_b;
    r := r || 'FAIL|goal type cannot be changed|updated'::text;
  exception when others then r := r || ('OK|goal type cannot be changed|' || sqlerrm); end;
  begin
    update public.goals set created_at = now() - interval '1 year' where id = gl_b;
    r := r || 'FAIL|B cannot change goal created_at|updated'::text;
  exception when others then r := r || ('OK|B cannot change goal created_at|' || sqlerrm); end;
  update public.goals set target_value = 10000, deadline = current_date + 30, reached_at = now(), reach_prompt_answered = true where id = gl_b;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B updates own goal values|rows=' || n);
  select string_agg(coalesce(trim_scale(g.value)::text, 'null'), ',' order by g.key) into t from public.goal_values(jsonb_build_array(
    jsonb_build_object('key', '1', 'type', 'cardio', 'exercise_id', ex_b),
    jsonb_build_object('key', '2', 'type', 'cardio', 'exercise_id', ex_b, 'target_value', 5000, 'timed', true),
    jsonb_build_object('key', '3', 'type', 'exercise_weight', 'exercise_id', ex_sys, 'target_reps', 8),
    jsonb_build_object('key', '4', 'type', 'exercise_weight', 'exercise_id', ex_sys, 'target_reps', 9),
    jsonb_build_object('key', '5', 'type', 'body_weight'),
    jsonb_build_object('key', '6', 'type', 'exercise_weight', 'exercise_id', ex_a))) g;
  r := r || (case when t = '5000,1800,60,null,71,null' then 'OK' else 'FAIL' end || '|goal_values uses only own completed data|' || coalesce(t, 'null'));
  -- Б и аналитика: только свои завершённые данные
  select concat_ws(',', a.workouts, a.duration_min, trim_scale(a.tonnage_kg), trim_scale(a.distance_m),
                   coalesce(trim_scale(a.weight_last)::text, 'null'), coalesce(trim_scale(a.weight_before)::text, 'null'))
    into t from public.analytics_summary(now() - interval '7 days', now() + interval '1 day') a;
  r := r || (case when t = '1,45,480,5000,71,null' then 'OK' else 'FAIL' end || '|B analytics_summary uses only own completed data|' || coalesce(t, 'null'));
  select count(*), count(*) filter (where e.exercise_id = ex_a) into n, m from public.analytics_exercises() e;
  r := r || (case when n = 2 and m = 0 then 'OK' else 'FAIL' end || '|B analytics_exercises lists only own data|rows=' || n || ' of A=' || m);
  select count(*) into n from public.exercise_sessions(ex_a, null);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B exercise_sessions shows nothing of A|rows=' || n);
  select concat_ws(',', trim_scale(x.best_weight), trim_scale(x.tonnage), x.max_reps, trim_scale(round(x.best_e1rm, 1))) into t
    from public.exercise_sessions(ex_sys, null) x;
  r := r || (case when t = '60,480,8,76' then 'OK' else 'FAIL' end || '|B exercise_sessions: best weight, tonnage, reps, e1rm|' || coalesce(t, 'null'));
  select count(*), count(*) filter (where x.workout_id <> wk_b) into n, m from public.personal_records() x;
  r := r || (case when n = 7 and m = 0 then 'OK' else 'FAIL' end || '|B personal_records only from own workouts|rows=' || n || ' foreign=' || m);
  select trim_scale(x.value)::text into t from public.personal_records() x where x.exercise_id = ex_b and x.record = 'best_pace';
  r := r || (case when t = '360' then 'OK' else 'FAIL' end || '|B best pace = 6:00 per km|' || coalesce(t, 'null'));

  -- Б и подходы шаблонов, гантели, гиперэкстензия
  select count(*) into n from public.template_sets where id = ts_a or user_id = ua;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A template sets|' || 'rows=' || n);
  update public.template_sets set reps = 99 where id = ts_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot update A template set|rows=' || n);
  delete from public.template_sets where id = ts_a;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot delete A template set|rows=' || n);
  begin
    insert into public.template_sets(user_id, template_exercise_id, reps) values (ua, te_a, 5);
    r := r || 'FAIL|B cannot insert template set with A user_id|accepted'::text;
  exception when others then
    r := r || (case when true then 'OK' else 'FAIL' end || '|B cannot insert template set with A user_id|' || sqlerrm);
  end;
  begin
    insert into public.template_sets(template_exercise_id, reps) values (te_a, 5);
    r := r || 'FAIL|B cannot add set to A template exercise|accepted'::text;
  exception when others then
    r := r || (case when true then 'OK' else 'FAIL' end || '|B cannot add set to A template exercise|' || sqlerrm);
  end;
  begin
    perform public.save_template_content(tp_a, jsonb_build_array(jsonb_build_object('exercise_id', ex_sys, 'sets', '[]'::jsonb)));
    r := r || 'FAIL|B cannot save content of A template|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'NOT_FOUND' then 'OK' else 'FAIL' end || '|B cannot save content of A template|' || sqlerrm);
  end;
  begin
    perform public.save_template_content(tp_b, jsonb_build_array(jsonb_build_object('exercise_id', ex_a, 'sets', '[]'::jsonb)));
    r := r || 'FAIL|B cannot put A exercise into own template|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'EXERCISE_NOT_AVAILABLE' then 'OK' else 'FAIL' end || '|B cannot put A exercise into own template|' || sqlerrm);
  end;
  begin
    perform public.update_templates_from_workout(wk_a, true);
    r := r || 'FAIL|B cannot update template from A workout|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'NOT_FOUND' then 'OK' else 'FAIL' end || '|B cannot update template from A workout|' || sqlerrm);
  end;
  begin
    update public.template_sets set user_id = ua where user_id = ub;
    r := r || 'FAIL|B cannot change user_id of own template set|accepted'::text;
  exception when others then
    r := r || (case when true then 'OK' else 'FAIL' end || '|B cannot change user_id of own template set|' || sqlerrm);
  end;
  select id into ex_db from public.exercises where user_id is null and name = 'Жим гантелей сидя';
  select id into ex_hyp from public.exercises where user_id is null and name = 'Гиперэкстензия';
  update public.exercises set load_per_hand = false where id = ex_db;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot change load_per_hand of system exercise|rows=' || n);
  update public.exercises set reps_per_side = true where user_id is null;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot change reps_per_side of system exercises|rows=' || n);
  insert into public.exercises(name, kind, tracking, muscle_group) values ('Гантели Б', 'strength', 'weight_reps', 'arms') returning id into ex_own;
  update public.exercises set load_per_hand = true, reps_per_side = true where id = ex_own;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can set dumbbell flags on own exercise|rows=' || n);
  -- Прошлая тренировка Б раньше новой (обновлять шаблоны может только самая свежая по упражнению)
  update public.workouts set started_at = now() - interval '3 hours', finished_at = now() - interval '2 hours' where id = wk_b;
  -- Второй шаблон Б: жим гантелей дважды и кардио Б (его в тренировке не будет)
  insert into public.workout_templates(name) values ('Шаблон Б2') returning id into tp_b2;
  perform public.save_template_content(tp_b2, jsonb_build_array(
    jsonb_build_object('exercise_id', ex_db, 'sets', jsonb_build_array(jsonb_build_object('reps', 5, 'weight_kg', 5))),
    jsonb_build_object('exercise_id', ex_b, 'sets', jsonb_build_array(jsonb_build_object('duration_sec', 100))),
    jsonb_build_object('exercise_id', ex_db, 'sets', jsonb_build_array(jsonb_build_object('reps', 6, 'weight_kg', 6)))));
  insert into public.workouts(status, started_at, template_id) values ('in_progress', now() - interval '1 hour', tp_b) returning id into wk_t;
  perform public.save_workout_content(wk_t, jsonb_build_array(
    jsonb_build_object('exercise_id', ex_sys, 'sets', jsonb_build_array(
      jsonb_build_object('reps', 12, 'weight_kg', 70, 'is_done', true), jsonb_build_object('reps', 6, 'weight_kg', 75, 'is_done', true),
      jsonb_build_object('reps', 5, 'weight_kg', 80))),
    jsonb_build_object('exercise_id', ex_db, 'sets', jsonb_build_array(jsonb_build_object('reps', 10, 'weight_kg', 20, 'is_done', true))),
    jsonb_build_object('exercise_id', ex_hyp, 'sets', jsonb_build_array(jsonb_build_object('reps', 15, 'is_done', true)))));
  begin
    perform public.update_templates_from_workout(wk_t, true);
    r := r || 'FAIL|template not updated from unfinished workout|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'NOT_FOUND' then 'OK' else 'FAIL' end || '|template not updated from unfinished workout|' || sqlerrm);
  end;
  update public.workouts set status = 'completed', duration_min = 60, finished_at = now() where id = wk_t;
  names := public.update_templates_from_workout(wk_t, false);
  r := r || (case when names = array['Шаблон Б', 'Шаблон Б2'] then 'OK' else 'FAIL' end || '|templates updated: names returned|' || coalesce(array_to_string(names, ','), 'null'));
  select count(*) filter (where e.id = ex_db and ts.reps = 10 and ts.weight_kg = 20), count(*) filter (where e.id = ex_b and ts.duration_sec = 100), count(*)
    into n, m, wa_n from public.template_sets ts join public.template_exercises te on te.id = ts.template_exercise_id
    join public.exercises e on e.id = te.exercise_id where te.template_id = tp_b2;
  r := r || (case when n = 2 and m = 1 and wa_n = 3 then 'OK' else 'FAIL' end || '|other template: both occurrences updated, other exercise kept|' || n || '/' || m || '/' || wa_n);
  select string_agg(concat_ws('x', ts.reps, trim_scale(ts.weight_kg)), ',' order by ts.position) into t
    from public.template_sets ts join public.template_exercises te on te.id = ts.template_exercise_id where te.template_id = tp_b;
  select count(*) into n from public.template_exercises where template_id = tp_b;
  r := r || (case when t = '12x70,6x75' and n = 1 then 'OK' else 'FAIL' end || '|template takes done sets, new exercises not added|' || coalesce(t, 'null') || ' exercises=' || n || '|' || '');
  names := public.update_templates_from_workout(wk_t, true);
  select string_agg(e.name || ':' || (select count(*) from public.template_sets ts where ts.template_exercise_id = te.id), ',' order by te.position) into t
    from public.template_exercises te join public.exercises e on e.id = te.exercise_id where te.template_id = tp_b;
  r := r || (case when t = 'Жим штанги лёжа:2,Жим гантелей сидя:1,Гиперэкстензия:1' and names = array['Шаблон Б'] then 'OK' else 'FAIL' end || '|new exercises appended to template on request|' || coalesce(t, 'null') || ' ' || coalesce(array_to_string(names, ','), 'null'));
  names := public.update_templates_from_workout(wk_t, false);
  r := r || (case when cardinality(names) = 0 then 'OK' else 'FAIL' end || '|repeat update changes nothing|' || coalesce(array_to_string(names, ','), 'null'));
  select trim_scale(x.value)::text into t from public.personal_records() x where x.exercise_id = ex_sys and x.record = 'best_weight';
  r := r || (case when t = '75' then 'OK' else 'FAIL' end || '|unchecked set (5x80) not counted in records|' || coalesce(t, 'null'));
  select string_agg(concat_ws('x', x.v->>'reps', trim_scale((x.v->>'weight_kg')::numeric)), ',' order by x.i) into t
    from public.exercise_history(array[ex_sys], 1) h cross join lateral jsonb_array_elements(h.sets) with ordinality as x(v, i);
  r := r || (case when t = '12x70,6x75' then 'OK' else 'FAIL' end || '|last-time history shows only checked sets|' || coalesce(t, 'null'));
  select concat_ws(',', trim_scale(x.best_weight), trim_scale(x.tonnage)) into t from public.exercise_sessions(ex_db, null) x;
  r := r || (case when t = '20,400' then 'OK' else 'FAIL' end || '|dumbbell tonnage x2, best weight per hand|' || coalesce(t, 'null'));
  select concat_ws(',', trim_scale(a.tonnage_kg)) into t from public.analytics_summary(now() - interval '7 days', now() + interval '1 day') a;
  r := r || (case when t = '2170' then 'OK' else 'FAIL' end || '|analytics_summary tonnage with dumbbells x2, unchecked 5x80 skipped|' || coalesce(t, 'null'));
  select string_agg(x.record || '=' || trim_scale(x.value), ',' order by x.record) into t from public.personal_records() x where x.exercise_id = ex_hyp;
  r := r || (case when t = 'max_reps=15' then 'OK' else 'FAIL' end || '|hyperextension without weight: only reps record|' || coalesce(t, 'null'));
  select count(*) into n from public.personal_records() x where x.exercise_id = ex_db and x.record = 'best_weight' and x.value = 20 and x.load_per_hand;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|dumbbell record is weight of one dumbbell|' || 'rows=' || n);
  -- Прошедшая тренировка за старую дату шаблоны не меняет
  insert into public.workouts(status, started_at, duration_min, finished_at) values ('completed', now() - interval '10 days', 30, now() - interval '10 days' + interval '30 minutes') returning id into wk_old;
  perform public.save_workout_content(wk_old, jsonb_build_array(jsonb_build_object('exercise_id', ex_sys, 'sets', jsonb_build_array(
    jsonb_build_object('reps', 1, 'weight_kg', 100, 'is_done', true)))));
  names := public.update_templates_from_workout(wk_old, false);
  select string_agg(concat_ws('x', ts.reps, trim_scale(ts.weight_kg)), ',' order by ts.position) into t
    from public.template_sets ts join public.template_exercises te on te.id = ts.template_exercise_id where te.template_id = tp_b and te.exercise_id = ex_sys;
  r := r || (case when cardinality(names) = 0 and t = '12x70,6x75' then 'OK' else 'FAIL' end || '|old past workout does not change templates|' || coalesce(t, 'null'));
  delete from public.workouts where id = wk_old;
  -- Общий рекорд «Бег»: бег и беговая дорожка Б в одной категории, данных А (9999 м) нет
  select id into ex_tm from public.exercises where user_id is null and name = 'Беговая дорожка';
  insert into public.workouts(status, started_at, duration_min, finished_at) values ('completed', now() - interval '5 days', 60, now() - interval '5 days' + interval '1 hour') returning id into wk_run;
  perform public.save_workout_content(wk_run, jsonb_build_array(
    jsonb_build_object('exercise_id', ex_run, 'sets', jsonb_build_array(jsonb_build_object('duration_sec', 1500, 'distance_m', 5500, 'is_done', true))),
    jsonb_build_object('exercise_id', ex_tm, 'sets', jsonb_build_array(jsonb_build_object('duration_sec', 2000, 'distance_m', 6000, 'is_done', true),
      jsonb_build_object('duration_sec', 4000, 'distance_m', 8000)))));
  select count(*), max(x.exercise_name), max(trim_scale(x.value))::text, max(x.group_name) into n, t, j_t, j_g
    from public.personal_records() x where x.group_key = 'group:Бег' and x.record = 'max_distance';
  r := r || (case when n = 1 and t = 'Беговая дорожка' and j_t = '6000' and j_g = 'Бег' then 'OK' else 'FAIL' end || '|run records grouped, own checked data only|' || n || ' ' || coalesce(t, 'null') || ' ' || coalesce(j_t, 'null'));
  select count(*) into n from public.personal_records() x where x.exercise_id in (ex_run, ex_tm) and x.group_key <> 'group:Бег';
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|no separate run or treadmill categories|rows=' || n);
  delete from public.workouts where id = wk_run;
  begin
    update public.exercises set record_group = 'Сила' where user_id is null and name = 'Жим штанги лёжа';
    r := r || 'FAIL|B cannot change record_group of system exercise|updated'::text;
  exception when others then r := r || ('OK|B cannot change record_group of system exercise|' || sqlerrm); end;
  begin
    update public.exercises set record_group = 'Моё' where id = ex_own;
    r := r || 'FAIL|B cannot change record_group via client|updated'::text;
  exception when others then r := r || ('OK|B cannot change record_group via client|' || sqlerrm); end;
  insert into public.body_measurements(forearm_cm) values (29);
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can add own forearm measurement|rows=' || n);
  select count(*) into n from public.body_measurements where forearm_cm is not null;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B sees only own forearm measurement|' || 'rows=' || n);
  insert into public.goals(type, measurement_field, target_value) values ('measurement', 'forearm_cm', 32);
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can set forearm goal|rows=' || n);
  select trim_scale(g.value)::text into t from public.goal_values(jsonb_build_array(jsonb_build_object('key', 'f', 'type', 'measurement', 'measurement_field', 'forearm_cm'))) g;
  r := r || (case when t = '29' then 'OK' else 'FAIL' end || '|goal_values reads own forearm|' || coalesce(t, 'null'));
  -- ИИ-разбор: Б видит только свой разбор, писать разборы не может никто из клиентов
  select count(*), count(*) filter (where user_id = ub) into n, m from public.weekly_reviews;
  r := r || (case when n = 1 and m = 1 then 'OK' else 'FAIL' end || '|B sees only own weekly reviews|' || n || '/' || m);
  select count(*) into n from public.weekly_reviews where id = rv_a;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot read A review|rows=' || n);
  begin
    insert into public.weekly_reviews(user_id, week_start, status) values (ub, date '2026-02-02', 'ok');
    r := r || 'FAIL|client cannot insert own review|inserted'::text;
  exception when others then r := r || ('OK|client cannot insert own review|' || sqlerrm); end;
  begin
    insert into public.weekly_reviews(user_id, week_start, status) values (ua, date '2026-02-02', 'ok');
    r := r || 'FAIL|client cannot insert review for A|inserted'::text;
  exception when others then r := r || ('OK|client cannot insert review for A|' || sqlerrm); end;
  begin
    update public.weekly_reviews set content = '{"summary":"hack"}' where id = rv_b;
    r := r || 'FAIL|client cannot change own review|updated'::text;
  exception when others then r := r || ('OK|client cannot change own review|' || sqlerrm); end;
  begin
    update public.weekly_reviews set status = 'error' where id = rv_a;
    get diagnostics n = row_count;
    r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot change A review|rows=' || n);
  exception when others then r := r || ('OK|B cannot change A review|' || sqlerrm); end;
  begin
    delete from public.weekly_reviews where id in (rv_a, rv_b);
    get diagnostics n = row_count;
    r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|client cannot delete reviews|rows=' || n);
  exception when others then r := r || ('OK|client cannot delete reviews|' || sqlerrm); end;
  update public.user_settings set ai_review_enabled = true where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|B can turn on own AI review|rows=' || n);
  update public.user_settings set ai_review_enabled = true where user_id = ua;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|B cannot turn on AI review for A|rows=' || n);
  begin
    perform public.weekly_review_stats(ua, current_date - 14);
    r := r || 'FAIL|client cannot call weekly_review_stats|called'::text;
  exception when others then r := r || ('OK|client cannot call weekly_review_stats|' || sqlerrm); end;
  begin
    perform public.weekly_review_claim(ub, date '2026-02-02');
    r := r || 'FAIL|client cannot call weekly_review_claim|called'::text;
  exception when others then r := r || ('OK|client cannot call weekly_review_claim|' || sqlerrm); end;
  begin
    perform public.weekly_review_check_secret('x');
    r := r || 'FAIL|client cannot call weekly_review_check_secret|called'::text;
  exception when others then r := r || ('OK|client cannot call weekly_review_check_secret|' || sqlerrm); end;
  begin
    perform public.weekly_review_week(ub);
    r := r || 'FAIL|client cannot call weekly_review_week|called'::text;
  exception when others then r := r || ('OK|client cannot call weekly_review_week|' || sqlerrm); end;
  begin
    perform private.weekly_review_dispatch();
    r := r || 'FAIL|client cannot start review dispatch|called'::text;
  exception when others then r := r || ('OK|client cannot start review dispatch|' || sqlerrm); end;
  execute 'reset role';

  -- ===== Админ А =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.admin_list_users();
  r := r || (case when n = total_users then 'OK' else 'FAIL' end || '|admin lists users (account data only)|rows=' || n || ' of ' || total_users);
  select count(*) into n from public.profiles where id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B profile directly|rows=' || n);
  select count(*) into n from public.user_settings where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B settings|rows=' || n);
  select count(*) into n from public.weight_entries where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B weights|rows=' || n);
  select count(*), count(*) filter (where user_id = ub) into n, m from public.exercise_favorites;
  r := r || (case when n = 2 and m = 0 then 'OK' else 'FAIL' end || '|admin sees only own favorites|rows=' || n || ' of B=' || m);
  update public.user_settings set rest_seconds = 45 where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot change B rest settings|rows=' || n);
  update public.workout_sets set incline_pct = 1 where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot change B incline|rows=' || n);
  update public.exercises set supports_incline = false where user_id is null;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot change supports_incline of system exercise|rows=' || n);
  select count(*) into n from public.template_sets where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B template sets|rows=' || n);
  update public.template_sets set reps = 1 where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot change B template sets|rows=' || n);
  update public.exercises set load_per_hand = false where user_id is null;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot change dumbbell flags of system exercises|rows=' || n);
  select count(*) into n from public.body_measurements where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B forearm|rows=' || n);
  select count(*) into n from public.body_measurements where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B measurements|rows=' || n);
  j := public.create_invitation(null, 'test', 7);
  r := r || (case when length(j->>'token') = 48 then 'OK' else 'FAIL' end || '|admin creates invitation|token len=' || length(j->>'token'));
  perform public.revoke_invitation((j->>'id')::uuid);
  r := r || 'OK|admin revokes unused invitation|'::text;
  begin
    perform public.revoke_invitation((j->>'id')::uuid);
    r := r || 'FAIL|revoked invite cannot be revoked twice|done'::text;
  exception when others then r := r || ('OK|revoked invite cannot be revoked twice|' || sqlerrm); end;
  begin
    perform public.admin_set_user_blocked(ua, true);
    r := r || 'FAIL|admin cannot block self|done'::text;
  exception when others then
    r := r || (case when sqlerrm = 'CANNOT_CHANGE_SELF' then 'OK' else 'FAIL' end || '|admin cannot block self|' || sqlerrm);
  end;
  begin
    perform private.create_owner_invitation();
    r := r || 'FAIL|admin cannot call owner bootstrap via API role|done'::text;
  exception when others then r := r || ('OK|admin cannot call owner bootstrap via API role|' || sqlerrm); end;
  perform public.admin_set_user_blocked(ub, true);
  r := r || 'OK|admin blocks B|'::text;
  select count(*) into n from public.workouts where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B workouts|rows=' || n);
  select count(*) into n from public.exercises where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B exercises|rows=' || n);
  select (select count(*) from public.workout_sets where user_id = ub) + (select count(*) from public.workout_templates where user_id = ub) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B sets and templates|rows=' || n);
  select count(*) into n from public.goals where user_id = ub;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin cannot read B goals|rows=' || n);
  select string_agg(coalesce(trim_scale(g.value)::text, 'null'), ',' order by g.key) into t from public.goal_values(jsonb_build_array(
    jsonb_build_object('key', '1', 'type', 'body_weight'),
    jsonb_build_object('key', '2', 'type', 'cardio', 'exercise_id', ex_b),
    jsonb_build_object('key', '3', 'type', 'measurement', 'measurement_field', 'waist_cm'))) g;
  r := r || (case when t = '80,null,85' then 'OK' else 'FAIL' end || '|A goal_values: own weight, nothing of B|' || coalesce(t, 'null'));
  select concat_ws(',', a.workouts, a.duration_min, trim_scale(a.tonnage_kg), trim_scale(a.distance_m), coalesce(trim_scale(a.weight_last)::text, 'null'))
    into t from public.analytics_summary(now() - interval '7 days', now() + interval '1 day') a;
  r := r || (case when t = '1,60,480,0,80' then 'OK' else 'FAIL' end || '|admin analytics_summary: own data only|' || coalesce(t, 'null'));
  select count(*) into n from public.personal_records() x where x.workout_id = wk_b or x.exercise_id = ex_b;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin personal_records: nothing of B|rows=' || n);
  select count(*) into n from public.exercise_sessions(ex_b, null);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|admin exercise_sessions: nothing of B|rows=' || n);
  execute 'reset role';

  select (banned_until > now() + interval '50 years') into ok from auth.users where id = ub;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|blocked B is banned in Auth|' || coalesce(ok::text,'null'));

  select count(*) into n from public.user_settings where user_id = ua and rest_seconds = 120 and keep_awake;
  select count(*) into m from public.workout_sets where id = st_i and incline_pct = 4;
  r := r || (case when n = 1 and m = 1 then 'OK' else 'FAIL' end || '|A rest settings and incline unchanged after B attempts|' || n || '/' || m);
  select count(*) into n from public.exercises where user_id is null and supports_incline;
  r := r || (case when n = 3 then 'OK' else 'FAIL' end || '|system incline flags unchanged|count=' || n);

  select count(*) into n from public.template_sets where user_id = ua and id = ts_a and reps = 8 and weight_kg = 60;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|A template set unchanged after B attempts|' || 'rows=' || n);
  select string_agg(concat_ws('x', ts.reps, trim_scale(ts.weight_kg)), ',') into t from public.template_sets ts where ts.template_exercise_id = te_a2;
  r := r || (case when t = '3x33' then 'OK' else 'FAIL' end || '|B workout did not change A template with same exercise|' || coalesce(t, 'null'));
  select count(*) into n from public.exercises where user_id is null and record_group is not null;
  r := r || (case when n = 2 then 'OK' else 'FAIL' end || '|system record groups unchanged|count=' || n);
  select count(*) filter (where load_per_hand), count(*) filter (where reps_per_side) into n, m from public.exercises where user_id is null;
  r := r || (case when n = 10 and m = 2 then 'OK' else 'FAIL' end || '|system dumbbell flags unchanged|' || n || '/' || m);

  select count(*) into n from public.user_settings where user_id = ua and not ai_review_enabled;
  select count(*) into m from public.weekly_reviews where id = rv_a and status = 'ok' and content->>'summary' = 'A';
  r := r || (case when n = 1 and m = 1 then 'OK' else 'FAIL' end || '|A review and AI setting unchanged after B attempts|' || n || '/' || m);

  -- ===== Б после блокировки =====
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.profiles;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no personal data|rows=' || n);
  select count(*) into n from public.user_roles where is_blocked;
  r := r || (case when n = 1 then 'OK' else 'FAIL' end || '|blocked B can see own blocked status|rows=' || n);
  update public.profiles set display_name = 'x' where id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot write|rows=' || n);
  update public.user_settings set rest_seconds = 45 where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot change rest settings|rows=' || n);
  update public.workout_sets set incline_pct = 1 where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot change incline|rows=' || n);
  select count(*) into n from public.template_sets;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot read own template sets|rows=' || n);
  delete from public.template_sets where user_id = ub;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot delete own template sets|rows=' || n);
  begin
    perform public.update_templates_from_workout(wk_t, true);
    r := r || 'FAIL|blocked B cannot update template from workout|accepted'::text;
  exception when others then
    r := r || (case when sqlerrm = 'NOT_FOUND' then 'OK' else 'FAIL' end || '|blocked B cannot update template from workout|' || sqlerrm);
  end;
  select count(*) into n from public.exercise_favorites;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no favorites|rows=' || n);
  begin
    insert into public.exercise_favorites(exercise_id) values (ex_a);
    r := r || 'FAIL|blocked B cannot add favorite|inserted'::text;
  exception when others then r := r || ('OK|blocked B cannot add favorite|' || sqlerrm); end;
  delete from public.exercise_favorites where exercise_id = ex_sys;
  get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B cannot delete favorites|rows=' || n);
  select count(*) into n from public.weight_entries;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own weights|rows=' || n);
  select count(*) into n from public.body_measurements;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own measurements|rows=' || n);
  begin
    insert into public.weight_entries(weight_kg) values (70);
    r := r || 'FAIL|blocked B cannot add weight|inserted'::text;
  exception when others then r := r || ('OK|blocked B cannot add weight|' || sqlerrm); end;
  select (select count(*) from public.workouts) + (select count(*) from public.workout_sets)
       + (select count(*) from public.workout_templates) + (select count(*) from public.workout_exercises)
       + (select count(*) from public.template_exercises) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own workouts|rows=' || n);
  select count(*) into n from public.exercises;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no exercises (even system)|rows=' || n);
  select count(*) into n from public.goals;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own goals|rows=' || n);
  begin
    insert into public.goals(type, title, target_value) values ('body_weight', 'Вес', 70);
    r := r || 'FAIL|blocked B cannot add goal|inserted'::text;
  exception when others then r := r || ('OK|blocked B cannot add goal|' || sqlerrm); end;
  select count(*) into n from public.goal_values(jsonb_build_array(jsonb_build_object('key', '1', 'type', 'cardio', 'exercise_id', ex_b))) g where g.value is not null;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B goal_values returns nothing|rows=' || n);
  select concat_ws(',', a.workouts, trim_scale(a.tonnage_kg), trim_scale(a.distance_m), coalesce(a.weight_last::text, 'null')) into t
    from public.analytics_summary(now() - interval '7 days', now() + interval '1 day') a;
  r := r || (case when t = '0,0,0,null' then 'OK' else 'FAIL' end || '|blocked B analytics_summary is empty|' || coalesce(t, 'null'));
  select (select count(*) from public.personal_records()) + (select count(*) from public.analytics_exercises())
       + (select count(*) from public.exercise_sessions(ex_sys, null)) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B records/exercises/sessions are empty|rows=' || n);
  begin
    insert into public.workouts(status, planned_date) values ('planned', current_date);
    r := r || 'FAIL|blocked B cannot add workout|inserted'::text;
  exception when others then r := r || ('OK|blocked B cannot add workout|' || sqlerrm); end;
  select count(*) into n from public.weekly_reviews;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no weekly reviews|rows=' || n);
  execute 'reset role';

  -- ===== Аноним =====
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    perform count(*) from public.profiles;
    r := r || 'FAIL|anon cannot read profiles|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read profiles|' || sqlerrm); end;
  begin
    perform count(*) from public.exercise_favorites;
    r := r || 'FAIL|anon cannot read favorites|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read favorites|' || sqlerrm); end;
  begin
    perform count(*) from public.template_sets;
    r := r || 'FAIL|anon cannot read template sets|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read template sets|' || sqlerrm); end;
  begin
    perform public.update_templates_from_workout(gen_random_uuid(), true);
    r := r || 'FAIL|anon cannot call update_templates_from_workout|called'::text;
  exception when others then r := r || ('OK|anon cannot call update_templates_from_workout|' || sqlerrm); end;
  begin
    perform count(*) from public.weight_entries;
    r := r || 'FAIL|anon cannot read weights|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read weights|' || sqlerrm); end;
  begin
    perform count(*) from public.body_measurements;
    r := r || 'FAIL|anon cannot read measurements|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read measurements|' || sqlerrm); end;
  j := public.check_invitation(tok_b);
  r := r || (case when j->>'status' = 'used' then 'OK' else 'FAIL' end || '|anon check_invitation(used) = used|' || (j->>'status'));
  j := public.check_invitation(tok_d);
  r := r || (case when j->>'status' = 'valid' then 'OK' else 'FAIL' end || '|anon check_invitation(valid) = valid|' || (j->>'status'));
  j := public.check_invitation('deadbeef');
  r := r || (case when j->>'status' = 'invalid' then 'OK' else 'FAIL' end || '|anon check_invitation(garbage) = invalid|' || (j->>'status'));
  begin
    perform public.create_invitation(null, null, 7);
    r := r || 'FAIL|anon cannot create invitations|created'::text;
  exception when others then r := r || ('OK|anon cannot create invitations|' || sqlerrm); end;
  begin
    perform count(*) from public.exercises;
    r := r || 'FAIL|anon cannot read exercises|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read exercises|' || sqlerrm); end;
  begin
    perform count(*) from public.workouts;
    r := r || 'FAIL|anon cannot read workouts|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read workouts|' || sqlerrm); end;
  begin
    perform count(*) from public.workout_sets;
    r := r || 'FAIL|anon cannot read sets|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read sets|' || sqlerrm); end;
  begin
    perform count(*) from public.workout_templates;
    r := r || 'FAIL|anon cannot read templates|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read templates|' || sqlerrm); end;
  begin
    perform count(*) from public.goals;
    r := r || 'FAIL|anon cannot read goals|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read goals|' || sqlerrm); end;
  begin
    perform count(*) from public.goal_values('[]'::jsonb);
    r := r || 'FAIL|anon cannot call goal_values|called'::text;
  exception when others then r := r || ('OK|anon cannot call goal_values|' || sqlerrm); end;
  begin
    perform count(*) from public.analytics_summary(now() - interval '1 year', now());
    r := r || 'FAIL|anon cannot call analytics_summary|called'::text;
  exception when others then r := r || ('OK|anon cannot call analytics_summary|' || sqlerrm); end;
  begin
    perform count(*) from public.personal_records();
    r := r || 'FAIL|anon cannot call personal_records|called'::text;
  exception when others then r := r || ('OK|anon cannot call personal_records|' || sqlerrm); end;
  begin
    perform count(*) from public.exercise_sessions(ex_sys, null);
    r := r || 'FAIL|anon cannot call exercise_sessions|called'::text;
  exception when others then r := r || ('OK|anon cannot call exercise_sessions|' || sqlerrm); end;
  begin
    perform count(*) from public.analytics_exercises();
    r := r || 'FAIL|anon cannot call analytics_exercises|called'::text;
  exception when others then r := r || ('OK|anon cannot call analytics_exercises|' || sqlerrm); end;
  begin
    perform public.save_workout_content(wk_a, '[]'::jsonb);
    r := r || 'FAIL|anon cannot call save_workout_content|called'::text;
  exception when others then r := r || ('OK|anon cannot call save_workout_content|' || sqlerrm); end;
  begin
    perform count(*) from public.weekly_reviews;
    r := r || 'FAIL|anon cannot read weekly reviews|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read weekly reviews|' || sqlerrm); end;
  begin
    perform public.weekly_review_check_secret('x');
    r := r || 'FAIL|anon cannot call weekly_review_check_secret|called'::text;
  exception when others then r := r || ('OK|anon cannot call weekly_review_check_secret|' || sqlerrm); end;
  execute 'reset role';

  -- Уборка
  delete from auth.users where email like '%@test.local';
  delete from public.invitations where note = 'test';
  select count(*) into n from public.profiles where id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans personal rows|left=' || n);
  select (select count(*) from public.weight_entries where user_id in (ua, ub))
       + (select count(*) from public.body_measurements where user_id in (ua, ub)) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans weights and measurements|left=' || n);

  select (select count(*) from public.exercises where user_id in (ua, ub))
       + (select count(*) from public.workouts where user_id in (ua, ub))
       + (select count(*) from public.workout_exercises where user_id in (ua, ub))
       + (select count(*) from public.workout_sets where user_id in (ua, ub))
       + (select count(*) from public.workout_templates where user_id in (ua, ub))
       + (select count(*) from public.template_exercises where user_id in (ua, ub)) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans workouts, exercises, templates|left=' || n);
  select count(*) into n from public.goals where user_id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans goals|left=' || n);
  select count(*) into n from public.exercise_favorites where user_id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans favorites|left=' || n);
  select count(*) into n from public.template_sets where user_id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans template sets|left=' || n);
  select count(*) into n from public.weekly_reviews where user_id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans weekly reviews|left=' || n);
  select count(*) into n from public.exercises where user_id is null;
  r := r || (case when n >= 40 then 'OK' else 'FAIL' end || '|system exercises survive user deletion|count=' || n);
  select count(*) into n from public.user_settings
    where dashboard_cards @> '[{"id":"current_weight"}]' or dashboard_cards @> '[{"id":"weight_change"}]';
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|no old weight cards in saved dashboards|rows=' || n);
  insert into t_results(check_name, ok, detail)
  select split_part(x, '|', 2), split_part(x, '|', 1) = 'OK', split_part(x, '|', 3) from unnest(r) as x;
end $$;

select n, ok, check_name, detail from t_results order by n;
