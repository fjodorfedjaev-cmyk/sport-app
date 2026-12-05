-- =====================================================================
-- Ур. Бога — 3. Аватары (приватное хранилище) и управление аккаунтом
-- =====================================================================

-- ---------------------------------------------------------------------
-- Приватный бакет для аватаров: файл лежит в папке <user_id>/avatar.webp
-- Видеть и менять файлы в своей папке может только сам пользователь.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user())
  );

create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user())
  );

create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- Удаление собственного аккаунта.
-- Удаляет пользователя из auth.users → каскадом удаляются профиль,
-- настройки, роль и (в будущем) все спортивные данные.
-- Файл аватара клиент удаляет заранее через Storage API.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
  end if;

  if exists (select 1 from public.user_roles where user_id = v_uid and role = 'admin')
     and not exists (select 1 from public.user_roles where role = 'admin' and user_id <> v_uid and not is_blocked) then
    raise exception 'LAST_ADMIN' using errcode = 'P0001';
  end if;

  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
