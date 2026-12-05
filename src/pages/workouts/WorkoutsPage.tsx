import { LuBookOpen, LuCalendar, LuHistory, LuLayoutTemplate } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'

const TABS: SectionTab[] = [
  { id: 'history', label: 'История', icon: LuHistory, empty: { title: 'Тренировок пока нет', text: 'Здесь будет история всех ваших тренировок.' } },
  { id: 'plan', label: 'План', icon: LuCalendar, empty: { title: 'План пуст', text: 'Здесь можно будет планировать тренировки на дни недели.' } },
  { id: 'templates', label: 'Шаблоны', icon: LuLayoutTemplate, empty: { title: 'Шаблонов нет', text: 'Сохраняйте любимые тренировки как шаблоны, чтобы повторять их в одно касание.' } },
  { id: 'exercises', label: 'Упражнения', icon: LuBookOpen, empty: { title: 'Библиотека упражнений', text: 'Здесь будет каталог упражнений и ваши собственные упражнения.' } },
]

export default function WorkoutsPage({ params }: PageProps) {
  return <SectionTabsPage title="Тренировки" basePath="/workouts" tabs={TABS} activeId={params.tab} />
}
