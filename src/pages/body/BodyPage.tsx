import { LuRuler, LuScale } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { SectionTabsPage, type SectionTab } from '@/components/layout/SectionTabs'
import WeightTab from './WeightTab'
import MeasurementsTab from './MeasurementsTab'

const TABS: SectionTab[] = [
  { id: 'weight', label: 'Вес', icon: LuScale, empty: { title: 'Взвешиваний пока нет', text: 'Каждое взвешивание сохранится в истории — так будет видна динамика.' }, component: WeightTab },
  { id: 'measurements', label: 'Замеры', icon: LuRuler, empty: { title: 'Замеров пока нет', text: 'Обхват груди, талии, рук и другие замеры тела.' }, component: MeasurementsTab },
]

// Неизвестная вкладка (в том числе старый адрес /body/pain) ведёт на первую — «Вес».
export default function BodyPage({ params }: PageProps) {
  return <SectionTabsPage title="Тело" basePath="/body" tabs={TABS} activeId={params.tab} />
}
