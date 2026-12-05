import { useMemo, useState, type FormEvent } from 'react'
import { LuLink2Off } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { useAuth } from '@/app/providers/AuthProvider'
import { Button, ButtonLink, InlineAlert, PasswordField, Spinner } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { PASSWORD_MIN, updatePassword, validatePassword } from '@/services/auth.service'

export default function ResetPasswordPage() {
  const auth = useAuth()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Supabase кладёт ошибку в адрес, если ссылка просрочена: #error_code=otp_expired
  const linkError = useMemo(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    return hash.get('error_code') || hash.get('error')
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const pwError = validatePassword(password, repeat)
    if (pwError) return setError(pwError)
    setBusy(true)
    try {
      await updatePassword(password)
      auth.finishRecovery()
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  if (auth.status === 'loading' && !linkError) {
    return (
      <div className="auth-card auth-card--center">
        <Spinner size={24} label="Проверяем ссылку" />
      </div>
    )
  }

  if (!auth.session || linkError) {
    return (
      <div className="auth-card auth-card--center">
        <div className="status-screen__icon is-danger">
          <LuLink2Off size={26} />
        </div>
        <h1>Ссылка не работает</h1>
        <p className="muted">Ссылка для смены пароля устарела или уже использована. Запросите новую.</p>
        <ButtonLink to="/forgot-password" variant="primary" block>
          Запросить новую ссылку
        </ButtonLink>
      </div>
    )
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <h1>Новый пароль</h1>
      <p className="muted auth-card__sub">Для {auth.email}</p>
      {error && <InlineAlert>{error}</InlineAlert>}
      <PasswordField label="Новый пароль" autoComplete="new-password" hint={`Минимум ${PASSWORD_MIN} символов.`} value={password} onChange={(e) => setPassword(e.target.value)} required />
      <PasswordField label="Повторите пароль" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
      <Button type="submit" block loading={busy}>
        Сохранить пароль
      </Button>
    </form>
  )
}
