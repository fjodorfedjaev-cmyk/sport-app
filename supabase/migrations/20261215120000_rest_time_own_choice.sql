-- =====================================================================
-- Отдых: время выбирает сам пользователь (null — ещё не выбрано),
-- звук убран совсем.
-- =====================================================================
alter table public.user_settings
  alter column rest_seconds drop not null,
  alter column rest_seconds drop default,
  drop column rest_sound;

-- 90 секунд подставлялись автоматически, никто их не выбирал
update public.user_settings set rest_seconds = null where rest_seconds = 90;

comment on column public.user_settings.rest_seconds is 'Отдых между подходами, секунды. null — пользователь ещё не выбрал.';
