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
  n int; j jsonb; t text; ok boolean;
  total_users int;
  wa uuid; wb uuid; ma uuid; mb uuid;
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
  select measurement_fields = array['chest_cm','waist_cm','hips_cm','shoulders_cm','neck_cm','biceps_cm','thigh_cm','calf_cm','body_fat_pct']::text[]
    into ok from public.user_settings where user_id = ub;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|default measurement_fields = all 9|' || coalesce(ok::text, 'null'));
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
  execute 'reset role';

  select (banned_until > now() + interval '50 years') into ok from auth.users where id = ub;
  r := r || (case when ok then 'OK' else 'FAIL' end || '|blocked B is banned in Auth|' || coalesce(ok::text,'null'));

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
  select count(*) into n from public.weight_entries;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own weights|rows=' || n);
  select count(*) into n from public.body_measurements;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|blocked B sees no own measurements|rows=' || n);
  begin
    insert into public.weight_entries(weight_kg) values (70);
    r := r || 'FAIL|blocked B cannot add weight|inserted'::text;
  exception when others then r := r || ('OK|blocked B cannot add weight|' || sqlerrm); end;
  execute 'reset role';

  -- ===== Аноним =====
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  begin
    perform count(*) from public.profiles;
    r := r || 'FAIL|anon cannot read profiles|read ok'::text;
  exception when others then r := r || ('OK|anon cannot read profiles|' || sqlerrm); end;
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
  execute 'reset role';

  -- Уборка
  delete from auth.users where email like '%@test.local';
  delete from public.invitations where note = 'test';
  select count(*) into n from public.profiles where id in (ua, ub);
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans personal rows|left=' || n);
  select (select count(*) from public.weight_entries where user_id in (ua, ub))
       + (select count(*) from public.body_measurements where user_id in (ua, ub)) into n;
  r := r || (case when n = 0 then 'OK' else 'FAIL' end || '|cascade delete cleans weights and measurements|left=' || n);

  insert into t_results(check_name, ok, detail)
  select split_part(x, '|', 2), split_part(x, '|', 1) = 'OK', split_part(x, '|', 3) from unnest(r) as x;
end $$;

select n, ok, check_name, detail from t_results order by n;
