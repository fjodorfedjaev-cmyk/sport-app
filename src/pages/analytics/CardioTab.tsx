import { useEffect, useMemo, useState } from 'react'
import { LuActivity } from 'react-icons/lu'
import { Card, Chart, EmptyState, ErrorState, Segmented } from '@/components/ui'
import { AnalyticsSkeleton, ExercisePicker, SessionList, Toolbar } from '@/features/analytics/common'
import { perWeek } from '@/features/analytics/series'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKeyFromNumber, dayNumber, dayStartIso, formatDayShort, startOfWeekKey, todayKey } from '@/lib/dates'
import { formatMinSec, formatNumber, plural } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, paceFromSecPerKm } from '@/lib/units'
import { listAnalyticsExercises, listExerciseSessions } from '@/services/analytics.service'
import type { AnalyticsExercise } from '@/types/models'

type Period = '12w' | '1y'
const PERIODS: { value: Period; label: string }[] = [
  { value: '12w', label: '12 недель' },
  { value: '1y', label: 'Год' },
]
const PERIOD_WEEKS: Record<Period, number> = { '12w': 12, '1y': 52 }

export default function CardioTab() {
  const { data, error, loading, reload } = useAsync(listAnalyticsExercises, [])
  useDataChange('workouts', () => void reload())
  // По умолчанию — самое частое кардиоупражнение
  const exercises = useMemo(() => (data ?? []).filter((e) => e.tracking === 'cardio'), [data])
  const mostFrequent = useMemo(() => [...exercises].sort((a, b) => b.sessions - a.sessions || b.last_at.localeCompare(a.last_at))[0], [exercises])

  if (loading && !data) return <AnalyticsSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!mostFrequent) {
    return (
      <EmptyState
        icon={<LuActivity size={26} />}
        title="Пока нет кардиоданных"
        text="Графики появятся, когда в завершённых тренировках будут кардиоупражнения с временем и дистанцией."
      />
    )
  }
  return <CardioView exercises={exercises} initialId={mostFrequent.exercise_id} />
}

function CardioView({ exercises, initialId }: { exercises: AnalyticsExercise[]; initialId: string }) {
  const { units, timeZone, weekStartsOn } = useWorkoutPrefs()
  const [exerciseId, setExerciseId] = useState(initialId)
  const [period, setPeriod] = useState<Period>('12w')
  useEffect(() => {
    if (!exercises.some((e) => e.exercise_id === exerciseId)) setExerciseId(initialId)
  }, [exercises, exerciseId, initialId])
  const exercise = exercises.find((e) => e.exercise_id === exerciseId) ?? exercises[0]

  const thisWeek = dayNumber(startOfWeekKey(todayKey(timeZone), weekStartsOn))
  const fromDay = thisWeek - (PERIOD_WEEKS[period] - 1) * 7
  const sinceIso = dayStartIso(dayKeyFromNumber(fromDay), timeZone)
  const { data, error, loading, reload } = useAsync(() => listExerciseSessions(exercise.exercise_id, sinceIso), [exercise.exercise_id, sinceIso])
  useDataChange('workouts', () => void reload())

  const sessions = useMemo(() => data ?? [], [data])
  const weeks = useMemo(() => perWeek(sessions, timeZone, weekStartsOn), [sessions, timeZone, weekStartsOn])
  const dLabel = UNIT_LABEL.distance[units.distance]
  const distancePoints = weeks.filter((w) => w.distance > 0).map((w) => ({ key: w.key, day: w.day, value: distanceFromM(w.distance, units.distance) }))
  // Темп = суммарное время / суммарная дистанция по подходам, где есть и то и другое; в минутах на км или милю
  const pacePoints = weeks
    .filter((w) => w.pairedDistance > 0 && w.pairedDuration > 0)
    .map((w) => ({ key: w.key, day: w.day, value: paceFromSecPerKm(w.pairedDuration / (w.pairedDistance / 1000), units.distance) / 60 }))
  const withYear = period === '1y'
  const weekLabel = (p: { day: number }) => `Неделя с ${formatDayShort(dayKeyFromNumber(p.day), true)}`
  const common = { fromDay, toDay: thisWeek, withYear, bucketDays: 7, formatPointDate: weekLabel }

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
              ? `${sessions.length} ${plural(sessions.length, 'тренировка', 'тренировки', 'тренировок')} за период · недели без занятий пропущены`
              : 'За этот период выполнений нет'}
          </p>
          <Card title="Дистанция по неделям" className="chart-card">
            <Chart
              type="bar"
              title={`Дистанция по неделям: ${exercise.name}`}
              points={distancePoints}
              formatValue={(v) => `${formatNumber(v, 2)} ${dLabel}`}
              emptyText="За этот период дистанции нет"
              {...common}
            />
          </Card>
          <Card title={`Средний темп, мин/${dLabel}`} className="chart-card">
            <Chart
              title={`Средний темп по неделям: ${exercise.name}`}
              points={pacePoints}
              formatValue={(v) => `${formatMinSec(v * 60)} /${dLabel}`}
              formatTick={(v) => formatMinSec(v * 60)}
              maxGapDays={7}
              emptyText="Нет подходов, где указаны и время, и дистанция"
              singleText="Темп только за одну неделю — для линии нужно хотя бы две"
              {...common}
            />
            <p className="muted an-card-foot">Меньше — быстрее. Считается по подходам, где указаны и время, и дистанция.</p>
          </Card>
          <SessionList sessions={sessions} units={units} timeZone={timeZone} />
        </>
      )}
    </div>
  )
}
