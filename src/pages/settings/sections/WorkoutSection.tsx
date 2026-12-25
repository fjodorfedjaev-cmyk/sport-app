import { useState } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Card, Switch, useToast } from '@/components/ui'
import { RestTimeForm } from '@/features/workouts/RestTimeForm'
import { AiReviewSetting } from './AiReviewSetting'
import { errorMessage } from '@/lib/errors'
import { canVibrate } from '@/lib/vibrate'
import type { SettingsUpdate, UserSettings } from '@/types/models'

type FlagKey = Exclude<{ [K in keyof UserSettings]: UserSettings[K] extends boolean ? K : never }[keyof UserSettings], 'ai_review_enabled'>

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
    { key: 'keep_awake', title: 'Не гасить экран во время тренировки', hint: 'wakeLock' in navigator ? undefined : 'Этот браузер так не умеет' },
  ]

  return (
    <div className="form-stack">
      <Card>
        <p className="rest-time__title">Время отдыха между подходами</p>
        <RestTimeForm submitLabel="Сохранить" />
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
      <p className="muted">Вибрация сработает, пока приложение открыто на экране. Если заблокировать телефон, её может не быть, но время отдыха останется правильным.</p>
      <AiReviewSetting />
    </div>
  )
}
