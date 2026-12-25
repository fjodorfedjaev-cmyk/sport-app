import type { ComponentType } from 'react'
import type { IconType } from 'react-icons'
import { LuCalendarClock, LuDumbbell, LuHistory, LuMedal, LuScale, LuSparkles, LuTarget, LuTrendingUp } from 'react-icons/lu'
import { ActiveGoalsCard } from './goalCards'
import { RecentRecordsCard } from './recordCards'
import { WeeklyReviewCard } from './reviewCard'
import { CurrentWeightCard, WeightChangeCard } from './weightCards'
import { NextWorkoutCard, RecentWorkoutsCard, WeeklyWorkoutsCard } from './workoutCards'

// Реестр карточек главной страницы.
// Каждая карточка — независимый компонент. Чтобы добавить новую:
//   1) создайте компонент, 2) добавьте запись в DASHBOARD_CARDS.
// Порядок и видимость пользователь меняет в Настройках → Главная страница
// (хранится в user_settings.dashboard_cards). Новые карточки появляются автоматически.

export interface DashboardCardDef {
  id: string
  title: string
  icon: IconType
  /** metric — маленькая плитка с числом (2 в ряд), wide — карточка на всю ширину */
  size: 'metric' | 'wide'
  component: ComponentType
}

export const DASHBOARD_CARDS: DashboardCardDef[] = [
  { id: 'current_weight', title: 'Текущий вес', icon: LuScale, size: 'metric', component: CurrentWeightCard },
  { id: 'weight_change', title: 'Изменение веса', icon: LuTrendingUp, size: 'metric', component: WeightChangeCard },
  { id: 'weekly_workouts', title: 'Тренировок за неделю', icon: LuDumbbell, size: 'metric', component: WeeklyWorkoutsCard },
  { id: 'active_goals', title: 'Активные цели', icon: LuTarget, size: 'wide', component: ActiveGoalsCard },
  { id: 'next_workout', title: 'Следующая тренировка', icon: LuCalendarClock, size: 'wide', component: NextWorkoutCard },
  { id: 'recent_workouts', title: 'Последние тренировки', icon: LuHistory, size: 'wide', component: RecentWorkoutsCard },
  { id: 'recent_records', title: 'Последние рекорды', icon: LuMedal, size: 'wide', component: RecentRecordsCard },
  // id прежний (weekly_report), чтобы сохранились порядок и видимость карточки у пользователей
  { id: 'weekly_report', title: 'Разбор недели', icon: LuSparkles, size: 'wide', component: WeeklyReviewCard },
]
