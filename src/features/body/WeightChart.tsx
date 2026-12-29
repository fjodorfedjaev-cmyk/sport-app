import { useMemo, useState } from 'react'
import { Chart, Segmented, type ChartPoint } from '@/components/ui'
import { dayPosition, formatDayShort, formatTime, dayKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import type { WeightEntry, WeightUnit } from '@/types/models'
import { MOVING_AVERAGE_DAYS, dailyAverages, movingAverage } from './weightStats'

// График веса с переключателем вида: «Все» / «По дням» / «Среднее».
// Используется в Тело → Вес и Аналитика → Физические; выбранный вид общий и помнится на устройстве.

type Mode = 'all' | 'daily' | 'average'
const MODES: { value: Mode; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'daily', label: 'По дням' },
  { value: 'average', label: 'Среднее' },
]
const STORAGE_KEY = 'ur-boga:weight-chart-mode'

function readMode(): Mode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return MODES.find((m) => m.value === saved)?.value ?? 'daily'
  } catch {
    return 'daily'
  }
}

function saveMode(mode: Mode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // Хранилище недоступно (приватный режим) — выбор действует до закрытия страницы
  }
}

interface WeightChartProps {
  entries: WeightEntry[]
  fromDay: number
  toDay: number
  unit: WeightUnit
  timeZone: string
  hour12: boolean
  withYear?: boolean
}

export function WeightChart({ entries, fromDay, toDay, unit, timeZone, hour12, withYear }: WeightChartProps) {
  const [mode, setMode] = useState(readMode)
  const change = (next: Mode) => {
    setMode(next)
    saveMode(next)
  }

  const { points, backdrop } = useMemo(() => {
    // Каждое взвешивание — отдельная точка по времени, по возрастанию
    const single = (): ChartPoint[] =>
      entries
        .map((e) => {
          const key = dayKey(e.measured_at, timeZone)
          return {
            id: e.id,
            key,
            day: dayPosition(e.measured_at, timeZone),
            value: weightFromKg(e.weight_kg, unit),
            dateLabel: `${formatDayShort(key, true)}, ${formatTime(e.measured_at, timeZone, hour12)}`,
          }
        })
        .filter((p) => p.day >= fromDay)
        .reverse()

    if (mode === 'all') return { points: single(), backdrop: undefined }
    if (mode === 'average') {
      // Среднее относится ко всему дню — ставим его в середину суток
      const line = movingAverage(entries, timeZone, fromDay, toDay).map((p) => ({ key: p.key, day: p.day + 0.5, value: weightFromKg(p.avgKg, unit) }))
      return { points: line, backdrop: line.length > 1 ? single() : undefined }
    }
    return {
      points: dailyAverages(entries, timeZone, fromDay).map((p) => ({ key: p.key, day: p.day, value: weightFromKg(p.avgKg, unit) })),
      backdrop: undefined,
    }
  }, [entries, mode, timeZone, hour12, fromDay, toDay, unit])

  return (
    <div className="weight-chart">
      <Segmented label="Вид графика" hideLabel value={mode} onChange={change} options={MODES} />
      <Chart
        title="График веса"
        points={points}
        backdrop={backdrop}
        timed={mode !== 'daily'}
        dots={mode === 'all' ? 'always' : mode === 'average' ? 'none' : 'auto'}
        readoutLabel={mode === 'average' ? `среднее за ${MOVING_AVERAGE_DAYS} дней` : undefined}
        fromDay={fromDay}
        toDay={toDay}
        withYear={withYear}
        formatValue={(v) => `${formatNumber(v, 1)} ${UNIT_LABEL.weight[unit]}`}
        emptyText="За этот период взвешиваний нет"
        singleText={mode === 'daily' ? 'Для линии нужны взвешивания хотя бы за два дня' : 'Одно взвешивание за период — для линии нужно хотя бы два'}
      />
    </div>
  )
}
