import { useState, type FormEvent } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Badge, Button, Card, InlineAlert, TextField, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { changeEmail, isValidEmail } from '@/services/auth.service'

export function AccountSection() {
  const { email, access, signOut, session } = useAccount()
  const toast = useToast()
  const [newEmail, setNewEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const pendingEmail = session.user.new_email

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!isValidEmail(newEmail)) return setError('Введите корректную почту.')
    if (newEmail.trim().toLowerCase() === email?.toLowerCase()) return setError('Это ваша текущая почта.')
    setBusy(true)
    try {
      await changeEmail(newEmail)
      setSent(true)
      setNewEmail('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const signOutEverywhere = async () => {
    setSigningOut(true)
    try {
      await signOut('global')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
      setSigningOut(false)
    }
  }

  return (
    <div className="form-stack">
      <Card className="kv">
        <div className="kv__row">
          <span className="muted">Почта</span>
          <b>{email}</b>
        </div>
        <div className="kv__row">
          <span className="muted">Роль</span>
          <Badge tone={access?.role === 'admin' ? 'accent' : 'neutral'}>{access?.role === 'admin' ? 'Администратор' : 'Пользователь'}</Badge>
        </div>
      </Card>

      <Card title="Сменить почту">
        <form className="form-stack" onSubmit={submit} noValidate>
          {sent && <InlineAlert tone="accent">Письма для подтверждения отправлены. Почта сменится после перехода по ссылке.</InlineAlert>}
          {pendingEmail && !sent && <InlineAlert tone="warning">Ожидает подтверждения: {pendingEmail}</InlineAlert>}
          {error && <InlineAlert>{error}</InlineAlert>}
          <TextField label="Новая почта" type="email" inputMode="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <Button type="submit" variant="secondary" loading={busy} disabled={!newEmail}>
            Отправить подтверждение
          </Button>
        </form>
      </Card>

      <Card title="Выход">
        <div className="button-col">
          <Button variant="secondary" block onClick={() => void signOut()}>
            Выйти на этом устройстве
          </Button>
          <Button variant="ghost" block loading={signingOut} onClick={signOutEverywhere}>
            Выйти на всех устройствах
          </Button>
        </div>
      </Card>
    </div>
  )
}
