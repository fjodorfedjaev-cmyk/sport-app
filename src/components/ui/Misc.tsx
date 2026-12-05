import type { ReactNode } from 'react'
import { LuChevronRight } from 'react-icons/lu'
import { Link } from '@/app/router'
import { initials } from '@/lib/format'

export function Logo({ size = 28, withText = false }: { size?: number; withText?: boolean }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="14" fill="var(--c-card)" stroke="var(--c-border)" strokeWidth="2" />
        <path d="M18 30 32 18l14 12" fill="none" stroke="var(--c-accent)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18 44 32 32l14 12" fill="none" stroke="var(--c-accent)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" opacity=".45" />
      </svg>
      {withText && <span className="logo__text">Ур. Бога</span>}
    </span>
  )
}

export function Avatar({ name, url, size = 36 }: { name: string | null | undefined; url?: string | null; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {url ? <img src={url} alt="" width={size} height={size} /> : initials(name)}
    </span>
  )
}

interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="page-header">
      <div className="page-header__text">
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  )
}

interface ListRowProps {
  icon?: ReactNode
  title: string
  subtitle?: string
  to?: string
  end?: ReactNode
  danger?: boolean
}

/** Строка списка: ссылка (с шевроном) или статичная строка с элементом справа. */
export function ListRow({ icon, title, subtitle, to, end, danger }: ListRowProps) {
  const content = (
    <>
      {icon && <span className="list-row__icon" aria-hidden="true">{icon}</span>}
      <span className="list-row__text">
        <span className={`list-row__title${danger ? ' is-danger' : ''}`}>{title}</span>
        {subtitle && <span className="list-row__sub">{subtitle}</span>}
      </span>
      {end ?? (to ? <LuChevronRight className="list-row__chev" size={18} aria-hidden="true" /> : null)}
    </>
  )
  return to ? (
    <Link to={to} className="list-row list-row--link">
      {content}
    </Link>
  ) : (
    <div className="list-row">{content}</div>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <div className="list">{children}</div>
}
