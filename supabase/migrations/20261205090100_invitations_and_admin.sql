-- =====================================================================
-- Ур. Бога — 2. Приглашения, регистрация только по приглашению, админ-функции
-- =====================================================================
-- Как это работает:
--   1. Админ вызывает create_invitation() → получает одноразовый токен (показывается один раз).
--      В базе хранится только SHA-256 хеш токена.
--   2. Новый человек открывает ссылку /invite/<токен>, вводит имя, почту и пароль.
--   3. Supabase Auth создаёт строку в auth.users → срабатывает триггер handle_new_user():
--      проверяет токен, гасит приглашение и создаёт профиль, настройки и роль.
--      Без действительного токена триггер выбрасывает ошибку и аккаунт НЕ создаётся.
--      Так публичная регистрация закрыта на уровне базы, а не кнопками в интерфейсе.

-- ---------------------------------------------------------------------
-- Таблица приглашений
-- ---------------------------------------------------------------------
create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null unique,
  email       text check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  role        public.app_role not null default 'user',
  note        text check (note is null or char_length(note) <= 100),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '7 days'),
  used_at     timestamptz,
  used_by     uuid references auth.users (id) on delete set null,
  revoked_at  timestamptz,
  constraint invitations_used_or_revoked check (not (used_at is not null and revoked_at is not null))
);
create index invitations_created_at_idx on public.invitations (created_at desc);
create index invitations_created_by_idx on public.invitations (created_by);
create index invitations_used_by_idx    on public.invitations (used_by);

-- Доступ к таблице только через функции ниже. Прямой доступ клиенту закрыт.
alter table public.invitations enable row level security;
revoke all on table public.invitations from anon, authenticated;

create or replace function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;
revoke all on function private.hash_token(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Триггер регистрации
-- ---------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := nullif(new.raw_user_meta_data ->> 'invite_token', '');
  v_name  text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  v_tz    text := coalesce(nullif(new.raw_user_meta_data ->> 'timezone', ''), 'Europe/Tallinn');
  v_inv   public.invitations%rowtype;
begin
  if v_token is null then
    raise exception 'INVITE_REQUIRED' using errcode = 'P0001';
  end if;

  -- Блокируем строку приглашения, чтобы одну ссылку нельзя было использовать дважды одновременно
  select * into v_inv
    from public.invitations
   where token_hash = private.hash_token(v_token)
   for update;

  if not found
     or v_inv.used_at is not null
     or v_inv.revoked_at is not null
     or v_inv.expires_at <= now() then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  if v_inv.email is not null and lower(v_inv.email) <> lower(new.email) then
    raise exception 'INVITE_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;

  if char_length(v_name) not between 1 and 40 then
    v_name := left(split_part(new.email, '@', 1), 40);
  end if;

  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    v_tz := 'Europe/Tallinn';
  end if;

  update public.invitations set used_at = now(), used_by = new.id where id = v_inv.id;
  insert into public.user_roles (user_id, role) values (new.id, v_inv.role);
  insert into public.profiles (id, display_name, timezone) values (new.id, v_name, v_tz);
  insert into public.user_settings (user_id) values (new.id);

  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------
-- Первый аккаунт владельца (без публичной регистрации)
-- ---------------------------------------------------------------------
-- Вызывается ТОЛЬКО из SQL-редактора Supabase (роль postgres):
--   select private.create_owner_invitation();
-- Работает, только пока в системе нет ни одного администратора.
create or replace function private.create_owner_invitation(p_email text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  if exists (select 1 from public.user_roles where role = 'admin') then
    raise exception 'OWNER_ALREADY_EXISTS' using errcode = 'P0001';
  end if;

  update public.invitations
     set revoked_at = now()
   where role = 'admin' and used_at is null and revoked_at is null;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invitations (token_hash, email, role, note, expires_at)
  values (private.hash_token(v_token), nullif(lower(btrim(p_email)), ''), 'admin', 'Владелец', now() + interval '3 days');

  return v_token;
end;
$$;
revoke all on function private.create_owner_invitation(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Публичная проверка ссылки-приглашения (для страницы регистрации)
-- ---------------------------------------------------------------------
create or replace function public.check_invitation(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv public.invitations%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_inv from public.invitations where token_hash = private.hash_token(p_token);

  if not found then
    return jsonb_build_object('status', 'invalid');
  elsif v_inv.revoked_at is not null then
    return jsonb_build_object('status', 'revoked');
  elsif v_inv.used_at is not null then
    return jsonb_build_object('status', 'used');
  elsif v_inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;

  return jsonb_build_object('status', 'valid', 'email', v_inv.email, 'expires_at', v_inv.expires_at);
end;
$$;
revoke all on function public.check_invitation(text) from public;
grant execute on function public.check_invitation(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Функции администратора (каждая сама проверяет роль в базе)
-- ---------------------------------------------------------------------
create or replace function public.create_invitation(
  p_email text default null,
  p_note  text default null,
  p_days  integer default 7
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(p_email)), '');
  v_note  text := nullif(btrim(p_note), '');
  v_token text;
  v_id    uuid;
  v_exp   timestamptz;
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'INVALID_DAYS' using errcode = '22023';
  end if;
  if v_email is not null and exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'EMAIL_TAKEN' using errcode = '23505';
  end if;
  if (select count(*) from public.invitations
       where used_at is null and revoked_at is null and expires_at > now()) >= 20 then
    raise exception 'TOO_MANY_ACTIVE_INVITES' using errcode = '54000';
  end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');

  insert into public.invitations (token_hash, email, role, note, created_by, expires_at)
  values (private.hash_token(v_token), v_email, 'user', v_note, auth.uid(), now() + make_interval(days => p_days))
  returning id, expires_at into v_id, v_exp;

  return jsonb_build_object('id', v_id, 'token', v_token, 'expires_at', v_exp);
end;
$$;

create or replace function public.revoke_invitation(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  update public.invitations
     set revoked_at = now()
   where id = p_id and used_at is null and revoked_at is null;

  if not found then
    raise exception 'INVITE_NOT_REVOCABLE' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.admin_list_invitations()
returns table (
  id          uuid,
  email       text,
  note        text,
  status      text,
  created_at  timestamptz,
  expires_at  timestamptz,
  used_at     timestamptz,
  used_by_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  select i.id, i.email, i.note,
         case
           when i.revoked_at is not null then 'revoked'
           when i.used_at    is not null then 'used'
           when i.expires_at <= now()    then 'expired'
           else 'active'
         end,
         i.created_at, i.expires_at, i.used_at, p.display_name
    from public.invitations i
    left join public.profiles p on p.id = i.used_by
   where i.role = 'user'
   order by i.created_at desc
   limit 200;
end;
$$;

-- Список пользователей для админки: только данные аккаунта.
-- Никаких тренировок, веса, замеров и целей — их админка не видит.
create or replace function public.admin_list_users()
returns table (
  user_id          uuid,
  email            text,
  display_name     text,
  role             public.app_role,
  is_blocked       boolean,
  created_at       timestamptz,
  last_sign_in_at  timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  select u.id, u.email::text, p.display_name, r.role, r.is_blocked, u.created_at, u.last_sign_in_at
    from auth.users u
    join public.user_roles r on r.user_id = u.id
    left join public.profiles p on p.id = u.id
   order by u.created_at;
end;
$$;

create or replace function public.admin_set_user_blocked(p_user_id uuid, p_blocked boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'CANNOT_CHANGE_SELF' using errcode = '22023';
  end if;
  if p_blocked is null then
    raise exception 'INVALID_VALUE' using errcode = '22023';
  end if;

  update public.user_roles
     set is_blocked = p_blocked,
         blocked_at = case when p_blocked then now() else null end
   where user_id = p_user_id;
  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Блокируем и на уровне Auth: нельзя войти и обновить токен.
  update auth.users
     set banned_until = case when p_blocked then now() + interval '100 years' else null end
   where id = p_user_id;

  -- Завершаем все активные сессии заблокированного.
  if p_blocked then
    delete from auth.sessions where user_id = p_user_id;
  end if;
end;
$$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.app_role)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'CANNOT_CHANGE_SELF' using errcode = '22023';
  end if;
  if p_role is null then
    raise exception 'INVALID_VALUE' using errcode = '22023';
  end if;

  update public.user_roles set role = p_role where user_id = p_user_id;
  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.user_roles where role = 'admin' and not is_blocked) then
    raise exception 'LAST_ADMIN' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.create_invitation(text, text, integer)         from public, anon;
revoke all on function public.revoke_invitation(uuid)                         from public, anon;
revoke all on function public.admin_list_invitations()                        from public, anon;
revoke all on function public.admin_list_users()                              from public, anon;
revoke all on function public.admin_set_user_blocked(uuid, boolean)           from public, anon;
revoke all on function public.admin_set_user_role(uuid, public.app_role)      from public, anon;

grant execute on function public.create_invitation(text, text, integer)       to authenticated;
grant execute on function public.revoke_invitation(uuid)                       to authenticated;
grant execute on function public.admin_list_invitations()                      to authenticated;
grant execute on function public.admin_list_users()                            to authenticated;
grant execute on function public.admin_set_user_blocked(uuid, boolean)         to authenticated;
grant execute on function public.admin_set_user_role(uuid, public.app_role)    to authenticated;
