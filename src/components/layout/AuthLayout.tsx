import type { ReactNode } from 'react'
import { Logo } from '@/components/ui'

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-layout">
      <div className="auth-layout__inner">
        <div className="auth-layout__brand">
          <Logo size={44} />
          <span className="auth-layout__name">Ур. Бога</span>
        </div>
        {children}
      </div>
    </div>
  )
}
