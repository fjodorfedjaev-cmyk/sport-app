import { Chart, type ChartPoint } from '@/components/ui'
import { formatNumber } from '@/lib/format'

// График веса: одна точка на день (среднее за день) на общем компоненте Chart.

interface WeightChartProps {
  points: ChartPoint[]
  fromDay: number
  toDay: number
  unit: string
  withYear?: boolean
}

export function WeightChart({ points, fromDay, toDay, unit, withYear }: WeightChartProps) {
  return (
    <Chart
      title="График веса"
      points={points}
      fromDay={fromDay}
      toDay={toDay}
      withYear={withYear}
      formatValue={(v) => `${formatNumber(v, 1)} ${unit}`}
      emptyText="За этот период взвешиваний нет"
      singleText="Одно взвешивание за период — для линии нужно хотя бы два дня"
    />
  )
}
