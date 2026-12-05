import { LuActivity, LuChartLine, LuDumbbell, LuGauge, LuTrophy } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'

const TABS: SectionTab[] = [
  { id: 'overview', label: 'Обзор', icon: LuChartLine, empty: { title: 'Пока нечего анализировать', text: 'Общая статистика появится, когда накопятся тренировки и замеры.' } },
  { id: 'strength', label: 'Сила', icon: LuDumbbell, empty: { title: 'Силовые показатели', text: 'Рабочие веса, объём и прогресс по упражнениям.' } },
  { id: 'cardio', label: 'Кардио', icon: LuActivity, empty: { title: 'Кардиопоказатели', text: 'Дистанция, время, темп и пульс.' } },
  { id: 'physical', label: 'Физические', icon: LuGauge, empty: { title: 'Физические показатели', text: 'Вес, замеры тела и их динамика.' } },
  { id: 'records', label: 'Рекорды', icon: LuTrophy, empty: { title: 'Рекордов пока нет', text: 'Личные рекорды будут фиксироваться автоматически.' } },
]

export default function AnalyticsPage({ params }: PageProps) {
  return <SectionTabsPage title="Аналитика" basePath="/analytics" tabs={TABS} activeId={params.tab} />
}
