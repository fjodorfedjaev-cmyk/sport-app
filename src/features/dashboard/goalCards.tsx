import { LuPlus, LuTarget } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { Button } from '@/components/ui'
import { useGoals, useGoalUnits } from '@/features/goals/GoalsContext'
import { goalTitle } from '@/features/goals/meta'
import { LOADING_VALUE, MetricShell, RetryHint } from './weightCards'

/** Плитка «Активные цели»: сколько целей и какая ближе всего к выполнению. */
export function ActiveGoalsCard() {
  const { goals, progress, error, reload } = useGoals()
  const units = useGoalUnits()
  const title = 'Активные цели'
  if (!goals && error) return <MetricShell title={title} icon={LuTarget} value="—" empty hint={<RetryHint onRetry={() => void reload()} />} />
  if (!goals) return <MetricShell title={title} icon={LuTarget} value={LOADING_VALUE} hint="Загрузка…" />
  const active = goals.filter((g) => g.status === 'active')
  if (!active.length) {
    return (
      <MetricShell
        title={title}
        icon={LuTarget}
        value="0"
        to="/goals/active"
        hint={
          <Button size="sm" variant="secondary" icon={<LuPlus size={16} />} onClick={() => navigate('/goal/new')} className="metric-card__action">
            Новая цель
          </Button>
        }
      />
    )
  }
  // Ближайшая к выполнению — с наибольшим процентом среди ещё не достигнутых; если все достигнуты — любая из них
  const ranked = active
    .map((g) => ({ g, pct: progress.get(g.id)?.pct ?? null, reached: !!g.reached_at || !!progress.get(g.id)?.reached }))
    .filter((x) => x.pct !== null)
    .sort((a, b) => Number(a.reached) - Number(b.reached) || (b.pct ?? 0) - (a.pct ?? 0))
  const top = ranked[0]
  const hint = top ? `${goalTitle(top.g, units)} — ${top.pct}%` : 'Прогресс появится с первыми записями'
  return <MetricShell title={title} icon={LuTarget} to="/goals/active" value={active.length} hint={<span className="metric-card__clamp">{hint}</span>} />
}
