# CLAUDE.md — правила проекта «Ур. Бога»

Личный трекер спортивного прогресса для Фёдора и нескольких друзей (приватные аккаунты, вход по приглашению).

## Как общаться с владельцем
- Объясняй простыми словами, по шагам, на русском. Минимум терминов, больше практики.
- Если задаёшь вопросы — каждый отдельным пунктом с полным текстом вопроса.
- **Не переходи к следующему этапу без отдельного указания.**
- В конце каждой задачи — короткий отчёт: что сделано, какие таблицы/миграции, что с безопасностью, нерешённые проблемы. Фёдор вставит его в чат для следующего шага.

## Стек и команды
React 19 + TypeScript + Vite · Supabase (Auth, Postgres, Storage) · GitHub Pages.
```
npm install · npm run dev · npm run build · npm run typecheck
```
Push в `main` → GitHub Actions собирает и выкладывает на https://fjodorfedjaev-cmyk.github.io/sport-app/ (`base: '/sport-app/'`).

Supabase-проект: **ur-boga**, id `zcnlpmklrtpubqfqhgwz`, регион eu-north-1, URL https://zcnlpmklrtpubqfqhgwz.supabase.co

## Архитектура (соблюдать)
- Слои: **интерфейс → `src/services/` → Supabase**. Страницы не обращаются к базе напрямую.
- Маршруты — только в `src/app/routes.tsx` (поле `access`: guest/public/auth/admin). Свой роутер: `src/app/router.tsx`.
- Пять вкладок — `src/app/navigation.ts`. Разделы с подвкладками — через `SectionTabsPage` (`components/layout/SectionTabs.tsx`): когда вкладка готова, передать ей `component`.
- Карточки главной — независимые компоненты в реестре `src/features/dashboard/cards.tsx`; порядок/видимость — `user_settings.dashboard_cards`.
- UI только из `src/components/ui` (Button, Card, поля, Modal, EmptyState, Badge…). Цвета/размеры только из `src/styles/tokens.css`.
- Ошибки — через `toAppError()` (`src/lib/errors.ts`), тексты на русском.
- В базе всегда метрические единицы; пересчёт в выбранные пользователем — `src/lib/units.ts`. При правке записи неизменённое поле не пересчитывать туда-обратно, а сохранять исходное значение.
- Даты, «сегодня/вчера», время и поле `datetime-local` — только через `src/lib/dates.ts` с часовым поясом **из профиля** (`profile.timezone`), формат 24/12 ч — из `settings.time_format`.
- После записи данных сервис вызывает `emitDataChange(тема)` (`src/lib/dataEvents.ts`); экраны и карточки подписываются через `useDataChange`, а не передают колбэки через полприложения.
- Числа из полей ввода — через `parseDecimal()` (`src/lib/format.ts`), запятая допустима.
- Тренировки: содержимое тренировки/шаблона (упражнения и подходы) пишется только одним вызовом `save_workout_content` / `save_template_content` (security invoker, RLS действует), не построчно. Время в базе — секунды, дистанция — метры, вес — кг.
- Старт тренировки — только через `useActiveWorkout().openStart(preset)` (`features/workouts/ActiveWorkoutContext.tsx`): одно окно проверяет, нет ли уже идущей. Идущая тренировка одна (уникальный индекс), её черновик дублируется в localStorage.
- Ссылки на упражнения/шаблоны/тренировки — только на свои или системные (составные FK + триггер `check_exercise_available`). Использованное упражнение не удаляется, только архив.
- Цели: прогресс считается в одном месте — `GoalsProvider` (`features/goals/GoalsContext.tsx`), экраны берут его через `useGoals()`. Текущие значения — одним вызовом `goal_values` (security invoker); регулярность считается на клиенте. В базе цели в метрике: кг, метры, см; для кардио со временем `start_value`/`final_value` — секунды. Метки `start_value`/`reached_at` пишутся только если пустые (`syncGoalMarks`).
- Избранные упражнения — таблица `exercise_favorites` (триггер `check_exercise_available`), в интерфейсе только через `useFavorites()` и `FavoriteStar` (`features/workouts/favorites.tsx`). Архивные среди избранных не показывать.
- Таймер отдыха — только через `useRestTimer()` (`features/workouts/RestTimerContext.tsx`): хранится момент окончания, секунды не прибавлять/не вычитать счётчиком. Время выбирает сам пользователь (`rest_seconds = null` — ещё не выбрал, спросить; значение по умолчанию не подставлять). Звука нет, только вибрация (`src/lib/vibrate.ts`).
- Гантели: `exercises.load_per_hand` — вес одной гантели (подпись «кг/рука» через `weightUnitLabel()`/`formatWeight(…, perHand)`), тоннаж ×2 только в `analytics_summary`/`exercise_sessions`; рекорды и цели — по одной гантели. `reps_per_side` — «на каждую сторону». Подписи подходов — `formatSet/summarizeSets(…, exercise)`. Для `weight_reps` пустой вес = «свой вес».
- Шаблон хранит подходы по отдельности (`template_sets`), правится тем же `WorkoutEditor`. После завершения тренировки (и «Записать прошедшую») шаблоны обновляются только через `update_templates_from_workout` (security invoker, одна транзакция): в ВСЕХ своих шаблонах подходы каждого упражнения с отмеченными подходами заменяются отмеченными, если эта тренировка — самая свежая по этому упражнению; порядок упражнений не меняется, новые упражнения добавляются (`p_add_new`) только в шаблон, с которого начали. Правка завершённой тренировки и отмена шаблоны не меняют.
- Подходы: в записи тренировки и во всех подсчётах (история, «в прошлый раз», аналитика, рекорды, цели, ИИ-разбор) участвуют только `workout_sets.is_done = true`. При завершении идущей тренировки неотмеченные подходы не сохраняются (упражнение без отмеченных — удаляется), перед этим предупреждение; «Записать прошедшую» и правка ставят `is_done = true` всем заполненным. Старые неотмеченные подходы миграцией не чистятся — `toDetail` их просто скрывает.
- Общие рекорды: `exercises.record_group` (текст, у системных «Бег» и «Беговая дорожка» = 'Бег'; клиент не меняет — нет grant). `personal_records` группирует по `group_key`/`group_name`; «Рекорды» и карточка «Последние рекорды» показывают группу одной категорией с названием конкретного упражнения у записи.
- Наклон: `workout_sets.incline_pct` (%, −10…40) — только у кардио (триггер `check_incline`); поле показывать через `showsIncline()` (`features/workouts/draft.ts`), признак упражнения — `exercises.supports_incline`.
- Название цели: `title = null` — автоназвание, собирается на лету в текущих единицах (`goalTitle()` из `features/goals/meta.ts`); текст — своё, введённое вручную. Показывать только через `goalTitle()`.
- Графики — только общий `Chart` из `src/components/ui` (линия/столбики, значения уже в единицах пользователя, ось X — номера дней из `dates.ts`). Аналитика и рекорды считаются в базе функциями `analytics_summary`, `analytics_exercises`, `exercise_sessions`, `personal_records` (security invoker, только завершённые тренировки); экраны берут их через `services/analytics.service.ts`.
- Вес: график — только `WeightChart` (`features/body/WeightChart.tsx`), он сам считает точки из взвешиваний и показывает переключатель «Все / По дням / Среднее» (выбор в localStorage `ur-boga:weight-chart-mode`, по умолчанию «По дням»). Скользящее среднее — `movingAverage()` в `weightStats.ts` (7 дней, с запасом 6 дней до периода). Мини-график — `Chart` с `compact`. Изменение веса «за 7 / 30 дней» — только `weightChange()` (`src/lib/weightChange.ts`): среднее за последние 7 дней минус среднее за дни 7–13 / 30–36 назад, в каждом окне от 2 взвешиваний; показывать через `WeightChangeValue`. На главной одна карточка веса, id `weight` (старые `current_weight`/`weight_change` удалены, не возвращать).
- Масштабирование страницы запрещено: viewport `maximum-scale=1, user-scalable=no`, `touch-action: pan-x pan-y` на html и `manipulation` на body. Шрифт полей ввода — не меньше 16 px.
- ИИ-разбор недели: таблица `weekly_reviews` пишется только Edge Function `weekly-review` (service_role), клиент только читает свои (`services/reviews.service.ts`, `useReviews()`). Цифры считает база (`weekly_review_stats`), модель только пишет текст. Ключ Anthropic — только секрет `ANTHROPIC_API_KEY` в Supabase, никогда в коде, логах и браузере. Модель `claude-sonnet-5-5`, короткий формат (~150 слов, max_tokens 1200), ответ строго по JSON-схеме (`supabase/functions/weekly-review/prompt.ts`); схему менять вместе с `WeeklyReviewContent` в `types/models.ts`. Имя и почта в ИИ не отправляются.
- Интерфейс проверяется на временном моке `@/lib/supabase` (отдельный `vite --config`); временные файлы удалить до коммита.

## Дизайн
Mobile-first, тёмная палитра: фон #101010, карточки #1C1C1C, границы #303030, акцент #22C55E, текст #F5F5F5 / #909090.
Без градиентов, теней и декора. Крупные числа (`.num`, tabular-nums). Иконки — только Lucide (`react-icons/lu`).
Нереализованное не должно выглядеть рабочим: метка `<SoonBadge/>`, никаких фальшивых кнопок и вымышленных цифр.
Проверять: 360 px без горизонтальной прокрутки, планшет 768, компьютер 1280+.

## База данных и безопасность (обязательно)
- Любое изменение схемы — новая миграция в `supabase/migrations/<дата>_<имя>.sql`.
- Новая таблица с личными данными — по шаблону `supabase/templates/personal_table.sql`:
  `user_id → auth.users on delete cascade`, RLS, политики `user_id = (select auth.uid()) and (select private.is_active_user())`.
  UPDATE выдавать только на колонки значений (`grant update (…)`), чтобы клиент не мог менять `user_id`/`created_at`.
- Каждая новая таблица с личными данными — новые проверки в `supabase/tests/security_checks.sql` (чужие записи не видны/не меняются/не удаляются, чужой `user_id` не вставить, заблокированный и аноним ничего не видят, каскадное удаление). Скрипт должен работать и при наличии реальных пользователей.
- **Никаких политик, дающих админу доступ к спортивным данным других.** Админка видит только данные аккаунта.
- Роли — таблица `user_roles`, меняются только функциями `admin_*` (security definer, сами проверяют `private.is_admin()`).
- Регистрация — только по приглашению (триггер `private.handle_new_user` на `auth.users`). Не включать публичную регистрацию.
- Секретные ключи (`service_role`, `sb_secret_…`) — никогда в коде, `.env` и репозитории. В браузере только publishable-ключ.
- После изменений в базе — прогнать `supabase/tests/security_checks.sql` (все строки `ok = true`) и `get_advisors`.
- Предупреждения advisors про SECURITY DEFINER у `check_invitation`, `create_invitation`, `admin_*`, `delete_my_account` — ожидаемые (функции вызываются из приложения и сами проверяют права). «RLS без политик» у `invitations` — намеренно (доступ только через функции). `weekly_review_check_secret` — security definer, но выполнять её может только service_role (предупреждений не даёт); `weekly_review_stats`, `weekly_review_claim`, `weekly_review_week` — тоже только service_role. Функции этапов 3–5 (`save_workout_content`, `save_template_content`, `update_templates_from_workout`, `exercise_history`, `goal_values`, `analytics_summary`, `analytics_exercises`, `exercise_sessions`, `personal_records`) — security invoker, предупреждений давать не должны.
