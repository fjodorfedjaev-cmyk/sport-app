import { useMemo, useState } from 'react'
import { LuHistory, LuPlay, LuPlus } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { WorkoutRow } from '@/features/workouts/WorkoutRow'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel } from '@/lib/dates'
import { listCompletedWorkouts, summarize } from '@/services/workouts.service'
import type { WorkoutSummary } from '@/types/models'

const STEP = 30

export default function HistoryTab() {
  const { units, timeZone, hour12 } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const { data, error, loading, reload } = useAsync(async () => (await listCompletedWorkouts()).map(summarize), [])
  useDataChange('workouts', () => void reload())
  const [shown, setShown] = useState(STEP)

  const groups = useMemo(() => {
    const map = new Map<string, WorkoutSummary[]>()
    for (const w of (data ?? []).slice(0, shown)) {
      const key = dayKey(w.started_at ?? w.updated_at, timeZone)
      const list = map.get(key)
      if (list) list.push(w)
      else map.set(key, [w])
    }
    return [...map.entries()]
  }, [data, shown, timeZone])

  const actions = (
    <div className="tab-actions">
      <Button icon={<LuPlay size={18} />} onClick={() => openStart()}>
        Начать тренировку
      </Button>
      <Button variant="secondary" icon={<LuPlus size={18} />} onClick={() => navigate('/workout/log')}>
        Записать прошедшую
      </Button>
    </div>
  )

  if (loading && !data) {
    return (
      <div className="form-stack" aria-busy="true" aria-label="Загрузка">
        <Skeleton height={48} radius={14} />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} height={64} radius={14} />
        ))}
      </div>
    )
  }
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />

  if (!data?.length) {
    return (
      <EmptyState
        icon={<LuHistory size={26} />}
        title="Тренировок пока нет"
        text="Начните тренировку сейчас или запишите ту, что уже была."
        action={actions}
      />
    )
  }

  return (
    <div className="workouts-tab">
      {actions}
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      <section className="history" aria-label="История тренировок">
        {groups.map(([key, list]) => (
          <div key={key} className="history__day">
            <div className="history__day-head">
              <span>{formatDayLabel(key, timeZone)}</span>
            </div>
            <ul className="history__list">
              {list.map((w) => (
                <li key={w.id}>
                  <WorkoutRow workout={w} units={units} timeZone={timeZone} hour12={hour12} withDay={false} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        {data.length > shown && (
          <Button variant="secondary" block onClick={() => setShown((n) => n + STEP)}>
            Показать ещё
          </Button>
        )}
        <p className="history__total muted">Всего тренировок: {data.length}</p>
      </section>
    </div>
  )
}
