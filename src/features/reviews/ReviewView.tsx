import type { ReactNode } from 'react'
import { LuArrowDown, LuArrowUp, LuMinus } from 'react-icons/lu'
import { Card } from '@/components/ui'
import { dayKeyFromNumber, dayNumber, formatDayShort } from '@/lib/dates'
import { formatMinSec, formatMinutes, formatNumber } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, paceFromSecPerKm, weightFromKg } from '@/lib/units'
import type { DistanceUnit, ReviewCompare, ReviewMetrics, WeeklyReview, WeightUnit } from '@/types/models'

// Разбор недели (короткий формат). Цифры «Динамики» — из stats (посчитаны сервером в метрике,
// здесь только пересчёт в единицы пользователя и цвет по смыслу).

export interface ReviewUnits {
  weight: WeightUnit
  distance: DistanceUnit
}

/** «14 дек — 20 дек» для недели, начинающейся с weekStart. */
export function weekLabel(weekStart: string) {
  const end = dayKeyFromNumber(dayNumber(weekStart) + 6)
  return `${formatDayShort(weekStart)} — ${formatDayShort(end)}`
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [])

/** Главные действия на неделю (и на главной, и в подробном разборе). */
export function KeyActions({ items }: { items?: unknown }) {
  const list = strings(items).slice(0, 3)
  if (!list.length) return null
  return (
    <ul className="review-actions">
      {list.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title} className="review-section">
      {children}
    </Card>
  )
}

function Lines({ items }: { items?: unknown }) {
  const list = strings(items)
  if (!list.length) return null
  return (
    <ul className="review-lines">
      {list.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  )
}

/* ---------- Динамика ---------- */

/** up — больше значит лучше, down — меньше значит лучше, none — без оценки (серый). */
type Better = 'up' | 'down' | 'none'
type Pair = { cur: number | null; prev: number | null; pct: number | null }
type Row = { key: string; label: string; better: Better; fmt: (v: number) => string; week: Pair; month: Pair }

const pct = (cur: number | null, prev: number | null) =>
  cur === null || prev === null || prev === 0 ? null : Math.round(((cur - prev) / prev) * 100)

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** Средний вес: за разбираемую неделю и прошлую; за 4 недели и 4 до них (средние недельных средних). */
function weightPairs(review: WeeklyReview): { week: Pair; month: Pair } | null {
  const list = review.stats?.body?.weight_weekly ?? []
  if (!list.length) return null
  const ws = dayNumber(review.week_start)
  const byWeek = (from: number, to: number) => list.filter((w) => {
    const d = (ws - dayNumber(w.week_start)) / 7
    return d >= from && d <= to
  }).map((w) => Number(w.avg_kg))
  const wc = avg(byWeek(0, 0)), wp = avg(byWeek(1, 1)), mc = avg(byWeek(0, 3)), mp = avg(byWeek(4, 7))
  return { week: { cur: wc, prev: wp, pct: pct(wc, wp) }, month: { cur: mc, prev: mp, pct: pct(mc, mp) } }
}

/** Направление цели по весу: снизить → меньше лучше, набрать → больше лучше; без цели — серый. */
function weightBetter(review: WeeklyReview): Better {
  const g = review.stats?.goals?.find((x) => x.type === 'body_weight')
  if (!g) return 'none'
  const from = g.start_value ?? g.current
  if (from === null || from === undefined || Number(g.target_value) === Number(from)) return 'none'
  return Number(g.target_value) > Number(from) ? 'up' : 'down'
}

function buildRows(review: WeeklyReview, u: ReviewUnits): Row[] {
  const wk = review.stats?.week_vs_prev
  const mo = review.stats?.month_vs_prev
  const w = UNIT_LABEL.weight[u.weight]
  const d = UNIT_LABEL.distance[u.distance]
  const pair = (cmp: ReviewCompare | undefined, k: keyof ReviewMetrics): Pair => {
    const num = (m: ReviewMetrics | undefined) => {
      const v = m?.[k]
      return typeof v === 'number' ? v : null
    }
    const cur = num(cmp?.cur), prev = num(cmp?.prev)
    const p = cmp?.change_pct?.[k]
    return { cur, prev, pct: typeof p === 'number' ? p : pct(cur, prev) }
  }
  const metric = (key: keyof ReviewMetrics, label: string, better: Better, fmt: (v: number) => string): Row => ({
    key, label, better, fmt, week: pair(wk, key), month: pair(mo, key),
  })
  const rows: Row[] = []
  if (wk || mo) {
    rows.push(
      metric('workouts', 'Тренировки', 'up', (v) => String(v)),
      metric('minutes', 'Время', 'up', (v) => formatMinutes(v)),
      metric('tonnage_kg', `Тоннаж, ${w}`, 'up', (v) => formatNumber(weightFromKg(v, u.weight), 0)),
      metric('sets', 'Подходы', 'up', (v) => String(v)),
      metric('cardio_distance_m', `Кардио, ${d}`, 'up', (v) => formatNumber(distanceFromM(v, u.distance), 1)),
      metric('cardio_pace_sec_per_km', `Темп, мин/${d}`, 'down', (v) => formatMinSec(paceFromSecPerKm(v, u.distance))),
    )
  }
  const wp = weightPairs(review)
  if (wp) {
    rows.push({ key: 'weight', label: `Вес тела, ${w}`, better: weightBetter(review), fmt: (v) => formatNumber(weightFromKg(v, u.weight), 1), ...wp })
  }
  return rows
}

/** «↑ 12%» / «↓ 8%»: цвет по смыслу (зелёный — лучше, красный — хуже, серый — нейтрально). */
function Change({ value, better }: { value: number | null; better: Better }) {
  if (value === null) return <span className="review-change">—</span>
  const Icon = value > 0 ? LuArrowUp : value < 0 ? LuArrowDown : LuMinus
  const tone =
    value === 0 || better === 'none' ? '' : (value > 0) === (better === 'up') ? ' is-good' : ' is-bad'
  return (
    <span className={`review-change num${tone}`}>
      <Icon size={15} aria-hidden="true" />
      {Math.abs(value)}%
    </span>
  )
}

function DynamicsTable({ title, rows, pick, curLabel, prevLabel }: {
  title: string
  rows: Row[]
  pick: (r: Row) => Pair
  curLabel: string
  prevLabel: string
}) {
  const list = rows.filter((r) => {
    const p = pick(r)
    return (p.cur ?? 0) !== 0 || (p.prev ?? 0) !== 0
  })
  if (!list.length) return null
  const show = (r: Row, v: number | null) => (v === null || v === 0 ? '—' : r.fmt(v))
  return (
    <table className="review-table">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col" />
          <th scope="col">{curLabel}</th>
          <th scope="col">{prevLabel}</th>
          <th scope="col">
            <span className="sr-only">Изменение</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => {
          const p = pick(r)
          return (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td className="num">{show(r, p.cur)}</td>
              <td className="num muted">{show(r, p.prev)}</td>
              <td>
                <Change value={p.prev ? p.pct : null} better={r.better} />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/* ---------- Разбор целиком ---------- */

export function ReviewView({ review, units }: { review: WeeklyReview; units: ReviewUnits }) {
  const c = review.content
  if (!c) return null
  const rows = buildRows(review, units)
  const goals = (Array.isArray(c.goals) ? c.goals : []).filter((g) => g && typeof g.goal === 'string')
  const cardio = strings(c.cardio)
  const hasDynamics = rows.length > 0 || strings(c.dynamics_comment).length > 0

  return (
    <div className="an-stack">
      <Section title="Итог">
        <p className="review-summary">{c.summary}</p>
        <KeyActions items={c.key_actions} />
      </Section>

      {hasDynamics && (
        <Section title="Динамика">
          <div className="review-tables">
            <DynamicsTable title="Неделя к неделе" rows={rows} pick={(r) => r.week} curLabel="Прошлая" prevLabel="До неё" />
            <DynamicsTable title="4 недели к 4 неделям" rows={rows} pick={(r) => r.month} curLabel="4 нед." prevLabel="До них" />
          </div>
          <Lines items={c.dynamics_comment} />
        </Section>
      )}

      {goals.length > 0 && (
        <Section title="Цели">
          <ul className="review-plan">
            {goals.map((g, i) => (
              <li key={i} className="review-plan__item">
                <div className="review-plan__name">{g.goal}</div>
                {typeof g.comment === 'string' && <div className="review-plan__why">{g.comment}</div>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {typeof c.body === 'string' && c.body && (
        <Section title="Тело">
          <p>{c.body}</p>
        </Section>
      )}

      {strings(c.nutrition).length > 0 && (
        <Section title="Питание">
          <Lines items={c.nutrition} />
        </Section>
      )}

      {typeof c.frequency_rest === 'string' && c.frequency_rest && (
        <Section title="Частота и отдых">
          <p>{c.frequency_rest}</p>
        </Section>
      )}

      {cardio.length > 0 && (
        <Section title="Кардио">
          <Lines items={cardio} />
        </Section>
      )}
    </div>
  )
}

export const REVIEW_DISCLAIMER = 'Рекомендации ИИ, не замена тренера и врача.'
