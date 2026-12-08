import { LuBookOpen, LuCalendar, LuHistory, LuLayoutTemplate } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'
import ExercisesTab from './ExercisesTab'
import HistoryTab from './HistoryTab'
import PlanTab from './PlanTab'
import TemplatesTab from './TemplatesTab'

const TABS: SectionTab[] = [
  { id: 'history', label: 'История', icon: LuHistory, empty: { title: 'Тренировок пока нет', text: '' }, component: HistoryTab },
  { id: 'plan', label: 'План', icon: LuCalendar, empty: { title: 'План пуст', text: '' }, component: PlanTab },
  { id: 'templates', label: 'Шаблоны', icon: LuLayoutTemplate, empty: { title: 'Шаблонов нет', text: '' }, component: TemplatesTab },
  { id: 'exercises', label: 'Упражнения', icon: LuBookOpen, empty: { title: 'Библиотека упражнений', text: '' }, component: ExercisesTab },
]

export default function WorkoutsPage({ params }: PageProps) {
  return <SectionTabsPage title="Тренировки" basePath="/workouts" tabs={TABS} activeId={params.tab} />
}
