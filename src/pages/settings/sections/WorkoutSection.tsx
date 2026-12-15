import { useState } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Card, SelectField, Switch, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { formatMinSec } from '@/lib/format'
import { canVibrate } from '@/lib/restSignal'
import type { SettingsUpdate, UserSettings } from '@/types/models'

// 0:30–5:00 с шагом 15 секунд
const REST_OPTIONS = Array.from({ length: 19 }, (_, i) => 30 + i * 15)

type FlagKey = { [K in keyof UserSettings]: UserSettings[K] extends boolean ? K : never }[keyof UserSettings]

/** Таймер отдыха и экран во время тренировки. */
export function WorkoutSection() {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const save = async (patch: SettingsUpdate) => {
    setBusy(true)
    try {
      await saveSettings(patch)
      toast.show('Сохранено')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const flags: { key: FlagKey; title: string; hint?: string }[] = [
    { key: 'rest_auto_start', title: 'Запускать отдых автоматически после подхода' },
    { key: 'rest_vibrate', title: 'Вибрация', hint: canVibrate() ? undefined : 'Этот браузер не умеет вибрировать' },
    { key: 'rest_sound', title: 'Звук' },
    { key: 'keep_awake', title: 'Не гасить экран во время тренировки', hint: 'wakeLock' in navigator ? undefined : 'Этот браузер так не умеет' },
  ]

  return (
    <div className="form-stack">
      <Card>
        <SelectField
          label="Время отдыха по умолчанию"
          value={String(settings.rest_seconds)}
          disabled={busy}
          onChange={(e) => void save({ rest_seconds: Number(e.target.value) })}
          options={REST_OPTIONS.map((s) => ({ value: String(s), label: formatMinSec(s) }))}
        />
      </Card>
      <ul className="card-order">
        {flags.map((f) => (
          <li key={f.key} className="card-order__item">
            <span className="card-order__title">
              {f.title}
              {f.hint && <span className="card-order__hint muted">{f.hint}</span>}
            </span>
            <span className="card-order__controls">
              <Switch label={f.title} checked={settings[f.key]} disabled={busy} onChange={(v) => void save({ [f.key]: v })} />
            </span>
          </li>
        ))}
      </ul>
      <p className="muted">Сигнал сработает, пока приложение открыто на экране. Если заблокировать телефон, звука может не быть, но время отдыха останется правильным.</p>
    </div>
  )
}
