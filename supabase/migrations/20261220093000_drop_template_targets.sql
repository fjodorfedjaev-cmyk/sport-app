-- =====================================================================
-- Старые цели упражнений шаблона больше не используются: подходы — в template_sets.
-- =====================================================================
alter table public.template_exercises
  drop column target_sets,
  drop column target_reps,
  drop column target_weight_kg,
  drop column target_duration_sec,
  drop column target_distance_m;

-- Индекс по владельцу подходов шаблона (быстрое каскадное удаление аккаунта)
create index template_sets_user_idx on public.template_sets (user_id);
