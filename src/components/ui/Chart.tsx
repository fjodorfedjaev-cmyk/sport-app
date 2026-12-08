import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { dayKeyFromNumber, formatDayShort } from '@/lib/dates'
import { formatNumber, plural } from '@/lib/format'

// Общий график на SVG: линия или столбики. Без библиотек, градиентов и теней.
// Ось X — номера дней (dayNumber из lib/dates), значения уже в единицах пользователя.
// Ширина подстраивается под контейнер, касание/наведение показывает значение и дату.

export interface ChartPoint {
  /** Номер дня (dayNumber). Для недельных столбиков — первый день недели. */
  day: number
  /** Ключ дня YYYY-MM-DD — для подписи. */
  key: string
  value: number
}

export interface ChartProps {
  points: ChartPoint[]
  /** Начало и конец периода (номера дней). */
  fromDay: number
  toDay: number
  type?: 'line' | 'bar'
  /** Что изображено — для aria-label: «Вес», «Дистанция по неделям». */
  title: string
  /** Значение с единицей для подписи: «82,4 кг», «5:30 /км». */
  formatValue: (v: number) => string
  /** Подпись делений оси Y (без единицы). По умолчанию — число до 0,1. */
  formatTick?: (v: number) => string
  /** Подпись даты точки при касании. По умолчанию — «12.03.25». */
  formatPointDate?: (p: ChartPoint) => string
  withYear?: boolean
  /** Ширина столбика в днях (7 — неделя). Для линии — точки дальше этого разрыва не соединяются. */
  bucketDays?: number
  /** Разрыв линии, если между соседними точками больше стольких дней. */
  maxGapDays?: number
  emptyText?: string
  /** Текст, когда точка одна (для линии). */
  singleText?: string
}

const HEIGHT = 200
const PAD = { top: 16, right: 14, bottom: 26, left: 44 }

function niceStep(raw: number) {
  if (!(raw > 0)) return 1
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow
}

function yDomain(values: number[], zeroBased: boolean) {
  const min = zeroBased ? 0 : Math.min(...values)
  const max = Math.max(...values)
  if (zeroBased) {
    const hi = max > 0 ? max * 1.1 : 1
    const step = niceStep(hi / 4)
    const top = Math.ceil(hi / step) * step
    const ticks: number[] = []
    for (let t = 0; t <= top + 1e-9; t += step) ticks.push(Math.round(t * 1000) / 1000)
    return { lo: 0, hi: top, ticks }
  }
  const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.02, 0.5)
  const lo = min - pad
  const hi = max + pad
  const step = niceStep((hi - lo) / 4)
  const ticks: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 1000) / 1000)
  return { lo, hi, ticks }
}

export function Chart({
  points,
  fromDay,
  toDay,
  type = 'line',
  title,
  formatValue,
  formatTick = (v) => formatNumber(v, 1),
  formatPointDate,
  withYear,
  bucketDays = 1,
  maxGapDays,
  emptyText = 'За этот период данных нет',
  singleText = 'Одна запись за период — для линии нужно хотя бы две',
}: ChartProps) {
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
        <div className="chart__empty muted">{emptyText}</div>
      </div>
    )
  }

  const bar = type === 'bar'
  // Значения за период (неделю): точка и столбик стоят посередине периода
  const bucketed = bar || bucketDays > 1
  const innerW = Math.max(width - PAD.left - PAD.right, 1)
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const { lo, hi, ticks } = yDomain(points.map((p) => p.value), bar)
  // Для значений за период домен включает весь последний период
  const endDay = bucketed ? toDay + bucketDays : toDay
  const span = Math.max(endDay - fromDay, 1)
  const x = (day: number) => PAD.left + ((day - fromDay) / span) * innerW
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * innerH
  const center = (p: ChartPoint) => (bucketed ? x(p.day + bucketDays / 2) : x(p.day))

  const gap = maxGapDays ?? Infinity
  const path = points
    .map((p, i) => `${i === 0 || p.day - points[i - 1].day > gap ? 'M' : 'L'}${center(p).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(' ')
  const showDots = points.length <= 45
  const last = points[points.length - 1]
  const shown = active !== null ? points[active] : null
  const barW = Math.max(Math.min((bucketDays / span) * innerW * 0.7, 28), 2)
  const pointDate = formatPointDate ?? ((p: ChartPoint) => formatDayShort(p.key, true))

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    let best = 0
    let bestDist = Infinity
    points.forEach((p, i) => {
      const d = Math.abs(center(p) - px)
      if (d < bestDist) {
        best = i
        bestDist = d
      }
    })
    setActive(best)
  }

  const midDay = Math.round((fromDay + toDay) / 2)
  const values = points.map((p) => p.value)
  const label =
    points.length === 1
      ? `${title}: одна запись, ${formatValue(last.value)}`
      : `${title}: ${points.length} ${bar ? plural(points.length, 'столбик', 'столбика', 'столбиков') : plural(points.length, 'точка', 'точки', 'точек')}, сначала ${formatValue(points[0].value)}, в конце ${formatValue(last.value)}, от ${formatValue(Math.min(...values))} до ${formatValue(Math.max(...values))}`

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
                {formatTick(t)}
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

          {bar ? (
            points.map((p, i) => {
              const top = y(p.value)
              return (
                <rect
                  key={p.key}
                  x={center(p) - barW / 2}
                  y={top}
                  width={barW}
                  height={Math.max(y(0) - top, p.value > 0 ? 1 : 0)}
                  rx={2}
                  className={`chart__bar${active === i ? ' is-active' : ''}`}
                />
              )
            })
          ) : (
            <>
              {points.length > 1 && <path d={path} className="chart__line" />}
              {(showDots ? points : [last]).map((p) => (
                <circle key={p.key} cx={center(p)} cy={y(p.value)} r={points.length === 1 ? 4.5 : 3} className="chart__dot" />
              ))}
            </>
          )}

          {shown && (
            <g className="chart__focus">
              <line x1={center(shown)} x2={center(shown)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
              {!bar && <circle cx={center(shown)} cy={y(shown.value)} r={5} />}
            </g>
          )}
        </svg>
      )}
      <p className="chart__readout num" aria-live="polite">
        {shown ? (
          <>
            {pointDate(shown)}: <b>{formatValue(shown.value)}</b>
          </>
        ) : points.length === 1 && !bar ? (
          singleText
        ) : (
          'Коснитесь графика, чтобы увидеть значение'
        )}
      </p>
    </div>
  )
}
