import type { ComponentType } from 'react'
import type { IconType } from 'react-icons'
import { LuCalendarClock, LuDumbbell, LuFileText, LuHistory, LuMedal, LuScale, LuTarget, LuTrendingUp } from 'react-icons/lu'
import { Card, SoonBadge } from '@/components/ui'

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

/* ---------- Плитки-показатели ---------- */

function MetricEmpty({ title, icon: Icon, hint }: { title: string; icon: IconType; hint: string }) {
  return (
    <Card className="metric-card" padded>
      <div className="metric-card__head">
        <span className="metric-card__icon" aria-hidden="true">
          <Icon size={16} />
        </span>
        <span className="metric-card__label">{title}</span>
      </div>
      <div className="metric-card__value is-empty num" aria-label="Нет данных">
        —
      </div>
      <div className="metric-card__hint">{hint}</div>
    </Card>
  )
}

const CurrentWeightCard = () => <MetricEmpty title="Текущий вес" icon={LuScale} hint="Добавьте первое взвешивание" />
const WeightChangeCard = () => <MetricEmpty title="Изменение веса" icon={LuTrendingUp} hint="Нужно минимум два взвешивания" />
const WeeklyWorkoutsCard = () => <MetricEmpty title="Тренировок за неделю" icon={LuDumbbell} hint="Запишите первую тренировку" />
const ActiveGoalsCard = () => <MetricEmpty title="Активные цели" icon={LuTarget} hint="Поставьте первую цель" />

/* ---------- Широкие карточки ---------- */

function WideEmpty({ title, icon: Icon, text }: { title: string; icon: IconType; text: string }) {
  return (
    <Card
      title={title}
      icon={<Icon size={16} />}
      action={<SoonBadge />}
      className="wide-card"
    >
      <p className="wide-card__empty">{text}</p>
    </Card>
  )
}

const RecentWorkoutsCard = () => <WideEmpty title="Последние тренировки" icon={LuHistory} text="Здесь появятся ваши последние тренировки." />
const NextWorkoutCard = () => <WideEmpty title="Следующая тренировка" icon={LuCalendarClock} text="Запланированных тренировок пока нет." />
const RecentRecordsCard = () => <WideEmpty title="Последние рекорды" icon={LuMedal} text="Личные рекорды появятся после первых тренировок." />
const WeeklyReportCard = () => <WideEmpty title="Еженедельный отчёт" icon={LuFileText} text="Отчёт сформируется после первой недели с данными." />

export const DASHBOARD_CARDS: DashboardCardDef[] = [
  { id: 'current_weight', title: 'Текущий вес', icon: LuScale, size: 'metric', component: CurrentWeightCard },
  { id: 'weight_change', title: 'Изменение веса', icon: LuTrendingUp, size: 'metric', component: WeightChangeCard },
  { id: 'weekly_workouts', title: 'Тренировок за неделю', icon: LuDumbbell, size: 'metric', component: WeeklyWorkoutsCard },
  { id: 'active_goals', title: 'Активные цели', icon: LuTarget, size: 'metric', component: ActiveGoalsCard },
  { id: 'next_workout', title: 'Следующая тренировка', icon: LuCalendarClock, size: 'wide', component: NextWorkoutCard },
  { id: 'recent_workouts', title: 'Последние тренировки', icon: LuHistory, size: 'wide', component: RecentWorkoutsCard },
  { id: 'recent_records', title: 'Последние рекорды', icon: LuMedal, size: 'wide', component: RecentRecordsCard },
  { id: 'weekly_report', title: 'Еженедельный отчёт', icon: LuFileText, size: 'wide', component: WeeklyReportCard },
]
