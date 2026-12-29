import type { WeightEntry } from '@/types/models'
import { dayKey, dayNumber, todayKey } from './dates'

// Изменение веса за период — по средним за неделю, а не по двум отдельным взвешиваниям:
// так скачки от воды и еды почти не влияют. Единственное место этого расчёта:
// карточка «Вес» на главной и Тело → Вес. Значения — в килограммах.

const WINDOW_DAYS = 7
const MIN_ENTRIES = 2

export type WeightChangePeriod = 7 | 30

/** За сколько дней (включая сегодня) нужны взвешивания, чтобы посчитать оба периода. */
export const WEIGHT_CHANGE_DAYS = 30 + WINDOW_DAYS

export type WeightChange = { status: 'ok'; currentKg: number; baselineKg: number; diffKg: number } | { status: 'insufficient' }

/**
 * Среднее всех взвешиваний за последние 7 дней (сегодня и 6 дней до) минус среднее
 * за 7 дней со сдвигом на период: дни 7–13 назад или 30–36 назад (по поясу профиля).
 * В каждом окне нужно хотя бы 2 взвешивания, иначе — «мало данных».
 */
export function weightChange(entries: WeightEntry[], period: WeightChangePeriod, timeZone: string): WeightChange {
  const today = dayNumber(todayKey(timeZone))
  const average = (offset: number) => {
    const values = entries
      .filter((e) => {
        const ago = today - dayNumber(dayKey(e.measured_at, timeZone))
        return ago >= offset && ago < offset + WINDOW_DAYS
      })
      .map((e) => e.weight_kg)
    return values.length >= MIN_ENTRIES ? values.reduce((s, v) => s + v, 0) / values.length : null
  }
  const currentKg = average(0)
  const baselineKg = average(period)
  if (currentKg === null || baselineKg === null) return { status: 'insufficient' }
  return { status: 'ok', currentKg, baselineKg, diffKg: currentKg - baselineKg }
}

/** Оценка изменения: good — ближе к цели, bad — дальше от неё, none — цели нет или данных мало. */
export function weightChangeTone(change: WeightChange, targetKg: number | null): 'good' | 'bad' | 'none' {
  if (change.status !== 'ok' || targetKg === null) return 'none'
  const closer = Math.abs(change.baselineKg - targetKg) - Math.abs(change.currentKg - targetKg)
  if (Math.abs(closer) < 0.005) return 'none'
  return closer > 0 ? 'good' : 'bad'
}
