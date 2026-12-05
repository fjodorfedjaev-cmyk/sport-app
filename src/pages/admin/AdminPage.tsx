import { LuTicket, LuUsers } from 'react-icons/lu'
import { Link, Redirect } from '@/app/router'
import type { PageProps } from '@/app/routes'
import { PageHeader } from '@/components/ui'
import { InvitationsPanel } from './InvitationsPanel'
import { UsersPanel } from './UsersPanel'

// Админка управляет только доступом: приглашения, роли, блокировка.
// Спортивные данные других пользователей сюда не попадают — база их не отдаёт.
const TABS = [
  { id: 'invitations', label: 'Приглашения', icon: LuTicket, component: InvitationsPanel },
  { id: 'users', label: 'Пользователи', icon: LuUsers, component: UsersPanel },
]

export default function AdminPage({ params }: PageProps) {
  const active = TABS.find((t) => t.id === params.tab)
  if (!active) return <Redirect to="/admin/invitations" />
  const Panel = active.component
  return (
    <div className="section-page">
      <PageHeader title="Администрирование" subtitle="Доступ к приложению. Спортивные данные пользователей здесь не видны." />
      <nav className="tabs" aria-label="Администрирование">
        {TABS.map((t) => (
          <Link key={t.id} to={`/admin/${t.id}`} replace className={`tabs__item${t.id === active.id ? ' is-active' : ''}`} aria-current={t.id === active.id ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      <Panel />
    </div>
  )
}
