import { useMemo, useState } from 'react'
import { LuGauge, LuPlus } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { ButtonLink, Card, Chart, EmptyState, ErrorState, Segmented, type ChartPoint } from '@/components/ui'
import { AnalyticsSkeleton, Toolbar } from '@/features/analytics/common'
import { MEASUREMENT_FIELDS } from '@/features/body/measurementFields'
import { WeightChart } from '@/features/body/WeightChart'
import { dailyAverages } from '@/features/body/weightStats'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, dayNumber, todayKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { UNIT_LABEL, lengthFromCm, weightFromKg } from '@/lib/units'
import { listMeasurements } from '@/services/measurements.service'
import { listWeights } from '@/services/weight.service'
import type { BodyMeasurement } from '@/types/models'

type Period = '90' | '365' | 'all'
const PERIODS: { value: Period; label: string }[] = [
  { value: '90', label: '90 дней' },
  { value: '365', label: 'Год' },
  { value: 'all', label: 'Всё время' },
]

export default function PhysicalTab() {
  const { settings, profile } = useAccount()
  const timeZone = profile.timezone
  const [period, setPeriod] = useState<Period>('90')
  const { data, error, loading, reload } = useAsync(() => Promise.all([listWeights(), listMeasurements()]), [])
  useDataChange('weight', () => void reload())
  useDataChange('measurements', () => void reload())

  const today = dayNumber(todayKey(timeZone))
  const [weights, measurements] = data ?? [[], []]

  // Начало периода; для «всё время» — с первой записи
  const fromDay = useMemo(() => {
    if (period !== 'all') return today - (Number(period) - 1)
    const days = [...weights.map((w) => w.measured_at), ...measurements.map((m) => m.measured_at)].map((iso) => dayNumber(dayKey(iso, timeZone)))
    return Math.min(today - 6, ...days)
  }, [period, today, weights, measurements, timeZone])

  const weightPoints = useMemo(
    () => dailyAverages(weights, timeZone, fromDay).map((p) => ({ day: p.day, key: p.key, value: weightFromKg(p.avgKg, settings.weight_unit) })),
    [weights, timeZone, fromDay, settings.weight_unit],
  )
  // Замеры, у которых есть хотя бы одно значение (за всё время)
  const fields = useMemo(() => MEASUREMENT_FIELDS.filter((f) => measurements.some((m) => m[f.key] !== null)), [measurements])

  if (loading && !data) return <AnalyticsSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!weights.length && !measurements.length) {
    return (
      <EmptyState
        icon={<LuGauge size={26} />}
        title="Пока нет взвешиваний и замеров"
        text="Добавьте вес или замеры в разделе «Тело» — здесь появятся графики."
        action={
          <ButtonLink to="/body/weight" icon={<LuPlus size={18} />}>
            Добавить вес
          </ButtonLink>
        }
      />
    )
  }

  const withYear = period !== '90'
  const lLabel = UNIT_LABEL.length[settings.length_unit]

  return (
    <div className="an-stack">
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      <Toolbar>
        <Segmented label="Период" hideLabel value={period} onChange={setPeriod} options={PERIODS} />
      </Toolbar>
      <Card title={`Вес, ${UNIT_LABEL.weight[settings.weight_unit]}`} className="chart-card">
        <WeightChart points={weightPoints} fromDay={fromDay} toDay={today} unit={UNIT_LABEL.weight[settings.weight_unit]} withYear={withYear} />
      </Card>
      {fields.map((f) => {
        const pct = f.kind === 'percent'
        const unit = pct ? '%' : lLabel
        return (
          <Card key={f.key} title={`${f.label}, ${unit}`} className="chart-card">
            <Chart
              title={`${f.label}, ${unit}`}
              points={measurementPoints(measurements, f.key, timeZone, fromDay, (v) => (pct ? v : lengthFromCm(v, settings.length_unit)))}
              fromDay={fromDay}
              toDay={today}
              withYear={withYear}
              formatValue={(v) => `${formatNumber(v, 1)} ${unit}`}
              emptyText="За этот период замеров нет"
              singleText="Один замер за период — для линии нужно хотя бы два"
            />
          </Card>
        )
      })}
    </div>
  )
}

/** Одна точка на день — последний замер за день. */
function measurementPoints(
  items: BodyMeasurement[],
  field: (typeof MEASUREMENT_FIELDS)[number]['key'],
  timeZone: string,
  fromDay: number,
  convert: (v: number) => number,
): ChartPoint[] {
  const byDay = new Map<string, { at: string; value: number }>()
  for (const m of items) {
    const v = m[field]
    if (v === null) continue
    const key = dayKey(m.measured_at, timeZone)
    if (dayNumber(key) < fromDay) continue
    const prev = byDay.get(key)
    if (!prev || m.measured_at > prev.at) byDay.set(key, { at: m.measured_at, value: v })
  }
  return [...byDay.entries()].map(([key, { value }]) => ({ key, day: dayNumber(key), value: convert(value) })).sort((a, b) => a.day - b.day)
}
