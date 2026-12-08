import type { ChartPoint } from '@/components/ui'
import { dayKey, dayNumber, startOfWeekKey } from '@/lib/dates'
import type { ExerciseSession } from '@/types/models'

// Превращение выполнений упражнения в точки графика (дни в часовом поясе профиля).

/** Одна точка на день: если в день было несколько тренировок — максимум или сумма. Пустые и нулевые значения пропускаются. */
export function perDay(sessions: ExerciseSession[], timeZone: string, pick: (s: ExerciseSession) => number | null, mode: 'max' | 'sum' = 'max'): ChartPoint[] {
  const byDay = new Map<string, number>()
  for (const s of sessions) {
    const v = pick(s)
    if (v === null || !Number.isFinite(v) || v <= 0) continue
    const key = dayKey(s.started_at, timeZone)
    const prev = byDay.get(key)
    byDay.set(key, prev === undefined ? v : mode === 'sum' ? prev + v : Math.max(prev, v))
  }
  return [...byDay.entries()].map(([key, value]) => ({ key, day: dayNumber(key), value })).sort((a, b) => a.day - b.day)
}

export interface WeekBucket {
  key: string
  day: number
  distance: number
  pairedDuration: number
  pairedDistance: number
}

/** Суммы по календарным неделям (неделя начинается по настройке). Недели без выполнений не попадают — на графике это разрыв, а не ноль. */
export function perWeek(sessions: ExerciseSession[], timeZone: string, weekStartsOn: 0 | 1): WeekBucket[] {
  const byWeek = new Map<string, WeekBucket>()
  for (const s of sessions) {
    const key = startOfWeekKey(dayKey(s.started_at, timeZone), weekStartsOn)
    const b = byWeek.get(key) ?? { key, day: dayNumber(key), distance: 0, pairedDuration: 0, pairedDistance: 0 }
    b.distance += s.total_distance
    b.pairedDuration += s.paired_duration ?? 0
    b.pairedDistance += s.paired_distance ?? 0
    byWeek.set(key, b)
  }
  return [...byWeek.values()].sort((a, b) => a.day - b.day)
}
