import { LuCircleCheck, LuPlus, LuTarget } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { navigate } from '@/app/router'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { ActiveGoalCard, CompletedGoalCard } from '@/features/goals/GoalCard'
import { useGoals, useGoalUnits } from '@/features/goals/GoalsContext'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'

// Старый адрес /goals/archive (вкладка «Архив» убрана) ведёт на активные:
// SectionTabsPage перенаправляет неизвестную вкладку на первую.
const TABS: SectionTab[] = [
  { id: 'active', label: 'Активные', icon: LuTarget, empty: { title: 'Активных целей нет', text: '' }, component: ActiveGoalsTab },
  { id: 'completed', label: 'Завершённые', icon: LuCircleCheck, empty: { title: 'Завершённых целей нет', text: '' }, component: CompletedGoalsTab },
]

function NewGoalButton() {
  return (
    <Button icon={<LuPlus size={18} />} onClick={() => navigate('/goal/new')}>
      Новая цель
    </Button>
  )
}

export default function GoalsPage({ params }: PageProps) {
  return <SectionTabsPage title="Цели" basePath="/goals" tabs={TABS} activeId={params.tab} actions={<NewGoalButton />} />
}

function ListSkeleton() {
  return (
    <div className="form-stack" aria-busy="true" aria-label="Загрузка">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} height={118} radius={14} />
      ))}
    </div>
  )
}

function ActiveGoalsTab() {
  const { goals, progress, error, reload } = useGoals()
  const units = useGoalUnits()
  const { timeZone } = useWorkoutPrefs()
  if (!goals && error) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!goals) return <ListSkeleton />
  const active = goals.filter((g) => g.status === 'active')
  if (!active.length) {
    return (
      <EmptyState
        icon={<LuTarget size={26} />}
        title="Активных целей нет"
        text="Поставьте цель: вес тела, рабочий вес в упражнении, повторения, кардио, регулярность или замер. Прогресс посчитается сам по вашим записям."
        action={<NewGoalButton />}
      />
    )
  }
  return (
    <ul className="goal-list">
      {active.map((g) => (
        <li key={g.id}>
          <ActiveGoalCard goal={g} progress={progress.get(g.id)} units={units} timeZone={timeZone} />
        </li>
      ))}
    </ul>
  )
}

function CompletedGoalsTab() {
  const { goals, error, reload } = useGoals()
  const units = useGoalUnits()
  const { timeZone } = useWorkoutPrefs()
  if (!goals && error) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!goals) return <ListSkeleton />
  const done = goals
    .filter((g) => g.status === 'completed')
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  if (!done.length) {
    return (
      <EmptyState
        icon={<LuCircleCheck size={26} />}
        title="Завершённых целей нет"
        text="Когда цель будет достигнута и завершена, она появится здесь с итогом и сроком."
        action={<NewGoalButton />}
      />
    )
  }
  return (
    <ul className="goal-list">
      {done.map((g) => (
        <li key={g.id}>
          <CompletedGoalCard goal={g} units={units} timeZone={timeZone} />
        </li>
      ))}
    </ul>
  )
}
