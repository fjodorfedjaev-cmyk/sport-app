import { useEffect, useState, type FormEvent } from 'react'
import { LuMailCheck, LuTicketX } from 'react-icons/lu'
import { Link } from '@/app/router'
import type { PageProps } from '@/app/routes'
import { Button, ButtonLink, InlineAlert, PasswordField, Spinner, TextField } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { checkInvitation } from '@/services/admin.service'
import { PASSWORD_MIN, isValidEmail, signUpWithInvite, validatePassword } from '@/services/auth.service'
import type { InvitationCheck } from '@/types/models'

const STATUS_TEXT: Record<string, string> = {
  invalid: 'Ссылка-приглашение недействительна.',
  used: 'Это приглашение уже использовано.',
  expired: 'Срок действия приглашения истёк.',
  revoked: 'Приглашение отозвано.',
}

export default function InvitePage({ params }: PageProps) {
  const token = params.token ?? ''
  const [check, setCheck] = useState<InvitationCheck | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsConfirm, setNeedsConfirm] = useState(false)

  const load = () => {
    setCheckError(null)
    setCheck(null)
    checkInvitation(token)
      .then((res) => {
        setCheck(res)
        if (res.status === 'valid' && res.email) setEmail(res.email)
      })
      .catch((e) => setCheckError(errorMessage(e)))
  }

  useEffect(load, [token])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!name.trim()) return setError('Введите имя или псевдоним.')
    if (name.trim().length > 40) return setError('Имя — не длиннее 40 символов.')
    if (!isValidEmail(email)) return setError('Введите корректную почту.')
    const pwError = validatePassword(password, repeat)
    if (pwError) return setError(pwError)
    setBusy(true)
    try {
      const signedIn = await signUpWithInvite({ token, email, password, displayName: name })
      if (!signedIn) setNeedsConfirm(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (checkError) {
    return (
      <div className="auth-card">
        <InlineAlert>{checkError}</InlineAlert>
        <Button variant="secondary" block onClick={load}>
          Повторить
        </Button>
      </div>
    )
  }

  if (!check) {
    return (
      <div className="auth-card auth-card--center">
        <Spinner size={24} label="Проверяем приглашение" />
      </div>
    )
  }

  if (check.status !== 'valid') {
    return (
      <div className="auth-card auth-card--center">
        <div className="status-screen__icon is-danger">
          <LuTicketX size={26} />
        </div>
        <h1>Приглашение не работает</h1>
        <p className="muted">{STATUS_TEXT[check.status]} Попросите новое у администратора.</p>
        <ButtonLink to="/login" variant="secondary" block>
          Ко входу
        </ButtonLink>
      </div>
    )
  }

  if (needsConfirm) {
    return (
      <div className="auth-card auth-card--center">
        <div className="status-screen__icon">
          <LuMailCheck size={26} />
        </div>
        <h1>Проверьте почту</h1>
        <p className="muted">
          Мы отправили письмо на <b>{email}</b>. Перейдите по ссылке из него, чтобы подтвердить адрес и войти.
        </p>
        <ButtonLink to="/login" variant="secondary" block>
          Ко входу
        </ButtonLink>
      </div>
    )
  }

  return (
    <form className="auth-card" onSubmit={submit} noValidate>
      <h1>Регистрация</h1>
      <p className="muted auth-card__sub">Приглашение действует до {formatDate(check.expires_at, { day: 'numeric', month: 'long' })}.</p>
      {error && <InlineAlert>{error}</InlineAlert>}
      <TextField label="Имя или псевдоним" autoComplete="nickname" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} required />
      <TextField
        label="Почта"
        type="email"
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        readOnly={Boolean(check.email)}
        hint={check.email ? 'Приглашение выдано на эту почту.' : undefined}
        required
      />
      <PasswordField label="Пароль" autoComplete="new-password" hint={`Минимум ${PASSWORD_MIN} символов.`} value={password} onChange={(e) => setPassword(e.target.value)} required />
      <PasswordField label="Повторите пароль" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
      <Button type="submit" block loading={busy}>
        Создать аккаунт
      </Button>
      <div className="auth-card__links">
        <Link to="/login">Уже есть аккаунт? Войти</Link>
      </div>
    </form>
  )
}
