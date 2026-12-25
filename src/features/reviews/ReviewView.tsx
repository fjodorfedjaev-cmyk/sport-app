import type { ReactNode } from 'react'
import { LuArrowDown, LuArrowUp, LuMinus } from 'react-icons/lu'
import { Card } from '@/components/ui'
import { dayKeyFromNumber, dayNumber, formatDayShort } from '@/lib/dates'
import { formatMinSec, formatMinutes, formatNumber } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, paceFromSecPerKm, weightFromKg } from '@/lib/units'
import type { DistanceUnit, ReviewCompare, ReviewMetrics, ReviewPlanItem, WeeklyReview, WeightUnit } from '@/types/models'

// Полный разбор недели: разделы по порядку. Цифры таблицы «Динамика» — из stats
// (посчитаны сервером в метрике, здесь только пересчёт в единицы пользователя).

export interface ReviewUnits {
  weight: WeightUnit
  distance: DistanceUnit
}

/** «14–20 дек.» для недели, начинающейся с weekStart. */
export function weekLabel(weekStart: string) {
  const end = dayKeyFromNumber(dayNumber(weekStart) + 6)
  return `${formatDayShort(weekStart)} — ${formatDayShort(end)}`
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title} className="review-section">
      {children}
    </Card>
  )
}

function Lines({ items }: { items?: string[] }) {
  if (!items?.length) return null
  return (
    <ul className="review-lines">
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  )
}

function PlanList({ items }: { items: ReviewPlanItem[] }) {
  return (
    <ul className="review-plan">
      {items.map((p, i) => (
        <li key={i} className="review-plan__item">
          <div className="review-plan__name">{p.exercise}</div>
          <div className="review-plan__row">
            <span className="muted">Было:</span> <span className="num">{p.last_week}</span>
          </div>
          <div className="review-plan__row review-plan__next">
            <span className="muted">Дальше:</span> <span className="num">{p.next_week}</span>
          </div>
          <div className="review-plan__why muted">
            {p.trend_month}
            {p.reason ? ` · ${p.reason}` : ''}
          </div>
        </li>
      ))}
    </ul>
  )
}

/* ---------- Динамика ---------- */

type Row = { label: string; get: (m: ReviewMetrics) => number | null; fmt: (v: number) => string; key: keyof ReviewMetrics }

function rows(u: ReviewUnits): Row[] {
  const w = UNIT_LABEL.weight[u.weight]
  const d = UNIT_LABEL.distance[u.distance]
  return [
    { key: 'workouts', label: 'Тренировки', get: (m) => m.workouts, fmt: (v) => String(v) },
    { key: 'minutes', label: 'Время', get: (m) => m.minutes, fmt: (v) => formatMinutes(v) },
    { key: 'tonnage_kg', label: `Тоннаж, ${w}`, get: (m) => m.tonnage_kg, fmt: (v) => formatNumber(weightFromKg(v, u.weight), 0) },
    { key: 'sets', label: 'Силовые подходы', get: (m) => m.sets, fmt: (v) => String(v) },
    { key: 'cardio_distance_m', label: `Кардио, ${d}`, get: (m) => m.cardio_distance_m, fmt: (v) => formatNumber(distanceFromM(v, u.distance), 1) },
    { key: 'cardio_duration_sec', label: 'Время кардио', get: (m) => m.cardio_duration_sec, fmt: (v) => formatMinutes(Math.round(v / 60)) },
    {
      key: 'cardio_pace_sec_per_km',
      label: `Темп, мин/${d}`,
      get: (m) => m.cardio_pace_sec_per_km,
      fmt: (v) => formatMinSec(paceFromSecPerKm(v, u.distance)),
    },
  ]
}

function Change({ pct }: { pct: number | null | undefined }) {
  if (pct === null || pct === undefined) return <span className="muted">—</span>
  const Icon = pct > 0 ? LuArrowUp : pct < 0 ? LuArrowDown : LuMinus
  return (
    <span className="review-change num">
      <Icon size={14} aria-hidden="true" />
      {pct > 0 ? '+' : pct < 0 ? '−' : ''}
      {Math.abs(Math.round(pct))}%
    </span>
  )
}

function CompareTable({ title, cmp, curLabel, prevLabel, units }: { title: string; cmp: ReviewCompare; curLabel: string; prevLabel: string; units: ReviewUnits }) {
  const list = rows(units).filter((r) => (r.get(cmp.cur) ?? 0) !== 0 || (r.get(cmp.prev) ?? 0) !== 0)
  if (!list.length) return null
  const show = (r: Row, m: ReviewMetrics) => {
    const v = r.get(m)
    return v === null || v === 0 ? '—' : r.fmt(v)
  }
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
        {list.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.label}</th>
            <td className="num">{show(r, cmp.cur)}</td>
            <td className="num muted">{show(r, cmp.prev)}</td>
            <td>
              <Change pct={cmp.change_pct?.[r.key]} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/* ---------- Разбор целиком ---------- */

export function ReviewView({ review, units }: { review: WeeklyReview; units: ReviewUnits }) {
  const c = review.content
  if (!c) return null
  const wk = review.stats?.week_vs_prev
  const mo = review.stats?.month_vs_prev
  const hasTrends = c.trends.week_vs_prev.length > 0 || c.trends.month_vs_prev.length > 0

  return (
    <div className="an-stack">
      <Section title="Итог">
        <p className="review-summary">{c.summary}</p>
      </Section>

      {(wk || mo || hasTrends) && (
        <Section title="Динамика">
          <div className="review-tables">
            {wk && <CompareTable title="Неделя к неделе" cmp={wk} curLabel="Прошлая" prevLabel="До неё" units={units} />}
            {mo && <CompareTable title="4 недели к 4 неделям" cmp={mo} curLabel="4 нед." prevLabel="До них" units={units} />}
          </div>
          <Lines items={[...c.trends.week_vs_prev, ...c.trends.month_vs_prev]} />
        </Section>
      )}

      {!!c.strength?.length && (
        <Section title="Силовые">
          <PlanList items={c.strength} />
        </Section>
      )}

      {!!c.volume?.length && (
        <Section title="Объём по группам мышц">
          <ul className="review-plan">
            {c.volume.map((v, i) => (
              <li key={i} className="review-plan__item">
                <div className="review-plan__name">
                  {v.muscle_group}{' '}
                  <span className="muted num">
                    · {formatNumber(v.sets_last_week, 0)} подх. (в среднем {formatNumber(v.sets_avg_month, 1)})
                  </span>
                </div>
                <div className="review-plan__why">{v.recommendation}</div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {c.frequency && (
        <Section title="Частота и отдых">
          <p>{c.frequency}</p>
        </Section>
      )}

      {!!c.cardio?.length && (
        <Section title="Кардио">
          <PlanList items={c.cardio} />
        </Section>
      )}

      {!!c.goals?.length && (
        <Section title="Цели">
          <ul className="review-plan">
            {c.goals.map((g, i) => (
              <li key={i} className="review-plan__item">
                <div className="review-plan__name">{g.goal}</div>
                <div className="review-plan__row">
                  <span className="muted">За неделю:</span> {g.progress_week}
                </div>
                <div className="review-plan__row">
                  <span className="muted">За месяц:</span> {g.progress_month}
                </div>
                <div className="review-plan__why">{g.comment}</div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {c.deload && (
        <Section title="Облегчённая неделя">
          <p>{c.deload}</p>
        </Section>
      )}

      {c.body && (
        <Section title="Тело">
          <p>{c.body}</p>
        </Section>
      )}

      {!!c.nutrition?.length && (
        <Section title="Питание">
          <Lines items={c.nutrition} />
        </Section>
      )}

      {!!c.warnings?.length && (
        <Section title="Внимание">
          <Lines items={c.warnings} />
        </Section>
      )}

      {!!c.next_week_plan?.length && (
        <Section title="План на неделю">
          <Lines items={c.next_week_plan} />
        </Section>
      )}
    </div>
  )
}

export const REVIEW_DISCLAIMER = 'Рекомендации ИИ, не замена тренера и врача.'
