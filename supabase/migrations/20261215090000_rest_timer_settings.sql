-- =====================================================================
-- Настройки тренировки: таймер отдыха и экран.
-- Колонки в user_settings: политики «только своя строка» уже действуют,
-- обновление разрешается только перечисленным колонкам.
-- =====================================================================
alter table public.user_settings
  add column rest_seconds    integer not null default 90,
  add column rest_auto_start boolean not null default true,
  add column rest_vibrate    boolean not null default true,
  add column rest_sound      boolean not null default true,
  add column keep_awake      boolean not null default true,
  add constraint user_settings_rest_seconds_range check (rest_seconds between 15 and 600);

comment on column public.user_settings.rest_seconds is 'Отдых между подходами по умолчанию, секунды.';
comment on column public.user_settings.rest_auto_start is 'Запускать отдых автоматически после отметки «сделано».';
comment on column public.user_settings.keep_awake is 'Не гасить экран во время тренировки.';

grant update (rest_seconds, rest_auto_start, rest_vibrate, rest_sound, keep_awake)
  on table public.user_settings to authenticated;
