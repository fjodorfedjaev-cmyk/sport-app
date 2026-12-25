-- Старая функция обновления одного шаблона больше не используется приложением
-- (её заменила update_templates_from_workout). Удаляется после выкладки нового приложения.
drop function if exists public.update_template_from_workout(uuid, boolean);
