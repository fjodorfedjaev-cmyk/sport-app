-- Главная: карточки «Текущий вес» (current_weight) и «Изменение веса» (weight_change)
-- объединены в одну «Вес» (weight). В сохранённых настройках ставим её на место первой из старых;
-- видима, если была видима хотя бы одна. Остальные карточки, их порядок и видимость не меняются.

update public.user_settings us
set dashboard_cards = (
  with items as (
    select c.item, c.pos, coalesce(c.item ->> 'id', '') in ('current_weight', 'weight_change', 'weight') as is_weight
    from jsonb_array_elements(us.dashboard_cards) with ordinality as c(item, pos)
  ), merged as (
    select item, pos from items where not is_weight
    union all
    select jsonb_build_object('id', 'weight', 'visible', bool_or((item ->> 'visible') is distinct from 'false')), min(pos)
    from items where is_weight
  )
  select jsonb_agg(item order by pos) from merged
)
where us.dashboard_cards @> '[{"id": "current_weight"}]'::jsonb
   or us.dashboard_cards @> '[{"id": "weight_change"}]'::jsonb;

comment on column public.user_settings.dashboard_cards is
  'Порядок и видимость карточек главной: [{"id":"weight","visible":true}, ...]. Реестр карточек — src/features/dashboard/cards.tsx';
