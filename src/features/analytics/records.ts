import { SIDE_NOTE, formatWeight, formatDistance, type Units } from '@/features/workouts/meta'
import { formatClock, plural } from '@/lib/format'
import type { PersonalRecord, RecordKind } from '@/types/models'
import { formatPace } from './periods'

// Подписи и значения личных рекордов (рекорды считает функция personal_records в базе).

export const RECORD_ORDER: RecordKind[] = ['best_weight', 'weight_3', 'weight_5', 'weight_10', 'max_reps', 'max_duration', 'max_distance', 'best_pace']

export const RECORD_LABEL: Record<RecordKind, string> = {
  best_weight: 'Лучший вес',
  weight_3: 'Лучший вес на 3 повтора',
  weight_5: 'Лучший вес на 5 повторов',
  weight_10: 'Лучший вес на 10 повторов',
  max_reps: 'Больше всего повторов',
  max_duration: 'Самое долгое время',
  max_distance: 'Самая длинная дистанция',
  best_pace: 'Лучший темп (от 1 км)',
}

const reps = (n: number) => `${n} ${plural(n, 'повтор', 'повтора', 'повторов')}`

/** Значение рекорда: «100 кг», «12 повторов», «0:05:00», «5 км», «5:30 /км». */
export function recordValue(r: PersonalRecord, units: Units): string {
  switch (r.record) {
    case 'best_weight':
    case 'weight_3':
    case 'weight_5':
    case 'weight_10':
      return formatWeight(r.value, units.weight, r.load_per_hand)
    case 'max_reps':
      return r.reps_per_side ? `${reps(r.value)} ${SIDE_NOTE}` : reps(r.value)
    case 'max_duration':
      return formatClock(r.value)
    case 'max_distance':
      return formatDistance(r.value, units.distance)
    case 'best_pace':
      return formatPace(r.value, units.distance)
  }
}

/** Подробность подхода: «× 5 повторов», «с весом 60 кг», «5 км за 0:30:00». */
export function recordDetail(r: PersonalRecord, units: Units): string | null {
  switch (r.record) {
    case 'best_weight':
    case 'weight_3':
    case 'weight_5':
    case 'weight_10':
      return r.reps ? `× ${reps(r.reps)}${r.reps_per_side ? ` ${SIDE_NOTE}` : ''}` : null
    case 'max_reps':
      return r.weight_kg && r.weight_kg > 0 ? `с весом ${formatWeight(r.weight_kg, units.weight, r.load_per_hand)}` : null
    case 'max_duration':
      return r.distance_m && r.distance_m > 0 ? formatDistance(r.distance_m, units.distance) : null
    case 'max_distance':
      return r.duration_sec ? `за ${formatClock(r.duration_sec)}` : null
    case 'best_pace':
      return r.distance_m && r.duration_sec ? `${formatDistance(r.distance_m, units.distance)} за ${formatClock(r.duration_sec)}` : null
  }
}
