import { useMemo, useState } from 'react'
import { LuPlus, LuScale } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, EmptyState, ErrorState, Segmented, Skeleton } from '@/components/ui'
import { WeightChart } from '@/features/body/WeightChart'
import { WeightFormModal } from '@/features/body/WeightFormModal'
import { changeFromList, dailyAverages, groupByDay, type WeightChange } from '@/features/body/weightStats'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, dayNumber, formatDayLabel, formatDayTime, formatTime, todayKey } from '@/lib/dates'
import { formatNumber, formatSigned } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { listWeights } from '@/services/weight.service'
import type { WeightEntry, WeightUnit } from '@/types/models'

type Period = '30' | '90' | '365'
const PERIODS: { value: Period; label: string }[] = [
  { value: '30', label: '30 дней' },
  { value: '90', label: '90 дней' },
  { value: '365', label: 'Год' },
]
const GROUPS_STEP = 30

export default function WeightTab() {
  const { settings, profile } = useAccount()
  const { data, error, loading, reload } = useAsync(listWeights, [])
  useDataChange('weight', () => void reload())

  const [form, setForm] = useState<{ open: boolean; entry: WeightEntry | null }>({ open: false, entry: null })
  const openAdd = () => setForm({ open: true, entry: null })
  const openEdit = (entry: WeightEntry) => setForm({ open: true, entry })

  const modal = <WeightFormModal open={form.open} entry={form.entry} onClose={() => setForm({ open: false, entry: null })} />

  if (loading && !data) return <WeightSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />

  if (!data || data.length === 0) {
    return (
      <>
        <EmptyState
          icon={<LuScale size={26} />}
          title="Взвешиваний пока нет"
          text="Каждое взвешивание сохранится в истории — так будет видна динамика."
          action={
            <Button icon={<LuPlus size={18} />} onClick={openAdd}>
              Добавить взвешивание
            </Button>
          }
        />
        {modal}
      </>
    )
  }

  return (
    <div className="body-tab">
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      <Summary entries={data} unit={settings.weight_unit} timeZone={profile.timezone} hour12={settings.time_format === '12h'} onAdd={openAdd} />
      <ChartCard entries={data} unit={settings.weight_unit} timeZone={profile.timezone} />
      <History entries={data} unit={settings.weight_unit} timeZone={profile.timezone} hour12={settings.time_format === '12h'} onOpen={openEdit} />
      {modal}
    </div>
  )
}

function WeightSkeleton() {
  return (
    <div className="body-tab" aria-busy="true" aria-label="Загрузка">
      <Skeleton height={132} radius={18} />
      <Skeleton height={260} radius={18} />
      <Skeleton height={56} radius={14} />
      <Skeleton height={56} radius={14} />
    </div>
  )
}

interface ViewProps {
  entries: WeightEntry[]
  unit: WeightUnit
  timeZone: string
}

function Summary({ entries, unit, timeZone, hour12, onAdd }: ViewProps & { hour12: boolean; onAdd: () => void }) {
  const latest = entries[0]
  const week = changeFromList(entries, 7)
  const month = changeFromList(entries, 30)
  return (
    <Card className="weight-summary">
      <div className="weight-summary__main">
        <span className="weight-summary__label">Текущий вес</span>
        <div className="weight-summary__value num">
          {formatNumber(weightFromKg(latest.weight_kg, unit))}
          <span className="weight-summary__unit">{UNIT_LABEL.weight[unit]}</span>
        </div>
        <span className="weight-summary__date muted">{formatDayTime(latest.measured_at, timeZone, hour12)}</span>
      </div>
      <div className="weight-summary__changes">
        <ChangeStat label="За 7 дней" change={week} unit={unit} />
        <ChangeStat label="За 30 дней" change={month} unit={unit} />
      </div>
      <Button icon={<LuPlus size={18} />} onClick={onAdd} className="weight-summary__add">
        Добавить взвешивание
      </Button>
    </Card>
  )
}

function ChangeStat({ label, change, unit }: { label: string; change: WeightChange; unit: WeightUnit }) {
  return (
    <div className="change-stat">
      <span className="change-stat__label">{label}</span>
      {change.status === 'ok' ? (
        <span className="change-stat__value num">
          {formatSigned(weightFromKg(change.diffKg, unit))} {UNIT_LABEL.weight[unit]}
        </span>
      ) : (
        <span className="change-stat__value is-empty">мало данных</span>
      )}
    </div>
  )
}

function ChartCard({ entries, unit, timeZone }: ViewProps) {
  const [period, setPeriod] = useState<Period>('30')
  const days = Number(period)
  const today = dayNumber(todayKey(timeZone))
  const fromDay = today - (days - 1)
  const points = useMemo(
    () => dailyAverages(entries, timeZone, fromDay).map((p) => ({ day: p.day, key: p.key, value: weightFromKg(p.avgKg, unit) })),
    [entries, timeZone, fromDay, unit],
  )
  return (
    <Card title="Динамика" className="chart-card" action={<Segmented label="Период графика" hideLabel value={period} onChange={setPeriod} options={PERIODS} />}>
      <WeightChart points={points} fromDay={fromDay} toDay={today} unit={UNIT_LABEL.weight[unit]} withYear={days > 90} />
    </Card>
  )
}

function History({ entries, unit, timeZone, hour12, onOpen }: ViewProps & { hour12: boolean; onOpen: (e: WeightEntry) => void }) {
  const groups = useMemo(() => groupByDay(entries, timeZone), [entries, timeZone])
  const [shown, setShown] = useState(GROUPS_STEP)
  const label = UNIT_LABEL.weight[unit]

  return (
    <section className="history" aria-labelledby="weight-history">
      <h2 id="weight-history" className="history__title">
        История
      </h2>
      {groups.slice(0, shown).map((g) => {
        const avg = g.items.reduce((s, e) => s + e.weight_kg, 0) / g.items.length
        return (
          <div key={g.key} className="history__day">
            <div className="history__day-head">
              <span>{formatDayLabel(g.key, timeZone)}</span>
              {g.items.length > 1 && (
                <span className="muted num">
                  среднее {formatNumber(weightFromKg(avg, unit))} {label}
                </span>
              )}
            </div>
            <ul className="history__list">
              {g.items.map((e) => (
                <li key={e.id}>
                  <button type="button" className="entry-row" onClick={() => onOpen(e)} aria-label={`Изменить взвешивание ${formatTime(e.measured_at, timeZone, hour12)}`}>
                    <span className="entry-row__time num">{formatTime(e.measured_at, timeZone, hour12)}</span>
                    <span className="entry-row__main">
                      <span className="entry-row__value num">
                        {formatNumber(weightFromKg(e.weight_kg, unit))} <span className="muted">{label}</span>
                      </span>
                      {e.note && <span className="entry-row__note">{e.note}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {groups.length > shown && (
        <Button variant="secondary" block onClick={() => setShown((n) => n + GROUPS_STEP)}>
          Показать ещё
        </Button>
      )}
      <p className="history__total muted">
        Всего взвешиваний: {entries.length}
        {` · первое: ${formatDayLabel(dayKey(entries[entries.length - 1].measured_at, timeZone), timeZone)}`}
      </p>
    </section>
  )
}
