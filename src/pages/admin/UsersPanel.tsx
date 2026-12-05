import { useState } from 'react'
import { LuUsers } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Skeleton, useToast } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { listUsers, setUserBlocked, setUserRole } from '@/services/admin.service'
import type { AdminUserRow } from '@/types/models'

type PendingAction = { user: AdminUserRow; kind: 'block' | 'unblock' | 'make_admin' | 'make_user' }

const ACTION_TEXT: Record<PendingAction['kind'], { title: string; text: string; confirm: string; danger?: boolean }> = {
  block: { title: 'Заблокировать доступ?', text: 'Пользователь сразу потеряет доступ к своим данным и не сможет войти. Данные сохранятся.', confirm: 'Заблокировать', danger: true },
  unblock: { title: 'Вернуть доступ?', text: 'Пользователь снова сможет входить в приложение.', confirm: 'Вернуть доступ' },
  make_admin: { title: 'Сделать администратором?', text: 'Администратор может приглашать людей и управлять доступом. Спортивные данные других он не видит.', confirm: 'Сделать админом' },
  make_user: { title: 'Снять права администратора?', text: 'Пользователь останется в приложении с обычными правами.', confirm: 'Снять права', danger: true },
}

export function UsersPanel() {
  const { session } = useAccount()
  const { data, error, loading, reload } = useAsync(listUsers)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const toast = useToast()

  const run = async () => {
    if (!pending) return
    const { user, kind } = pending
    try {
      if (kind === 'block' || kind === 'unblock') await setUserBlocked(user.user_id, kind === 'block')
      else await setUserRole(user.user_id, kind === 'make_admin' ? 'admin' : 'user')
      toast.show('Готово')
      void reload()
    } catch (e) {
      toast.show(errorMessage(e), 'error')
    }
  }

  if (loading && !data) {
    return (
      <div className="form-stack">
        <Skeleton height={72} radius={14} />
        <Skeleton height={72} radius={14} />
      </div>
    )
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data?.length) return <EmptyState icon={<LuUsers size={24} />} title="Пользователей нет" />

  return (
    <>
      <ul className="rows">
        {data.map((u) => {
          const self = u.user_id === session.user.id
          return (
            <li key={u.user_id} className="row-card">
              <div className="row-card__main">
                <div className="row-card__title">
                  {u.display_name ?? 'Без имени'} {self && <span className="muted">(вы)</span>}
                </div>
                <div className="row-card__sub muted">
                  {u.email} · с {formatDate(u.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}
                </div>
                <div className="row-card__badges">
                  <Badge tone={u.role === 'admin' ? 'accent' : 'neutral'}>{u.role === 'admin' ? 'Админ' : 'Пользователь'}</Badge>
                  {u.is_blocked && <Badge tone="danger">Заблокирован</Badge>}
                </div>
              </div>
              {!self && (
                <div className="row-card__actions">
                  <Button variant="ghost" size="sm" onClick={() => setPending({ user: u, kind: u.role === 'admin' ? 'make_user' : 'make_admin' })}>
                    {u.role === 'admin' ? 'Снять админа' : 'Сделать админом'}
                  </Button>
                  <Button variant={u.is_blocked ? 'secondary' : 'ghost'} size="sm" onClick={() => setPending({ user: u, kind: u.is_blocked ? 'unblock' : 'block' })}>
                    {u.is_blocked ? 'Разблокировать' : 'Заблокировать'}
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {pending && (
        <ConfirmDialog
          open
          title={ACTION_TEXT[pending.kind].title}
          text={
            <>
              <b>{pending.user.display_name ?? pending.user.email}</b>. {ACTION_TEXT[pending.kind].text}
            </>
          }
          confirmLabel={ACTION_TEXT[pending.kind].confirm}
          danger={ACTION_TEXT[pending.kind].danger}
          onConfirm={run}
          onClose={() => setPending(null)}
        />
      )}
    </>
  )
}
