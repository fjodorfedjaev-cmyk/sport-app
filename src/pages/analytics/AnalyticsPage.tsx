import { LuActivity, LuChartLine, LuDumbbell, LuGauge, LuSparkles, LuTrophy } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'
import CardioTab from './CardioTab'
import OverviewTab from './OverviewTab'
import PhysicalTab from './PhysicalTab'
import RecordsTab from './RecordsTab'
import ReviewTab from './ReviewTab'
import StrengthTab from './StrengthTab'

const TABS: SectionTab[] = [
  { id: 'overview', label: 'Обзор', icon: LuChartLine, empty: { title: 'Пока нечего анализировать', text: 'Общая статистика появится, когда накопятся тренировки и замеры.' }, component: OverviewTab },
  { id: 'strength', label: 'Сила', icon: LuDumbbell, empty: { title: 'Силовые показатели', text: 'Рабочие веса, объём и прогресс по упражнениям.' }, component: StrengthTab },
  { id: 'cardio', label: 'Кардио', icon: LuActivity, empty: { title: 'Кардиопоказатели', text: 'Дистанция, время и темп.' }, component: CardioTab },
  { id: 'physical', label: 'Физические', icon: LuGauge, empty: { title: 'Физические показатели', text: 'Вес, замеры тела и их динамика.' }, component: PhysicalTab },
  { id: 'records', label: 'Рекорды', icon: LuTrophy, empty: { title: 'Рекордов пока нет', text: 'Рекорды появятся после первых тренировок.' }, component: RecordsTab },
  { id: 'review', label: 'Разбор', icon: LuSparkles, empty: { title: 'Разбора пока нет', text: 'ИИ-разбор недели появится в понедельник.' }, component: ReviewTab },
]

export default function AnalyticsPage({ params }: PageProps) {
  return <SectionTabsPage title="Аналитика" basePath="/analytics" tabs={TABS} activeId={params.tab} />
}
