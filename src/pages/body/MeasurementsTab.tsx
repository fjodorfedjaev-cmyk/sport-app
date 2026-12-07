import { useMemo, useState } from 'react'
import { LuPlus, LuRuler } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { MeasurementFormModal, measurementSuffix, measurementToDisplay } from '@/features/body/MeasurementFormModal'
import { MEASUREMENT_FIELDS, type MeasurementFieldDef } from '@/features/body/measurementFields'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel, formatDayTime } from '@/lib/dates'
import { formatNumber, formatSigned } from '@/lib/format'
import { listMeasurements } from '@/services/measurements.service'
import type { BodyMeasurement, LengthUnit } from '@/types/models'

const ROWS_STEP = 40

interface Latest {
  def: MeasurementFieldDef
  value: number
  at: string
  prev: number | null
}

/** Последнее и предыдущее значение каждого замера, который хоть раз вводился. */
function latestValues(entries: BodyMeasurement[]): Latest[] {
  const out: Latest[] = []
  for (const def of MEASUREMENT_FIELDS) {
    let latest: Latest | null = null
    for (const e of entries) {
      const v = e[def.key]
      if (v === null) continue
      if (!latest) latest = { def, value: v, at: e.measured_at, prev: null }
      else {
        latest.prev = v
        break
      }
    }
    if (latest) out.push(latest)
  }
  return out
}

export default function MeasurementsTab() {
  const { settings, profile } = useAccount()
  const { data, error, loading, reload } = useAsync(listMeasurements, [])
  useDataChange('measurements', () => void reload())
  const [form, setForm] = useState<{ open: boolean; entry: BodyMeasurement | null }>({ open: false, entry: null })
  const [shown, setShown] = useState(ROWS_STEP)
  const latest = useMemo(() => latestValues(data ?? []), [data])

  const unit = settings.length_unit
  const tz = profile.timezone
  const hour12 = settings.time_format === '12h'
  const openAdd = () => setForm({ open: true, entry: null })
  const modal = <MeasurementFormModal open={form.open} entry={form.entry} onClose={() => setForm({ open: false, entry: null })} />

  if (loading && !data) {
    return (
      <div className="body-tab" aria-busy="true" aria-label="Загрузка">
        <div className="measure-cards">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={104} radius={18} />
          ))}
        </div>
        <Skeleton height={64} radius={14} />
      </div>
    )
  }
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />

  if (!data || data.length === 0) {
    return (
      <>
        <EmptyState
          icon={<LuRuler size={26} />}
          title="Замеров пока нет"
          text="Обхват груди, талии, рук и другие замеры тела. Заполняйте только то, что измерили."
          action={
            <Button icon={<LuPlus size={18} />} onClick={openAdd}>
              Добавить замеры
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
      <div className="panel-head">
        <h2 className="history__title">Последние значения</h2>
        <Button size="sm" icon={<LuPlus size={16} />} onClick={openAdd}>
          Добавить замеры
        </Button>
      </div>
      <div className="measure-cards">
        {latest.map((l) => (
          <LatestCard key={l.def.key} item={l} unit={unit} timeZone={tz} />
        ))}
      </div>

      <section className="history" aria-labelledby="measure-history">
        <h2 id="measure-history" className="history__title">
          История
        </h2>
        <ul className="history__list">
          {data.slice(0, shown).map((e) => (
            <li key={e.id}>
              <button type="button" className="entry-row entry-row--stacked" onClick={() => setForm({ open: true, entry: e })}>
                <span className="entry-row__time">{formatDayTime(e.measured_at, tz, hour12)}</span>
                <span className="entry-row__values">
                  {MEASUREMENT_FIELDS.filter((f) => e[f.key] !== null).map((f) => (
                    <span key={f.key} className="value-chip">
                      <span className="muted">{f.label}</span>{' '}
                      <b className="num">
                        {formatNumber(measurementToDisplay(f, e[f.key] as number, unit))}
                      </b>{' '}
                      <span className="muted">{measurementSuffix(f, unit)}</span>
                    </span>
                  ))}
                </span>
                {e.note && <span className="entry-row__note">{e.note}</span>}
              </button>
            </li>
          ))}
        </ul>
        {data.length > shown && (
          <Button variant="secondary" block onClick={() => setShown((n) => n + ROWS_STEP)}>
            Показать ещё
          </Button>
        )}
      </section>
      {modal}
    </div>
  )
}

function LatestCard({ item, unit, timeZone }: { item: Latest; unit: LengthUnit; timeZone: string }) {
  const { def } = item
  const suffix = measurementSuffix(def, unit)
  const value = measurementToDisplay(def, item.value, unit)
  const diff = item.prev === null ? null : value - measurementToDisplay(def, item.prev, unit)
  return (
    <Card className="measure-card">
      <span className="measure-card__label">{def.label}</span>
      <span className="measure-card__value num">
        {formatNumber(value)}
        <span className="measure-card__unit">{suffix}</span>
      </span>
      <span className="measure-card__change num">{diff === null ? 'первый замер' : `${formatSigned(diff)} ${suffix} к прошлому`}</span>
      <span className="measure-card__date muted">{formatDayLabel(dayKey(item.at, timeZone), timeZone)}</span>
    </Card>
  )
}
