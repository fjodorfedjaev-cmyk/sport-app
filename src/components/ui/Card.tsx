import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode
  icon?: ReactNode
  action?: ReactNode
  padded?: boolean
  as?: 'section' | 'div' | 'article'
}

export function Card({ title, icon, action, padded = true, as: Tag = 'section', className, children, ...rest }: CardProps) {
  return (
    <Tag className={['card', padded && 'card--padded', className].filter(Boolean).join(' ')} {...rest}>
      {(title || action) && (
        <header className="card__head">
          <div className="card__title">
            {icon && <span className="card__icon" aria-hidden="true">{icon}</span>}
            {title && <h2>{title}</h2>}
          </div>
          {action}
        </header>
      )}
      {children}
    </Tag>
  )
}
