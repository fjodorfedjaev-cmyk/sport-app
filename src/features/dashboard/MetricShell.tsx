import type { ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { Link } from '@/app/router'
import { Card, Skeleton } from '@/components/ui'

// Маленькая плитка главной: подпись, крупное число и пояснение.

interface ShellProps {
  title: string
  icon: IconType
  value: ReactNode
  hint: ReactNode
  empty?: boolean
  to?: string
}

export function MetricShell({ title, icon: Icon, value, hint, empty, to }: ShellProps) {
  return (
    <Card className="metric-card" padded>
      <div className="metric-card__head">
        <span className="metric-card__icon" aria-hidden="true">
          <Icon size={16} />
        </span>
        {to ? (
          <Link to={to} className="metric-card__label metric-card__link">
            {title}
          </Link>
        ) : (
          <span className="metric-card__label">{title}</span>
        )}
      </div>
      <div className={`metric-card__value num${empty ? ' is-empty' : ''}`}>{value}</div>
      <div className="metric-card__hint">{hint}</div>
    </Card>
  )
}

export const LOADING_VALUE = <Skeleton height={34} width="70%" radius={8} />

export function RetryHint({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      Не удалось загрузить.{' '}
      <button type="button" className="text-btn" onClick={onRetry}>
        Повторить
      </button>
    </>
  )
}
