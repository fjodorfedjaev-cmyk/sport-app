import { useState, type FormEvent } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, InlineAlert, PasswordField, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { PASSWORD_MIN, changePassword, validatePassword } from '@/services/auth.service'

export function SecuritySection() {
  const { email, session, settings } = useAccount()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!current) return setError('Введите текущий пароль.')
    const pwError = validatePassword(next, repeat)
    if (pwError) return setError(pwError)
    if (next === current) return setError('Новый пароль совпадает с текущим.')
    setBusy(true)
    try {
      await changePassword(email ?? '', current, next)
      setCurrent('')
      setNext('')
      setRepeat('')
      toast.show('Пароль изменён')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form-stack">
      <Card title="Сменить пароль">
        <form className="form-stack" onSubmit={submit} noValidate>
          {error && <InlineAlert>{error}</InlineAlert>}
          <PasswordField label="Текущий пароль" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <PasswordField label="Новый пароль" autoComplete="new-password" hint={`Минимум ${PASSWORD_MIN} символов.`} value={next} onChange={(e) => setNext(e.target.value)} />
          <PasswordField label="Повторите новый пароль" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          <Button type="submit" loading={busy}>
            Сменить пароль
          </Button>
        </form>
      </Card>
      <Card className="kv">
        <div className="kv__row">
          <span className="muted">Последний вход</span>
          <b className="num">{formatDateTime(session.user.last_sign_in_at, settings.time_format === '12h')}</b>
        </div>
      </Card>
      <p className="muted form-note">Если подозреваете, что кто-то знает ваш пароль, смените его и выйдите на всех устройствах в разделе «Аккаунт».</p>
    </div>
  )
}
