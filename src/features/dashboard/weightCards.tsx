import { useState, type ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { LuPlus, LuScale, LuTrendingUp } from 'react-icons/lu'
import { Link } from '@/app/router'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, Skeleton } from '@/components/ui'
import { WeightFormModal } from '@/features/body/WeightFormModal'
import { computeChange, periodStartIso } from '@/features/body/weightStats'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { formatDayTime } from '@/lib/dates'
import { formatNumber, formatSigned } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { getLatestWeight, getWeightAtOrBefore } from '@/services/weight.service'

// Карточки главной про вес. Каждая сама загружает свои данные:
// ошибка или задержка одной не мешает остальным.

interface ShellProps {
  title: string
  icon: IconType
  value: ReactNode
  hint: ReactNode
  empty?: boolean
  to?: string
}

export function MetricShell({ title, icon: Icon, value, hint, empty, to }: ShellProps) {
  return (
    <Card className="metric-card" padded>
      <div className="metric-card__head">
        <span className="metric-card__icon" aria-hidden="true">
          <Icon size={16} />
        </span>
        {to ? (
          <Link to={to} className="metric-card__label metric-card__link">
            {title}
          </Link>
        ) : (
          <span className="metric-card__label">{title}</span>
        )}
      </div>
      <div className={`metric-card__value num${empty ? ' is-empty' : ''}`}>{value}</div>
      <div className="metric-card__hint">{hint}</div>
    </Card>
  )
}

export const LOADING_VALUE = <Skeleton height={34} width="70%" radius={8} />

export function RetryHint({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      Не удалось загрузить.{' '}
      <button type="button" className="text-btn" onClick={onRetry}>
        Повторить
      </button>
    </>
  )
}

export function CurrentWeightCard() {
  const { settings, profile } = useAccount()
  const { data, error, loading, reload } = useAsync(getLatestWeight, [])
  useDataChange('weight', () => void reload())
  const [adding, setAdding] = useState(false)
  const unit = settings.weight_unit
  const title = 'Текущий вес'

  if (loading && data === null && !error) return <MetricShell title={title} icon={LuScale} value={LOADING_VALUE} hint="Загрузка…" />
  if (error) return <MetricShell title={title} icon={LuScale} value="—" empty hint={<RetryHint onRetry={() => void reload()} />} />

  if (!data) {
    return (
      <>
        <MetricShell
          title={title}
          icon={LuScale}
          value="—"
          empty
          hint={
            <Button size="sm" variant="secondary" icon={<LuPlus size={16} />} onClick={() => setAdding(true)} className="metric-card__action">
              Добавить взвешивание
            </Button>
          }
        />
        <WeightFormModal open={adding} onClose={() => setAdding(false)} />
      </>
    )
  }

  return (
    <MetricShell
      title={title}
      icon={LuScale}
      to="/body/weight"
      value={
        <>
          {formatNumber(weightFromKg(data.weight_kg, unit))}
          <span className="metric-card__unit">{UNIT_LABEL.weight[unit]}</span>
        </>
      }
      hint={formatDayTime(data.measured_at, profile.timezone, settings.time_format === '12h')}
    />
  )
}

const CHANGE_DAYS = 30

async function loadChange() {
  const now = Date.now()
  const [latest, baseline] = await Promise.all([getLatestWeight(), getWeightAtOrBefore(periodStartIso(CHANGE_DAYS, now))])
  return computeChange(latest, baseline, CHANGE_DAYS, now)
}

export function WeightChangeCard() {
  const { settings } = useAccount()
  const { data, error, loading, reload } = useAsync(loadChange, [])
  useDataChange('weight', () => void reload())
  const unit = settings.weight_unit
  const title = 'Изменение веса'

  if (loading && data === null && !error) return <MetricShell title={title} icon={LuTrendingUp} value={LOADING_VALUE} hint="Загрузка…" />
  if (error) return <MetricShell title={title} icon={LuTrendingUp} value="—" empty hint={<RetryHint onRetry={() => void reload()} />} />

  if (!data || data.status !== 'ok') {
    return <MetricShell title={title} icon={LuTrendingUp} value="—" empty hint="Мало данных: нужны взвешивания сейчас и 30 дней назад" />
  }

  return (
    <MetricShell
      title={title}
      icon={LuTrendingUp}
      to="/body/weight"
      value={
        <>
          {formatSigned(weightFromKg(data.diffKg, unit))}
          <span className="metric-card__unit">{UNIT_LABEL.weight[unit]}</span>
        </>
      }
      hint="за 30 дней"
    />
  )
}
