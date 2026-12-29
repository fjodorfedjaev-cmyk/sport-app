import { useMemo, useState } from 'react'
import { LuArrowDown, LuArrowUp, LuPlus, LuScale } from 'react-icons/lu'
import { Link } from '@/app/router'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, Chart, ErrorState, Skeleton } from '@/components/ui'
import { WeightFormModal } from '@/features/body/WeightFormModal'
import { MOVING_AVERAGE_DAYS, changeFromList, changeTone, movingAverage, periodStartIso, type WeightChange } from '@/features/body/weightStats'
import { useGoals } from '@/features/goals/GoalsContext'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayNumber, formatDayTime, todayKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { listWeightsWithBaseline } from '@/services/weight.service'
import type { WeightEntry, WeightUnit } from '@/types/models'

const CHART_DAYS = 30
// С запасом: среднему за 7 дней в начале графика нужны взвешивания и до него
const LOAD_DAYS = CHART_DAYS + MOVING_AVERAGE_DAYS

/** Карточка «Вес» (во всю ширину): текущий вес, мини-график среднего за 30 дней, изменения за 7 и 30 дней. */
export function WeightCard() {
  const { settings, profile } = useAccount()
  const { data, error, reload } = useAsync(() => listWeightsWithBaseline(periodStartIso(LOAD_DAYS)), [])
  useDataChange('weight', () => void reload())
  const [adding, setAdding] = useState(false)
  const filled = !!data?.length

  return (
    <Card
      className="wide-card weight-card"
      icon={<LuScale size={16} />}
      title={
        filled ? (
          <Link to="/body/weight" className="weight-card__link">
            Вес
          </Link>
        ) : (
          'Вес'
        )
      }
      action={
        data && filled ? (
          <span className="weight-card__date">{formatDayTime(data[0].measured_at, profile.timezone, settings.time_format === '12h')}</span>
        ) : undefined
      }
    >
      {!data && error && <ErrorState message={error} onRetry={() => void reload()} />}
      {!data && !error && (
        <div aria-busy="true">
          <Skeleton height={76} radius={12} />
        </div>
      )}
      {data && !filled && (
        <div className="wide-card__cta">
          <p className="wide-card__empty">Взвешиваний пока нет.</p>
          <div className="button-row button-row--start">
            <Button size="sm" icon={<LuPlus size={16} />} onClick={() => setAdding(true)}>
              Добавить взвешивание
            </Button>
          </div>
        </div>
      )}
      {data && filled && <WeightBody entries={data} />}
      <WeightFormModal open={adding} onClose={() => setAdding(false)} />
    </Card>
  )
}

function WeightBody({ entries }: { entries: WeightEntry[] }) {
  const { settings, profile } = useAccount()
  const { goals } = useGoals()
  const unit = settings.weight_unit
  const timeZone = profile.timezone
  const latest = entries[0]
  const targetKg = goals?.find((g) => g.status === 'active' && g.type === 'body_weight')?.target_value ?? null

  const today = dayNumber(todayKey(timeZone))
  const fromDay = today - (CHART_DAYS - 1)
  const points = useMemo(
    () => movingAverage(entries, timeZone, fromDay, today).map((p) => ({ key: p.key, day: p.day, value: weightFromKg(p.avgKg, unit) })),
    [entries, timeZone, fromDay, today, unit],
  )

  return (
    <>
      <div className="weight-card__main">
        <span className="weight-card__value num">
          {formatNumber(weightFromKg(latest.weight_kg, unit))}
          <span className="metric-card__unit">{UNIT_LABEL.weight[unit]}</span>
        </span>
        <Chart
          compact
          title="Вес за 30 дней, среднее за 7 дней"
          points={points}
          fromDay={fromDay}
          toDay={today}
          formatValue={(v) => `${formatNumber(v, 1)} ${UNIT_LABEL.weight[unit]}`}
          emptyText="За 30 дней взвешиваний нет"
        />
      </div>
      <dl className="weight-card__changes">
        {[7, 30].map((days) => {
          const change = changeFromList(entries, days)
          return <ChangeRow key={days} label={`за ${days} дней`} change={change} tone={changeTone(change, latest.weight_kg, targetKg)} unit={unit} />
        })}
      </dl>
    </>
  )
}

interface ChangeRowProps {
  label: string
  change: WeightChange
  tone: 'good' | 'bad' | 'none'
  unit: WeightUnit
}

function ChangeRow({ label, change, tone, unit }: ChangeRowProps) {
  const diff = change.status === 'ok' ? Math.round(weightFromKg(change.diffKg, unit) * 10) / 10 : null
  const Arrow = diff && diff > 0 ? LuArrowUp : LuArrowDown
  return (
    <div className="weight-card__change">
      <dt>{label}</dt>
      <dd className={`num${diff && tone !== 'none' ? ` is-${tone}` : ''}`}>
        {diff === null ? (
          <span aria-label="мало данных">—</span>
        ) : (
          <>
            {diff !== 0 && <Arrow size={15} role="img" aria-label={diff > 0 ? 'больше на' : 'меньше на'} />}
            {formatNumber(Math.abs(diff), 1)} {UNIT_LABEL.weight[unit]}
          </>
        )}
      </dd>
    </div>
  )
}
