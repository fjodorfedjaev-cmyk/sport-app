import { useState } from 'react'
import { LuBan, LuCircleAlert } from 'react-icons/lu'
import { useAuth } from '@/app/providers/AuthProvider'
import { Button, Logo, Spinner } from '@/components/ui'

export function SplashScreen() {
  return (
    <div className="status-screen" aria-busy="true">
      <div className="status-screen__logo">
        <Logo size={56} />
      </div>
      <Spinner size={22} label="Загрузка" />
    </div>
  )
}

export function BlockedScreen() {
  const { signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  return (
    <div className="status-screen">
      <div className="status-screen__icon is-danger">
        <LuBan size={28} />
      </div>
      <h1>Доступ приостановлен</h1>
      <p className="muted">Администратор ограничил доступ к этому аккаунту.</p>
      <Button
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true)
          await signOut().finally(() => setBusy(false))
        }}
      >
        Выйти
      </Button>
    </div>
  )
}

export function FatalScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { signOut } = useAuth()
  return (
    <div className="status-screen">
      <div className="status-screen__icon is-danger">
        <LuCircleAlert size={28} />
      </div>
      <h1>Не удалось загрузить данные</h1>
      <p className="muted">{message}</p>
      <div className="status-screen__actions">
        <Button onClick={onRetry}>Повторить</Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Выйти
        </Button>
      </div>
    </div>
  )
}
