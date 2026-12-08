import { dayKey, dayKeyFromNumber, dayNumber, startOfWeekKey, todayKey } from '@/lib/dates'
import type { Goal, GoalValue } from '@/types/models'
import { goalTargetValue, isTimedCardio } from './meta'

// Расчёт прогресса цели. Чистые функции: на вход цель и текущие значения, на выход — проценты.

export interface GoalProgress {
  /** Текущее значение в единицах вида (как start_value / target) или null, если записей ещё нет */
  current: number | null
  /** Стартовое значение (для регулярности всегда 0) */
  start: number | null
  target: number
  /** 0–100 или null, если старт неизвестен */
  pct: number | null
  reached: boolean
  /** Дата последней подходящей записи */
  lastAt: string | null
  /** Регулярность: тренировок на этой неделе / нужно */
  week?: { done: number; need: number }
}

/** В какую сторону «лучше»: больше (вес в упражнении, повторы, дистанция, недели) или меньше (время). */
export function goalDirection(g: Goal, baseline: number | null): 'up' | 'down' {
  if (isTimedCardio(g)) return 'down'
  if (g.type === 'body_weight' || g.type === 'measurement') {
    return baseline !== null && goalTargetValue(g) < baseline ? 'down' : 'up'
  }
  return 'up'
}

export function computeProgress(g: Goal, value: GoalValue | undefined, frequency?: FrequencyStats): GoalProgress {
  const target = goalTargetValue(g)
  let current: number | null
  let start: number | null
  let lastAt: string | null
  let week: GoalProgress['week']
  if (g.type === 'frequency') {
    current = frequency?.streak ?? 0
    start = 0
    lastAt = frequency?.lastAt ?? null
    week = { done: frequency?.thisWeek ?? 0, need: g.target_value }
  } else {
    current = value?.value ?? null
    start = g.start_value ?? current
    lastAt = value?.last_at ?? null
  }
  const dir = goalDirection(g, start ?? current)
  const reached = current !== null && (dir === 'up' ? current >= target : current <= target)
  let pct: number | null = null
  if (reached) pct = 100
  else if (current !== null && start !== null) {
    const span = dir === 'up' ? target - start : start - target
    const done = dir === 'up' ? current - start : start - current
    pct = span > 0 ? Math.max(0, Math.min(99, Math.floor((done / span) * 100))) : 0
  }
  return { current, start, target, pct, reached, lastAt, week }
}

/* ---------- Регулярность ---------- */

export interface FrequencyStats {
  /** Недель подряд с нормой (текущая неделя считается, если норма уже выполнена) */
  streak: number
  thisWeek: number
  lastAt: string | null
}

export function frequencyStats(starts: string[], perWeek: number, timeZone: string, weekStartsOn: 0 | 1): FrequencyStats {
  const counts = new Map<string, number>()
  for (const iso of starts) {
    const wk = startOfWeekKey(dayKey(iso, timeZone), weekStartsOn)
    counts.set(wk, (counts.get(wk) ?? 0) + 1)
  }
  const current = startOfWeekKey(todayKey(timeZone), weekStartsOn)
  const thisWeek = counts.get(current) ?? 0
  let streak = thisWeek >= perWeek ? 1 : 0
  let n = dayNumber(current) - 7
  while ((counts.get(dayKeyFromNumber(n)) ?? 0) >= perWeek) {
    streak++
    n -= 7
  }
  const lastAt = starts.reduce<string | null>((max, s) => (max === null || s > max ? s : max), null)
  return { streak, thisWeek, lastAt }
}

/** Сколько недель назад нужно смотреть тренировки для целей на регулярность. */
export const FREQUENCY_LOOKBACK_WEEKS = 60

/* ---------- Срок ---------- */

export type DeadlineInfo = { kind: 'none' } | { kind: 'left'; days: number } | { kind: 'today' } | { kind: 'passed' }

export function deadlineInfo(deadline: string | null, timeZone: string): DeadlineInfo {
  if (!deadline) return { kind: 'none' }
  const diff = dayNumber(deadline) - dayNumber(todayKey(timeZone))
  if (diff < 0) return { kind: 'passed' }
  if (diff === 0) return { kind: 'today' }
  return { kind: 'left', days: diff }
}
