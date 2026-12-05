import { useState, type FormEvent } from 'react'
import { Link, useSearchParam } from '@/app/router'
import { Button, InlineAlert, PasswordField, TextField } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { isValidEmail, signIn } from '@/services/auth.service'

export default function LoginPage() {
  const reset = useSearchParam('reset')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!isValidEmail(email)) return setError('Введите корректную почту.')
    if (!password) return setError('Введите пароль.')
    setBusy(true)
    try {
      await signIn(email, password)
      // Переход выполнит роутер, когда появится сессия
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <h1>Вход</h1>
      {reset === 'done' && <InlineAlert tone="accent">Пароль обновлён. Войдите с новым паролем.</InlineAlert>}
      {error && <InlineAlert>{error}</InlineAlert>}
      <TextField label="Почта" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <PasswordField label="Пароль" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <Button type="submit" block loading={busy}>
        Войти
      </Button>
      <div className="auth-card__links">
        <Link to="/forgot-password">Забыли пароль?</Link>
      </div>
      <p className="auth-card__note muted">Регистрация — только по приглашению.</p>
    </form>
  )
}
