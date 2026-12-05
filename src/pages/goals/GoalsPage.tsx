import { LuArchive, LuCircleCheck, LuTarget } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'
import { SoonBadge } from '@/components/ui'

const TABS: SectionTab[] = [
  { id: 'active', label: 'Активные', icon: LuTarget, empty: { title: 'Активных целей нет', text: 'Здесь появятся ваши цели: вес, рабочий вес в упражнении, дистанция и другие.' } },
  { id: 'completed', label: 'Завершённые', icon: LuCircleCheck, empty: { title: 'Завершённых целей нет', text: 'Достигнутые цели будут собираться здесь.' } },
  { id: 'archive', label: 'Архив', icon: LuArchive, empty: { title: 'Архив пуст', text: 'Сюда можно будет убирать неактуальные цели.' } },
]

export default function GoalsPage({ params }: PageProps) {
  return (
    <SectionTabsPage
      title="Цели"
      basePath="/goals"
      tabs={TABS}
      activeId={params.tab}
      actions={
        <span className="soon-action" aria-disabled="true">
          Новая цель <SoonBadge />
        </span>
      }
    />
  )
}
