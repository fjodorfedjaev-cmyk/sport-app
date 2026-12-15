import { useState, type ReactNode } from 'react'
import { LuPlus, LuSettings, LuShieldCheck } from 'react-icons/lu'
import { Link, isActivePath, useLocation } from '@/app/router'
import { MAIN_NAV } from '@/app/navigation'
import { useAuth } from '@/app/providers/AuthProvider'
import { useAvatarUrl } from '@/hooks/useAvatarUrl'
import { Avatar, Logo } from '@/components/ui'
import { ActiveWorkoutBar } from '@/features/workouts/ActiveWorkoutBar'
import { ActiveWorkoutProvider } from '@/features/workouts/ActiveWorkoutContext'
import { RestTimerProvider } from '@/features/workouts/RestTimerContext'
import { GoalsProvider } from '@/features/goals/GoalsContext'
import { QuickAddSheet } from './QuickAddSheet'

export function AppShell({ children }: { children: ReactNode }) {
  const [quickAdd, setQuickAdd] = useState(false)
  const { path } = useLocation()
  // На экранах записи тренировки, шаблона и цели кнопка «+» только мешает
  const hideFab = path.startsWith('/workout/') || path.startsWith('/template/') || path.startsWith('/goal/')
  return (
    <ActiveWorkoutProvider>
      <RestTimerProvider>
      <GoalsProvider>
      <div className="shell">
        <Sidebar onQuickAdd={() => setQuickAdd(true)} />
        <div className="shell__main">
          <TopBar />
          <main className="shell__content" id="content">
            {children}
          </main>
        </div>
        <BottomNav />
        <ActiveWorkoutBar variant="floating" />
        {!hideFab && (
          <button type="button" className="fab" onClick={() => setQuickAdd(true)} aria-label="Быстрое добавление">
            <LuPlus size={26} />
          </button>
        )}
        <QuickAddSheet open={quickAdd} onClose={() => setQuickAdd(false)} />
      </div>
      </GoalsProvider>
      </RestTimerProvider>
    </ActiveWorkoutProvider>
  )
}

function ProfileButton({ size = 34 }: { size?: number }) {
  const { profile } = useAuth()
  const url = useAvatarUrl(profile?.avatar_path)
  return (
    <Link to="/profile" className="profile-btn" aria-label="Профиль">
      <Avatar name={profile?.display_name} url={url} size={size} />
    </Link>
  )
}

function TopBar() {
  const { isAdmin } = useAuth()
  const { path } = useLocation()
  return (
    <header className="topbar">
      <Link to="/" className="topbar__brand" aria-label="Ур. Бога — на главную">
        <Logo size={28} withText />
      </Link>
      <div className="topbar__actions">
        {isAdmin && (
          <Link to="/admin" className={`topbar__admin${isActivePath(path, '/admin') ? ' is-active' : ''}`} aria-label="Администрирование">
            <LuShieldCheck size={20} />
          </Link>
        )}
        <Link to="/settings" aria-label="Настройки" className={`topbar__icon${isActivePath(path, '/settings') ? ' is-active' : ''}`}>
          <LuSettings size={21} />
        </Link>
        <ProfileButton />
      </div>
    </header>
  )
}

function Sidebar({ onQuickAdd }: { onQuickAdd: () => void }) {
  const { path } = useLocation()
  const { isAdmin } = useAuth()
  return (
    <aside className="sidebar" aria-label="Основная навигация">
      <Link to="/" className="sidebar__brand">
        <Logo size={32} withText />
      </Link>
      <button type="button" className="sidebar__add" onClick={onQuickAdd}>
        <LuPlus size={20} />
        <span>Добавить</span>
      </button>
      <ActiveWorkoutBar variant="sidebar" />
      <nav className="sidebar__nav">
        {MAIN_NAV.map((item) => {
          const active = isActivePath(path, item.path)
          return (
            <Link key={item.path} to={item.path} className={`sidebar__link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined} title={item.label}>
              <item.icon size={21} />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </nav>
      {isAdmin && (
        <div className="sidebar__bottom">
          <Link to="/admin" className={`sidebar__link${isActivePath(path, '/admin') ? ' is-active' : ''}`} title="Администрирование">
            <LuShieldCheck size={21} />
            <span>Администрирование</span>
          </Link>
        </div>
      )}
    </aside>
  )
}

function BottomNav() {
  const { path } = useLocation()
  return (
    <nav className="bottom-nav" aria-label="Основная навигация">
      {MAIN_NAV.map((item) => {
        const active = isActivePath(path, item.path)
        return (
          <Link key={item.path} to={item.path} className={`bottom-nav__item${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
            <item.icon size={22} />
            <span>{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
