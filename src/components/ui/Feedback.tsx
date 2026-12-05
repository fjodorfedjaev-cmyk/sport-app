import type { ReactNode } from 'react'
import { LuCircleAlert, LuRefreshCw } from 'react-icons/lu'
import { Button } from './Button'

export { Spinner } from './Spinner'

export function Skeleton({ height = 16, width = '100%', radius }: { height?: number; width?: number | string; radius?: number }) {
  return <span className="skeleton" style={{ height, width, borderRadius: radius }} aria-hidden="true" />
}

export function PageSkeleton() {
  return (
    <div className="page-skeleton" aria-busy="true" aria-label="Загрузка">
      <Skeleton height={28} width="45%" />
      <Skeleton height={44} radius={12} />
      <div className="page-skeleton__grid">
        <Skeleton height={112} radius={14} />
        <Skeleton height={112} radius={14} />
      </div>
      <Skeleton height={160} radius={14} />
    </div>
  )
}

type BadgeTone = 'neutral' | 'accent' | 'danger' | 'warning' | 'soon'

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>
}

/** Метка для функций следующих этапов. Не кликается и не выглядит как кнопка. */
export function SoonBadge() {
  return <Badge tone="soon">Скоро</Badge>
}

interface EmptyStateProps {
  icon: ReactNode
  title: string
  text?: string
  soon?: boolean
  action?: ReactNode
  compact?: boolean
}

export function EmptyState({ icon, title, text, soon, action, compact }: EmptyStateProps) {
  return (
    <div className={`empty${compact ? ' empty--compact' : ''}`}>
      <div className="empty__icon" aria-hidden="true">
        {icon}
      </div>
      <div className="empty__title">{title}</div>
      {text && <p className="empty__text">{text}</p>}
      {soon && <SoonBadge />}
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <LuCircleAlert size={22} aria-hidden="true" />
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={<LuRefreshCw size={16} />} onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  )
}

export function InlineAlert({ tone = 'danger', children }: { tone?: 'danger' | 'accent' | 'warning'; children: ReactNode }) {
  return (
    <div className={`inline-alert inline-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      {children}
    </div>
  )
}
