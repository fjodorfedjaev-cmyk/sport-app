import { useState, type FormEvent } from 'react'
import { LuMailCheck } from 'react-icons/lu'
import { Link } from '@/app/router'
import { Button, ButtonLink, InlineAlert, TextField } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { isValidEmail, requestPasswordReset } from '@/services/auth.service'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!isValidEmail(email)) return setError('Введите корректную почту.')
    setBusy(true)
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <div className="auth-card auth-card--center">
        <div className="status-screen__icon">
          <LuMailCheck size={26} />
        </div>
        <h1>Письмо отправлено</h1>
        <p className="muted">Если аккаунт с адресом {email} существует, в письме будет ссылка для смены пароля.</p>
        <ButtonLink to="/login" variant="secondary" block>
          Ко входу
        </ButtonLink>
      </div>
    )
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <h1>Восстановление пароля</h1>
      <p className="muted auth-card__sub">Пришлём ссылку для смены пароля.</p>
      {error && <InlineAlert>{error}</InlineAlert>}
      <TextField label="Почта" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <Button type="submit" block loading={busy}>
        Отправить ссылку
      </Button>
      <div className="auth-card__links">
        <Link to="/login">Вспомнили пароль? Войти</Link>
      </div>
    </form>
  )
}
