-- =====================================================================
-- Этап 5, правка целей: автоматическое название.
-- title = null  → название собирается в приложении на лету в текущих единицах
--                 пользователя («Жим штанги лёжа 137,8 lb × 8» после смены кг → lb).
-- title = текст → своё название, введённое вручную.
-- Существующие цели, у которых название совпадает с автоматическим
-- (в единицах из настроек владельца), переводятся на title = null.
-- =====================================================================

alter table public.goals alter column title drop not null;
-- check (char_length(title) between 1 and 80) для null выполняется — менять не нужно.

-- Временные помощники для перевода существующих названий (удаляются в конце миграции).
create function private.tmp_ru_num(v numeric, digits int)
returns text language sql immutable set search_path = '' as $$
  select replace(trim_scale(round(v, digits))::text, '.', ',')
$$;

create function private.tmp_ru_plural(n numeric, one text, few text, many text)
returns text language sql immutable set search_path = '' as $$
  select case
    when n % 1 <> 0 then few
    when n % 10 = 1 and n % 100 <> 11 then one
    when n % 10 between 2 and 4 and (n % 100 < 10 or n % 100 >= 20) then few
    else many end
$$;

create function private.tmp_goal_auto_title(g public.goals, ex_name text, wu text, du text, lu text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  w text; d text; target text; t text; h int; m int; s int; field_label text; is_pct boolean;
begin
  -- Вес: как formatWeight (до 0,1 в единицах пользователя)
  w := case when wu = 'lb' then private.tmp_ru_num(g.target_value / 0.45359237, 1) || ' lb'
            else private.tmp_ru_num(g.target_value, 1) || ' кг' end;
  -- Дистанция: как formatDistance (до 0,01)
  d := case when du = 'mi' then private.tmp_ru_num(g.target_value / 1000 / 1.609344, 2) || ' mi'
            else private.tmp_ru_num(g.target_value / 1000, 2) || ' км' end;

  if g.type = 'body_weight' then
    t := 'Вес ' || w;
  elsif g.type = 'exercise_weight' then
    t := coalesce(ex_name, 'Упражнение') || ' ' || w
         || case when g.target_reps > 1 then ' × ' || g.target_reps else '' end;
  elsif g.type = 'exercise_reps' then
    t := coalesce(ex_name, 'Упражнение') || ' ' || private.tmp_ru_num(g.target_value, 0) || ' повт.';
  elsif g.type = 'cardio' then
    target := d;
    if g.target_duration_sec is not null then
      h := g.target_duration_sec / 3600; m := (g.target_duration_sec % 3600) / 60; s := g.target_duration_sec % 60;
      target := target || ' быстрее ' || h || ':' || lpad(m::text, 2, '0') || ':' || lpad(s::text, 2, '0');
    end if;
    t := coalesce(ex_name, 'Упражнение') || ' ' || target;
  elsif g.type = 'frequency' then
    t := trim_scale(g.target_value)::text || ' '
         || private.tmp_ru_plural(g.target_value, 'тренировка', 'тренировки', 'тренировок')
         || ' в неделю · ' || coalesce(g.target_weeks, 1) || ' нед. подряд';
  elsif g.type = 'measurement' then
    field_label := case g.measurement_field
      when 'chest_cm' then 'Грудь' when 'waist_cm' then 'Талия' when 'hips_cm' then 'Бёдра'
      when 'shoulders_cm' then 'Плечи' when 'neck_cm' then 'Шея' when 'biceps_cm' then 'Бицепс'
      when 'thigh_cm' then 'Бедро (одно)' when 'calf_cm' then 'Икра' when 'body_fat_pct' then 'Процент жира'
      else 'Грудь' end;
    is_pct := g.measurement_field = 'body_fat_pct';
    t := field_label || ' ' || case
      when is_pct then private.tmp_ru_num(g.target_value, 1) || ' %'
      when lu = 'in' then private.tmp_ru_num(g.target_value / 2.54, 1) || ' in'
      else private.tmp_ru_num(g.target_value, 1) || ' см' end;
  end if;
  if char_length(t) > 80 then t := left(t, 79) || '…'; end if;
  return t;
end;
$$;

update public.goals g
set title = null
from public.user_settings s
where s.user_id = g.user_id
  and g.title is not null
  and g.title = private.tmp_goal_auto_title(
        g,
        (select e.name from public.exercises e where e.id = g.exercise_id),
        s.weight_unit::text, s.distance_unit::text, s.length_unit::text);

drop function private.tmp_goal_auto_title(public.goals, text, text, text, text);
drop function private.tmp_ru_plural(numeric, text, text, text);
drop function private.tmp_ru_num(numeric, int);
