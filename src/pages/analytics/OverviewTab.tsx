import { useState } from 'react'
import { LuChartLine } from 'react-icons/lu'
import { EmptyState, ErrorState, Segmented } from '@/components/ui'
import { AnalyticsSkeleton, Toolbar } from '@/features/analytics/common'
import { PERIOD_COMPARE, calendarPeriods, type CalendarPeriod } from '@/features/analytics/periods'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKeyFromNumber, dayNumber, formatDayShort } from '@/lib/dates'
import { formatMinutes, formatNumber, formatSigned } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, weightFromKg } from '@/lib/units'
import { getSummary } from '@/services/analytics.service'
import type { AnalyticsSummary } from '@/types/models'

const PERIODS: { value: CalendarPeriod; label: string }[] = [
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
]

/** Изменение веса за период: последнее взвешивание в периоде минус последнее до него. */
const weightChange = (s: AnalyticsSummary) => (s.weight_last !== null && s.weight_before !== null ? s.weight_last - s.weight_before : null)

/** «+1 ч 20 мин», «−30 мин». */
function signedMinutes(diff: number) {
  if (diff === 0) return '0'
  return `${diff > 0 ? '+' : '−'}${formatMinutes(Math.abs(diff))}`
}

export default function OverviewTab() {
  const { units, timeZone, weekStartsOn } = useWorkoutPrefs()
  const [period, setPeriod] = useState<CalendarPeriod>('week')
  const { current, previous } = calendarPeriods(period, timeZone, weekStartsOn)
  const { data, error, loading, reload } = useAsync(
    () => Promise.all([getSummary(current.fromIso, current.toIso), getSummary(previous.fromIso, previous.toIso)]),
    [current.fromIso, current.toIso, previous.fromIso, previous.toIso],
  )
  useDataChange('workouts', () => void reload())
  useDataChange('weight', () => void reload())

  const cmp = PERIOD_COMPARE[period]
  const lastDay = formatDayShort(dayKeyFromNumber(dayNumber(current.toKey) - 1), period === 'year')
  const toolbar = (
    <Toolbar>
      <Segmented label="Период" hideLabel value={period} onChange={setPeriod} options={PERIODS} />
      <span className="muted an-toolbar__note num">
        {formatDayShort(current.fromKey, period === 'year')} — {lastDay}
      </span>
    </Toolbar>
  )

  if (loading && !data) {
    return (
      <div className="an-stack">
        {toolbar}
        <AnalyticsSkeleton />
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="an-stack">
        {toolbar}
        <ErrorState message={error ?? 'Не удалось загрузить данные.'} onRetry={() => void reload()} />
      </div>
    )
  }

  const [cur, prev] = data
  const nothing = cur.workouts === 0 && prev.workouts === 0 && cur.weight_last === null && prev.weight_last === null
  if (nothing) {
    return (
      <div className="an-stack">
        {toolbar}
        <EmptyState
          icon={<LuChartLine size={26} />}
          title="Пока нечего анализировать"
          text={`За ${cmp.both} нет завершённых тренировок и взвешиваний.`}
        />
      </div>
    )
  }

  const wLabel = UNIT_LABEL.weight[units.weight]
  const dLabel = UNIT_LABEL.distance[units.distance]
  const compare = (diff: number, text: string) => (diff === 0 ? cmp.same : `${text} ${cmp.to}`)
  const tonnage = (kg: number) => Math.round(weightFromKg(kg, units.weight))
  const dist = (m: number) => distanceFromM(m, units.distance)
  const curChange = weightChange(cur)
  const prevChange = weightChange(prev)

  return (
    <div className="an-stack">
      {toolbar}
      <div className="an-tiles">
        <Tile
          label="Тренировки"
          value={formatNumber(cur.workouts, 0)}
          note={compare(cur.workouts - prev.workouts, formatSigned(cur.workouts - prev.workouts, 0))}
        />
        <Tile
          label="Общее время"
          value={cur.duration_min ? formatMinutes(cur.duration_min) : '0 мин'}
          note={compare(cur.duration_min - prev.duration_min, signedMinutes(cur.duration_min - prev.duration_min))}
        />
        <Tile
          label="Тоннаж"
          value={`${formatNumber(tonnage(cur.tonnage_kg), 0)} ${wLabel}`}
          note={compare(tonnage(cur.tonnage_kg) - tonnage(prev.tonnage_kg), `${formatSigned(tonnage(cur.tonnage_kg) - tonnage(prev.tonnage_kg), 0)} ${wLabel}`)}
          hint="вес × повторы"
        />
        <Tile
          label="Кардио"
          value={`${formatNumber(dist(cur.distance_m), 2)} ${dLabel}`}
          note={compare(dist(cur.distance_m) - dist(prev.distance_m), `${formatSigned(dist(cur.distance_m) - dist(prev.distance_m), 2)} ${dLabel}`)}
          hint="дистанция"
        />
        <Tile
          label="Изменение веса"
          value={curChange === null ? 'мало данных' : `${formatSigned(weightFromKg(curChange, units.weight))} ${wLabel}`}
          empty={curChange === null}
          note={prevChange === null ? `${cmp.prev}: мало данных` : `${cmp.prev}: ${formatSigned(weightFromKg(prevChange, units.weight))} ${wLabel}`}
        />
      </div>
      <p className="muted an-footnote">Учитываются только завершённые тренировки. Сравнение — с таким же периодом целиком.</p>
    </div>
  )
}

function Tile({ label, value, note, hint, empty }: { label: string; value: string; note: string; hint?: string; empty?: boolean }) {
  return (
    <div className="an-tile">
      <span className="an-tile__label">
        {label}
        {hint && <span className="an-tile__hint"> · {hint}</span>}
      </span>
      <span className={`an-tile__value num${empty ? ' is-empty' : ''}`}>{value}</span>
      <span className="an-tile__note num">{note}</span>
    </div>
  )
}
