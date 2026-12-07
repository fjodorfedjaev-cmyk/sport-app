import { useState } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Switch, useToast } from '@/components/ui'
import { ALL_MEASUREMENT_KEYS, MEASUREMENT_FIELDS } from '@/features/body/measurementFields'
import { errorMessage } from '@/lib/errors'
import type { MeasurementField } from '@/types/models'

/** Какие замеры показывать в форме добавления. Хотя бы один должен остаться включённым. */
export function MeasurementsSection() {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const enabled = settings.measurement_fields

  const toggle = async (key: MeasurementField, on: boolean) => {
    const next = ALL_MEASUREMENT_KEYS.filter((k) => (k === key ? on : enabled.includes(k)))
    if (next.length === 0) {
      toast.show('Оставьте включённым хотя бы один замер', 'error')
      return
    }
    setBusy(true)
    try {
      await saveSettings({ measurement_fields: next })
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form-stack">
      <p className="muted">
        Выберите, какие замеры показывать в форме добавления. Уже введённые значения не удаляются и остаются в истории.
      </p>
      <ul className="card-order">
        {MEASUREMENT_FIELDS.map((f) => {
          const on = enabled.includes(f.key)
          const last = on && enabled.length === 1
          return (
            <li key={f.key} className={`card-order__item${on ? '' : ' is-hidden'}`}>
              <span className="card-order__title">
                {f.label}
                {last && <span className="card-order__hint muted">последний включённый</span>}
              </span>
              <span className="card-order__controls">
                <Switch label={`Показывать: ${f.label}`} checked={on} disabled={busy || last} onChange={(v) => void toggle(f.key, v)} />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
