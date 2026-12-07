import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { dayKeyFromNumber, formatDayShort } from '@/lib/dates'
import { formatNumber } from '@/lib/format'

// Простой линейный график на SVG: одна точка на день (среднее за день).
// Без библиотек, градиентов и теней. Ширина подстраивается под контейнер.

export interface ChartPoint {
  day: number
  key: string
  value: number
}

interface WeightChartProps {
  points: ChartPoint[]
  fromDay: number
  toDay: number
  unit: string
  withYear?: boolean
}

const HEIGHT = 200
const PAD = { top: 16, right: 14, bottom: 26, left: 44 }

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow
}

function yDomain(values: number[]) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = Math.max((max - min) * 0.15, 0.5)
  const lo = min - pad
  const hi = max + pad
  const step = niceStep((hi - lo) / 3)
  const ticks: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100)
  return { lo, hi, ticks }
}

export function WeightChart({ points, fromDay, toDay, unit, withYear }: WeightChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setWidth(Math.floor(el.getBoundingClientRect().width))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => setActive(null), [points])

  if (points.length === 0) {
    return (
      <div className="chart" ref={wrapRef}>
        <div className="chart__empty muted">
          За этот период взвешиваний нет
        </div>
      </div>
    )
  }

  const innerW = Math.max(width - PAD.left - PAD.right, 1)
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const { lo, hi, ticks } = yDomain(points.map((p) => p.value))
  const span = Math.max(toDay - fromDay, 1)
  const x = (day: number) => PAD.left + ((day - fromDay) / span) * innerW
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * innerH

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const showDots = points.length <= 45
  const last = points[points.length - 1]
  const shown = active !== null ? points[active] : null
  const digits = 1

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    let best = 0
    let bestDist = Infinity
    points.forEach((p, i) => {
      const d = Math.abs(x(p.day) - px)
      if (d < bestDist) {
        best = i
        bestDist = d
      }
    })
    setActive(best)
  }

  const midDay = Math.round((fromDay + toDay) / 2)
  const label =
    points.length === 1
      ? `Одно взвешивание: ${formatNumber(last.value, digits)} ${unit}`
      : `График веса: ${points.length} дней с данными, от ${formatNumber(points[0].value, digits)} до ${formatNumber(last.value, digits)} ${unit}`

  return (
    <div className="chart" ref={wrapRef}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={label}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="chart__grid" />
              <text x={PAD.left - 8} y={y(t)} className="chart__axis" textAnchor="end" dominantBaseline="middle">
                {formatNumber(t, 1)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={HEIGHT - 6} className="chart__axis" textAnchor="start">
            {formatDayShort(dayKeyFromNumber(fromDay), withYear)}
          </text>
          {innerW > 260 && (
            <text x={x(midDay)} y={HEIGHT - 6} className="chart__axis" textAnchor="middle">
              {formatDayShort(dayKeyFromNumber(midDay), withYear)}
            </text>
          )}
          <text x={width - PAD.right} y={HEIGHT - 6} className="chart__axis" textAnchor="end">
            {formatDayShort(dayKeyFromNumber(toDay), withYear)}
          </text>

          {points.length > 1 && <path d={path} className="chart__line" />}
          {(showDots ? points : [last]).map((p) => (
            <circle key={p.key} cx={x(p.day)} cy={y(p.value)} r={points.length === 1 ? 4.5 : 3} className="chart__dot" />
          ))}

          {shown && (
            <g className="chart__focus">
              <line x1={x(shown.day)} x2={x(shown.day)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
              <circle cx={x(shown.day)} cy={y(shown.value)} r={5} />
            </g>
          )}
        </svg>
      )}
      <p className="chart__readout num" aria-live="polite">
        {shown ? (
          <>
            {formatDayShort(shown.key, true)}: <b>{formatNumber(shown.value, digits)}</b> {unit}
          </>
        ) : points.length === 1 ? (
          'Одно взвешивание за период — для линии нужно хотя бы два дня'
        ) : (
          'Коснитесь графика, чтобы увидеть значение'
        )}
      </p>
    </div>
  )
}
