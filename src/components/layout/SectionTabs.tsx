import type { ComponentType, ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { Link, Redirect } from '@/app/router'
import { EmptyState, PageHeader } from '@/components/ui'

// Общий каркас для разделов с подвкладками (Тренировки, Тело, Аналитика, Цели).
// Каждая подвкладка — свой адрес: /workouts/history, /workouts/plan ...
// Когда вкладка будет готова, передайте ей component — пустое состояние заменится контентом.

export interface SectionTab {
  id: string
  label: string
  icon: IconType
  empty: { title: string; text: string }
  component?: ComponentType
}

interface SectionTabsPageProps {
  title: string
  basePath: string
  tabs: SectionTab[]
  activeId: string | undefined
  actions?: ReactNode
}

export function SectionTabsPage({ title, basePath, tabs, activeId, actions }: SectionTabsPageProps) {
  const active = tabs.find((t) => t.id === activeId)
  if (!active) return <Redirect to={`${basePath}/${tabs[0].id}`} />

  const Content = active.component

  return (
    <div className="section-page">
      <PageHeader title={title} actions={actions} />
      <nav className="tabs" aria-label={title}>
        {tabs.map((t) => (
          <Link key={t.id} to={`${basePath}/${t.id}`} replace className={`tabs__item${t.id === active.id ? ' is-active' : ''}`} aria-current={t.id === active.id ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="section-page__body" key={active.id}>
        {Content ? <Content /> : <EmptyState icon={<active.icon size={26} />} title={active.empty.title} text={active.empty.text} soon />}
      </div>
    </div>
  )
}
