import { useMemo, useState } from 'react'
import { LuPlus, LuScale } from 'react-icons/lu'
import { Link } from '@/app/router'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, Chart, ErrorState, Skeleton } from '@/components/ui'
import { WeightChangeValue } from '@/features/body/WeightChangeValue'
import { WeightFormModal } from '@/features/body/WeightFormModal'
import { movingAverage, periodStartIso } from '@/features/body/weightStats'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayNumber, formatDayTime, todayKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { WEIGHT_CHANGE_DAYS } from '@/lib/weightChange'
import { listWeightsWithBaseline } from '@/services/weight.service'
import type { WeightEntry } from '@/types/models'

const CHART_DAYS = 30
// Хватает и на изменение за 30 дней, и на среднее в начале графика; ещё день — чтобы первый день вошёл целиком
const LOAD_DAYS = WEIGHT_CHANGE_DAYS + 1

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
  const unit = settings.weight_unit
  const timeZone = profile.timezone
  const latest = entries[0]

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
        {([7, 30] as const).map((days) => (
          <div key={days} className="weight-card__change">
            <dt>за {days} дней</dt>
            <dd>
              <WeightChangeValue entries={entries} period={days} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}
