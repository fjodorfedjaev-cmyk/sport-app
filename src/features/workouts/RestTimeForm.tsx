import { useState, type FormEvent } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, InlineAlert, Modal, TextField, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'

// Границы те же, что в базе (user_settings.rest_seconds)
const MIN_SEC = 15
const MAX_SEC = 600

/** «Минуты» и «Секунды»: своё время отдыха. Запоминается в настройках. */
export function RestTimeForm({ submitLabel, onSaved }: { submitLabel: string; onSaved?: (seconds: number) => void }) {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const current = settings.rest_seconds
  const [min, setMin] = useState(current === null ? '' : String(Math.floor(current / 60)))
  const [sec, setSec] = useState(current === null ? '' : String(current % 60))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 3)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!min && !sec) return setError('Введите время отдыха.')
    const total = Number(min) * 60 + Number(sec)
    if (total < MIN_SEC || total > MAX_SEC) return setError('Отдых — от 15 секунд до 10 минут.')
    setError(null)
    setBusy(true)
    try {
      if (total !== current) await saveSettings({ rest_seconds: total })
      setMin(String(Math.floor(total / 60)))
      setSec(String(total % 60))
      if (!onSaved) toast.show('Сохранено')
      onSaved?.(total)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      {error && <InlineAlert>{error}</InlineAlert>}
      <div className="rest-time">
        <TextField label="Минуты" inputMode="numeric" autoComplete="off" placeholder="0" value={min} onChange={(e) => setMin(digits(e.target.value))} />
        <TextField label="Секунды" inputMode="numeric" autoComplete="off" placeholder="0" value={sec} onChange={(e) => setSec(digits(e.target.value))} />
      </div>
      <Button type="submit" block loading={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}

interface ModalProps {
  open: boolean
  submitLabel: string
  onClose: () => void
  onSaved: (seconds: number) => void
}

export function RestTimeModal({ open, submitLabel, onClose, onSaved }: ModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Сколько отдыхать">
      <RestTimeForm submitLabel={submitLabel} onSaved={onSaved} />
    </Modal>
  )
}
