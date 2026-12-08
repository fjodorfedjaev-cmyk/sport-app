import { LuChevronRight } from 'react-icons/lu'
import { Link } from '@/app/router'
import { Badge } from '@/components/ui'
import { dayKey, dayNumber, formatDayLabel } from '@/lib/dates'
import { formatDistance } from '@/features/workouts/meta'
import { plural } from '@/lib/format'
import type { Goal } from '@/types/models'
import { GOAL_TYPE_META, formatGoalValue, goalTitle, isTimedCardio, type GoalUnits } from './meta'
import { deadlineInfo, type GoalProgress } from './progress'

/** Полоса прогресса: акцентный цвет без градиентов. */
export function GoalProgressBar({ pct, label }: { pct: number | null; label: string }) {
  return (
    <div className="goal-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
      <span className="goal-bar__fill" style={{ width: `${pct ?? 0}%` }} />
    </div>
  )
}

/** «осталось 12 дней», «сегодня последний день», «срок прошёл» или null. */
export function deadlineText(deadline: string | null, timeZone: string): { text: string; passed: boolean } | null {
  const d = deadlineInfo(deadline, timeZone)
  if (d.kind === 'none') return null
  if (d.kind === 'passed') return { text: 'срок прошёл', passed: true }
  if (d.kind === 'today') return { text: 'сегодня последний день', passed: false }
  return { text: `${plural(d.days, 'остался', 'осталось', 'осталось')} ${d.days} ${plural(d.days, 'день', 'дня', 'дней')}`, passed: false }
}

/** Подсказка, когда текущего значения нет или нужно пояснение. */
export function progressNote(g: Goal, p: GoalProgress | undefined, units: GoalUnits): string | null {
  if (!p) return null
  if (g.type === 'frequency' && p.week) return `На этой неделе ${p.week.done} из ${p.week.need}`
  if (p.current === null) {
    if (isTimedCardio(g)) return `Ещё не было дистанции ${formatDistance(g.target_value, units.distance)}`
    if (g.type === 'body_weight') return 'Пока нет взвешиваний'
    if (g.type === 'measurement') return 'Пока нет этого замера'
    return 'Пока нет подходящих тренировок'
  }
  return null
}

/** Сколько дней заняла цель: от создания до завершения. */
export function goalDurationText(g: Goal, timeZone: string): string | null {
  if (!g.completed_at) return null
  const days = dayNumber(dayKey(g.completed_at, timeZone)) - dayNumber(dayKey(g.created_at, timeZone))
  if (days <= 0) return 'в тот же день'
  return `за ${days} ${plural(days, 'день', 'дня', 'дней')}`
}

export function ActiveGoalCard({ goal, progress, units, timeZone }: { goal: Goal; progress: GoalProgress | undefined; units: GoalUnits; timeZone: string }) {
  const meta = GOAL_TYPE_META[goal.type]
  const deadline = deadlineText(goal.deadline, timeZone)
  const note = progressNote(goal, progress, units)
  const pct = progress?.pct ?? null
  const current = progress ? formatGoalValue(goal, progress.current, units) : '…'
  const target = progress ? formatGoalValue(goal, progress.target, units) : ''
  return (
    <Link to={`/goal/${goal.id}`} className="goal-card">
      <span className="goal-card__head">
        <span className="goal-card__icon" aria-hidden="true">
          <meta.icon size={18} />
        </span>
        <span className="goal-card__title">{goalTitle(goal, units)}</span>
        <LuChevronRight size={18} aria-hidden="true" className="goal-card__chev" />
      </span>
      {(goal.reached_at || deadline?.passed) && (
        <span className="goal-card__badges">
          {goal.reached_at && <Badge tone="accent">Достигнута</Badge>}
          {deadline?.passed && !goal.reached_at && <Badge tone="warning">Срок прошёл</Badge>}
        </span>
      )}
      <GoalProgressBar pct={pct} label={`Прогресс цели «${goalTitle(goal, units)}»`} />
      <span className="goal-card__row">
        <span className="goal-card__values num">
          {current} <span className="goal-card__arrow">→</span> {target}
        </span>
        <span className="goal-card__pct num">{pct === null ? '' : `${pct}%`}</span>
      </span>
      {(note || (deadline && !deadline.passed)) && (
        <span className="goal-card__sub">{[note, deadline && !deadline.passed ? deadline.text : null].filter(Boolean).join(' · ')}</span>
      )}
    </Link>
  )
}

export function CompletedGoalCard({ goal, units, timeZone }: { goal: Goal; units: GoalUnits; timeZone: string }) {
  const meta = GOAL_TYPE_META[goal.type]
  const took = goalDurationText(goal, timeZone)
  return (
    <Link to={`/goal/${goal.id}`} className="goal-card">
      <span className="goal-card__head">
        <span className="goal-card__icon" aria-hidden="true">
          <meta.icon size={18} />
        </span>
        <span className="goal-card__title">{goalTitle(goal, units)}</span>
        <LuChevronRight size={18} aria-hidden="true" className="goal-card__chev" />
      </span>
      <span className="goal-card__sub">
        {goal.completed_at && `Завершена ${formatDayLabel(dayKey(goal.completed_at, timeZone), timeZone).toLowerCase()}`}
        {goal.final_value !== null && ` · итог ${formatGoalValue(goal, goal.final_value, units)}`}
        {took && ` · ${took}`}
      </span>
    </Link>
  )
}
