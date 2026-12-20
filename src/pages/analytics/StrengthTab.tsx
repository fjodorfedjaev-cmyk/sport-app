import { useEffect, useMemo, useState } from 'react'
import { LuDumbbell } from 'react-icons/lu'
import { Card, Chart, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { AnalyticsSkeleton, ExercisePicker, SessionList, Toolbar } from '@/features/analytics/common'
import { weightUnitLabel } from '@/features/workouts/meta'
import { daysAgo } from '@/features/analytics/periods'
import { perDay } from '@/features/analytics/series'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, dayKeyFromNumber, dayNumber, dayStartIso, todayKey } from '@/lib/dates'
import { formatClock, formatMinSec, formatNumber, plural } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { listAnalyticsExercises, listExerciseSessions } from '@/services/analytics.service'
import type { AnalyticsExercise } from '@/types/models'

type Period = '3m' | '1y' | 'all'
const PERIODS: { value: Period; label: string }[] = [
  { value: '3m', label: '3 месяца' },
  { value: '1y', label: 'Год' },
  { value: 'all', label: 'Всё время' },
]
const PERIOD_DAYS: Record<Exclude<Period, 'all'>, number> = { '3m': 91, '1y': 365 }

export default function StrengthTab() {
  const { data, error, loading, reload } = useAsync(listAnalyticsExercises, [])
  useDataChange('workouts', () => void reload())
  const exercises = useMemo(() => (data ?? []).filter((e) => e.tracking !== 'cardio'), [data])

  if (loading && !data) return <AnalyticsSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!exercises.length) {
    return (
      <EmptyState
        icon={<LuDumbbell size={26} />}
        title="Пока нет силовых данных"
        text="Графики появятся, когда в завершённых тренировках будут подходы с весом, повторами или временем."
      />
    )
  }
  return <StrengthView exercises={exercises} />
}

function StrengthView({ exercises }: { exercises: AnalyticsExercise[] }) {
  const { units, timeZone } = useWorkoutPrefs()
  const [exerciseId, setExerciseId] = useState(exercises[0].exercise_id)
  const [period, setPeriod] = useState<Period>('3m')
  useEffect(() => {
    if (!exercises.some((e) => e.exercise_id === exerciseId)) setExerciseId(exercises[0].exercise_id)
  }, [exercises, exerciseId])
  const exercise = exercises.find((e) => e.exercise_id === exerciseId) ?? exercises[0]

  const today = dayNumber(todayKey(timeZone))
  const sinceDay = period === 'all' ? null : daysAgo(PERIOD_DAYS[period], timeZone)
  const sinceIso = sinceDay === null ? null : dayStartIso(dayKeyFromNumber(sinceDay), timeZone)
  const { data, error, loading, reload } = useAsync(() => listExerciseSessions(exercise.exercise_id, sinceIso), [exercise.exercise_id, sinceIso])
  useDataChange('workouts', () => void reload())

  const sessions = data ?? []
  const firstDay = sessions.length ? dayNumber(dayKey(sessions[0].started_at, timeZone)) : today
  const fromDay = sinceDay ?? Math.min(firstDay, today - 6)
  const withYear = period !== '3m'
  // Гантели: вес одной гантели («кг/рука»), а тоннаж — уже ×2, в обычных кг
  const wLabel = weightUnitLabel(units.weight, exercise.load_per_hand)
  const tLabel = UNIT_LABEL.weight[units.weight]
  const hasWeight = sessions.some((s) => s.best_weight !== null)
  const common = { fromDay, toDay: today, withYear, emptyText: 'За этот период выполнений нет' }

  return (
    <div className="an-stack">
      <Toolbar>
        <ExercisePicker exercises={exercises} value={exercise.exercise_id} onChange={setExerciseId} />
        <Segmented label="Период" hideLabel value={period} onChange={setPeriod} options={PERIODS} />
      </Toolbar>

      {loading && !data && <AnalyticsSkeleton />}
      {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
      {data && (
        <>
          <p className="muted an-footnote num">
            {sessions.length
              ? `${sessions.length} ${plural(sessions.length, 'тренировка', 'тренировки', 'тренировок')} с этим упражнением за период`
              : 'За этот период выполнений нет'}
          </p>
          {exercise.tracking === 'weight_reps' && hasWeight && (
            <>
              <Card title="Лучший вес" className="chart-card">
                <Chart
                  title={`Лучший вес: ${exercise.name}`}
                  points={perDay(sessions, timeZone, (s) => (s.best_weight === null ? null : weightFromKg(s.best_weight, units.weight)))}
                  formatValue={(v) => `${formatNumber(v, 1)} ${wLabel}`}
                  {...common}
                />
              </Card>
              <Card title="Расчётный максимум на 1 раз" className="chart-card" action={<span className="muted an-card-note">примерно</span>}>
                <Chart
                  title={`Расчётный максимум, примерно: ${exercise.name}`}
                  points={perDay(sessions, timeZone, (s) => (s.best_e1rm === null ? null : weightFromKg(s.best_e1rm, units.weight)))}
                  formatValue={(v) => `≈ ${formatNumber(v, 1)} ${wLabel}`}
                  {...common}
                  emptyText="Нет подходов до 12 повторов с весом"
                />
                <p className="muted an-card-foot">Формула Эпли: вес × (1 + повторы / 30), по подходам до 12 повторов.</p>
              </Card>
              <Card title="Тоннаж за тренировку" className="chart-card">
                <Chart
                  type="bar"
                  title={`Тоннаж за тренировку: ${exercise.name}`}
                  points={perDay(sessions, timeZone, (s) => weightFromKg(s.tonnage, units.weight), 'sum')}
                  formatValue={(v) => `${formatNumber(v, 0)} ${tLabel}`}
                  formatTick={(v) => formatNumber(v, 0)}
                  {...common}
                />
              </Card>
            </>
          )}
          {(exercise.tracking === 'reps' || (exercise.tracking === 'weight_reps' && !hasWeight)) && (
            <Card title={exercise.reps_per_side ? 'Больше всего повторов за подход (на сторону)' : 'Больше всего повторов за подход'} className="chart-card">
              <Chart
                title={`Повторы за подход: ${exercise.name}`}
                points={perDay(sessions, timeZone, (s) => s.max_reps)}
                formatValue={(v) => `${formatNumber(v, 0)} ${plural(v, 'повтор', 'повтора', 'повторов')}`}
                formatTick={(v) => formatNumber(v, 0)}
                {...common}
              />
            </Card>
          )}
          {exercise.tracking === 'duration' && (
            <Card title="Лучшее время" className="chart-card">
              <Chart
                title={`Лучшее время: ${exercise.name}`}
                points={perDay(sessions, timeZone, (s) => s.best_duration)}
                formatValue={(v) => formatClock(v)}
                formatTick={(v) => formatMinSec(v)}
                {...common}
              />
            </Card>
          )}
          <SessionList sessions={sessions} units={units} timeZone={timeZone} flags={exercise} />
        </>
      )}
    </div>
  )
}
