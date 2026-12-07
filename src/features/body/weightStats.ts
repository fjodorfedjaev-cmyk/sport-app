import { dayKey, dayNumber } from '@/lib/dates'
import type { WeightEntry } from '@/types/models'

// Расчёты по взвешиваниям. Всё в килограммах; пересчёт в единицы пользователя — при показе.

const DAY_MS = 86_400_000

export type WeightChange = { status: 'ok'; diffKg: number; baseline: WeightEntry } | { status: 'insufficient' }

/**
 * Изменение за период: последняя запись минус последняя запись на начало периода.
 * Если в периоде нет свежего взвешивания или нет записи до его начала — «мало данных».
 */
export function computeChange(latest: WeightEntry | null, baseline: WeightEntry | null, days: number, now = Date.now()): WeightChange {
  if (!latest || !baseline || latest.id === baseline.id) return { status: 'insufficient' }
  const start = now - days * DAY_MS
  if (new Date(latest.measured_at).getTime() <= start) return { status: 'insufficient' }
  if (new Date(baseline.measured_at).getTime() > start) return { status: 'insufficient' }
  return { status: 'ok', diffKg: latest.weight_kg - baseline.weight_kg, baseline }
}

export function periodStartIso(days: number, now = Date.now()) {
  return new Date(now - days * DAY_MS).toISOString()
}

/** То же по полному списку (новые сверху). */
export function changeFromList(entries: WeightEntry[], days: number, now = Date.now()): WeightChange {
  const start = now - days * DAY_MS
  const baseline = entries.find((e) => new Date(e.measured_at).getTime() <= start) ?? null
  return computeChange(entries[0] ?? null, baseline, days, now)
}

export interface DayPoint {
  key: string
  day: number
  avgKg: number
  count: number
}

/** Одна точка на день — среднее за день (по часовому поясу пользователя), по возрастанию дат. */
export function dailyAverages(entries: WeightEntry[], timeZone: string, fromDay: number): DayPoint[] {
  const byDay = new Map<string, { sum: number; count: number }>()
  for (const e of entries) {
    const key = dayKey(e.measured_at, timeZone)
    if (dayNumber(key) < fromDay) continue
    const acc = byDay.get(key) ?? { sum: 0, count: 0 }
    acc.sum += e.weight_kg
    acc.count += 1
    byDay.set(key, acc)
  }
  return [...byDay.entries()]
    .map(([key, { sum, count }]) => ({ key, day: dayNumber(key), avgKg: sum / count, count }))
    .sort((a, b) => a.day - b.day)
}

export interface DayGroup<T> {
  key: string
  items: T[]
}

/** Группировка записей (новые сверху) по дням в поясе пользователя. */
export function groupByDay<T extends { measured_at: string }>(items: T[], timeZone: string): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const item of items) {
    const key = dayKey(item.measured_at, timeZone)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, items: [item] })
  }
  return groups
}
