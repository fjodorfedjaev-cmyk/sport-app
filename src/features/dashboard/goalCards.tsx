import { LuChevronRight, LuPlus, LuTarget } from 'react-icons/lu'
import { Link, navigate } from '@/app/router'
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui'
import { GoalProgressBar } from '@/features/goals/GoalCard'
import { useGoals, useGoalUnits } from '@/features/goals/GoalsContext'
import { formatGoalValue, goalTitle } from '@/features/goals/meta'

const SHOWN = 3

/**
 * Плитка «Активные цели» (во всю ширину): до трёх целей, ближайшие к выполнению — первыми.
 * Прогресс берётся из GoalsProvider — там он считается для всего приложения.
 */
export function ActiveGoalsCard() {
  const { goals, progress, error, reload } = useGoals()
  const units = useGoalUnits()
  const active = goals?.filter((g) => g.status === 'active') ?? []

  // Достигнутые — первыми, дальше по проценту; без процента — в конце
  const ranked = active
    .map((g) => {
      const p = progress.get(g.id)
      return { g, p, reached: !!g.reached_at || !!p?.reached }
    })
    .sort((a, b) => Number(b.reached) - Number(a.reached) || (b.p?.pct ?? -1) - (a.p?.pct ?? -1))
    .slice(0, SHOWN)

  return (
    <Card title="Активные цели" icon={<LuTarget size={16} />} className="wide-card">
      {!goals && error && <ErrorState message={error} onRetry={() => void reload()} />}
      {!goals && !error && (
        <div className="form-stack" aria-busy="true">
          <Skeleton height={56} radius={12} />
        </div>
      )}
      {goals && active.length === 0 && (
        <div className="wide-card__cta">
          <p className="wide-card__empty">Активных целей нет.</p>
          <div className="button-row button-row--start">
            <Button size="sm" icon={<LuPlus size={16} />} onClick={() => navigate('/goal/new')}>
              Новая цель
            </Button>
          </div>
        </div>
      )}
      {active.length > 0 && (
        <>
          <ul className="goal-mini-list">
            {ranked.map(({ g, p, reached }) => {
              const title = goalTitle(g, units)
              const pct = p?.pct ?? null
              const value =
                pct !== null ? `${pct}%` : p ? `${formatGoalValue(g, p.current, units)} → ${formatGoalValue(g, p.target, units)}` : '…'
              return (
                <li key={g.id}>
                  <Link to={`/goal/${g.id}`} className="goal-mini">
                    <span className="goal-mini__head">
                      <span className="goal-mini__title">{title}</span>
                      {reached ? <Badge tone="accent">Достигнута</Badge> : <span className="goal-mini__value num">{value}</span>}
                    </span>
                    {pct !== null && <GoalProgressBar pct={pct} label={`${title}: ${pct}%`} />}
                  </Link>
                </li>
              )
            })}
          </ul>
          <Link to="/goals/active" className="goal-mini-all">
            Все цели ({active.length}) <LuChevronRight size={16} aria-hidden="true" />
          </Link>
        </>
      )}
    </Card>
  )
}
