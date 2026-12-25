import { useState } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Switch, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { requestReview } from '@/services/reviews.service'

const TITLE = 'Еженедельный ИИ-разбор'

/**
 * Переключатель ИИ-разбора. При включении сразу просим сервер разобрать прошлую неделю
 * (один раз: сервер сам не повторяет уже сделанный разбор).
 */
export function AiReviewSetting() {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const change = async (on: boolean) => {
    setBusy(true)
    try {
      await saveSettings({ ai_review_enabled: on })
      if (on) {
        await requestReview()
        toast.show('Разбор включён. Разбор прошлой недели готовится — он появится на главной.')
      } else {
        toast.show('Разбор выключен')
      }
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ul className="card-order">
      <li className="card-order__item">
        <span className="card-order__title">
          {TITLE}
          <span className="card-order__hint muted">
            Каждый понедельник утром ИИ (Claude от компании Anthropic) разбирает прошлую неделю и даёт план на следующую. Для этого в
            Anthropic отправляются данные тренировок, веса, замеров и целей, а также возраст, рост и пол. Имя и почта не отправляются.
          </span>
        </span>
        <span className="card-order__controls">
          <Switch label={TITLE} checked={settings.ai_review_enabled} disabled={busy} onChange={(v) => void change(v)} />
        </span>
      </li>
    </ul>
  )
}
