import { dayKeyFromNumber, dayNumber, dayStartIso, startOfWeekKey, todayKey } from '@/lib/dates'
import { formatMinSec } from '@/lib/format'
import { UNIT_LABEL, paceFromSecPerKm } from '@/lib/units'
import type { DistanceUnit } from '@/types/models'

// Календарные периоды аналитики в часовом поясе профиля и форматирование темпа.

export type CalendarPeriod = 'week' | 'month' | 'year'

export interface PeriodRange {
  /** Первый день периода и первый день следующего (YYYY-MM-DD). */
  fromKey: string
  toKey: string
  fromIso: string
  toIso: string
}

function range(fromKey: string, toKey: string, timeZone: string): PeriodRange {
  return { fromKey, toKey, fromIso: dayStartIso(fromKey, timeZone), toIso: dayStartIso(toKey, timeZone) }
}

const pad = (n: number) => String(n).padStart(2, '0')
const monthKey = (y: number, m: number) => (m > 12 ? `${y + 1}-01-01` : m < 1 ? `${y - 1}-12-01` : `${y}-${pad(m)}-01`)

/** Текущий календарный период и предыдущий такой же. Неделя начинается по настройке. */
export function calendarPeriods(period: CalendarPeriod, timeZone: string, weekStartsOn: 0 | 1): { current: PeriodRange; previous: PeriodRange } {
  const today = todayKey(timeZone)
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  if (period === 'week') {
    const start = dayNumber(startOfWeekKey(today, weekStartsOn))
    return {
      current: range(dayKeyFromNumber(start), dayKeyFromNumber(start + 7), timeZone),
      previous: range(dayKeyFromNumber(start - 7), dayKeyFromNumber(start), timeZone),
    }
  }
  if (period === 'month') {
    return { current: range(monthKey(y, m), monthKey(y, m + 1), timeZone), previous: range(monthKey(y, m - 1), monthKey(y, m), timeZone) }
  }
  return { current: range(`${y}-01-01`, `${y + 1}-01-01`, timeZone), previous: range(`${y - 1}-01-01`, `${y}-01-01`, timeZone) }
}

export const PERIOD_COMPARE: Record<CalendarPeriod, { to: string; same: string; prev: string; both: string }> = {
  week: { to: 'к прошлой неделе', same: 'как на прошлой неделе', prev: 'прошлая неделя', both: 'эту и прошлую неделю' },
  month: { to: 'к прошлому месяцу', same: 'как в прошлом месяце', prev: 'прошлый месяц', both: 'этот и прошлый месяц' },
  year: { to: 'к прошлому году', same: 'как в прошлом году', prev: 'прошлый год', both: 'этот и прошлый год' },
}

/** Темп «5:30 /км» из секунд на километр. */
export function formatPace(secPerKm: number, unit: DistanceUnit) {
  return `${formatMinSec(paceFromSecPerKm(secPerKm, unit))} /${UNIT_LABEL.distance[unit]}`
}

/** Начало периода «последние N дней» (номер дня). */
export function daysAgo(days: number, timeZone: string) {
  return dayNumber(todayKey(timeZone)) - (days - 1)
}
