-- Индексы для внешних ключей (рекомендация advisors): ускоряют каскадное
-- удаление пользователя и обнуление ссылки при удалении шаблона.
create index workout_exercises_user_idx on public.workout_exercises (user_id);
create index workout_sets_user_idx on public.workout_sets (user_id);
create index template_exercises_user_idx on public.template_exercises (user_id);
drop index public.workouts_template_idx;
create index workouts_template_user_idx on public.workouts (template_id, user_id);
