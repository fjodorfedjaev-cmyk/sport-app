import { formatClock, formatNumber } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, weightFromKg } from '@/lib/units'
import type { DistanceUnit, Exercise, ExerciseKind, ExerciseTracking, MuscleGroup, SetValues, WeightUnit } from '@/types/models'

// Подписи и форматирование для упражнений и подходов.

export const MUSCLE_GROUPS: { value: MuscleGroup; label: string }[] = [
  { value: 'chest', label: 'Грудь' },
  { value: 'back', label: 'Спина' },
  { value: 'legs', label: 'Ноги' },
  { value: 'shoulders', label: 'Плечи' },
  { value: 'arms', label: 'Руки' },
  { value: 'core', label: 'Пресс' },
  { value: 'full_body', label: 'Всё тело' },
]

export const MUSCLE_LABEL = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m.value, m.label])) as Record<MuscleGroup, string>

export const KIND_LABEL: Record<ExerciseKind, string> = { strength: 'Силовое', cardio: 'Кардио' }

export const TRACKING_OPTIONS: Record<ExerciseKind, { value: ExerciseTracking; label: string }[]> = {
  strength: [
    { value: 'weight_reps', label: 'Вес и повторы' },
    { value: 'reps', label: 'Повторы' },
    { value: 'duration', label: 'Время' },
  ],
  cardio: [
    { value: 'cardio', label: 'Время и дистанция' },
    { value: 'duration', label: 'Только время' },
  ],
}

/** «на каждую сторону» — повторы делаются на каждую руку/ногу по очереди. */
export const SIDE_NOTE = 'на каждую сторону'

export function exerciseSubtitle(e: Exercise) {
  if (e.kind === 'cardio') return e.tracking === 'cardio' ? 'Кардио · время и дистанция' : 'Кардио · время'
  const how = e.tracking === 'weight_reps' ? (e.load_per_hand ? 'вес на руку и повторы' : 'вес и повторы') : e.tracking === 'reps' ? 'повторы' : 'время'
  const side = e.reps_per_side && e.tracking !== 'duration' ? ` ${SIDE_NOTE}` : ''
  return `${e.muscle_group ? MUSCLE_LABEL[e.muscle_group] : 'Силовое'} · ${how}${side}`
}

/** Признаки упражнения для подписей: «кг/рука», «свой вес», «на каждую сторону». */
export type LoadFlags = Partial<Pick<Exercise, 'tracking' | 'load_per_hand' | 'reps_per_side'>> | null | undefined

export interface Units {
  weight: WeightUnit
  distance: DistanceUnit
}

/** «кг» или «кг/рука» (вес одной гантели). */
export function weightUnitLabel(unit: WeightUnit, perHand?: boolean) {
  return perHand ? `${UNIT_LABEL.weight[unit]}/рука` : UNIT_LABEL.weight[unit]
}

export function formatWeight(kg: number, unit: WeightUnit, perHand = false) {
  return `${formatNumber(weightFromKg(kg, unit), 1)} ${weightUnitLabel(unit, perHand)}`
}

export function formatDistance(m: number, unit: DistanceUnit) {
  return `${formatNumber(distanceFromM(m, unit), 2)} ${UNIT_LABEL.distance[unit]}`
}

/** Наклон: «4%», «−2,5%». */
const formatIncline = (pct: number) => `${formatNumber(pct, 1).replace('-', '−')}%`

/**
 * Один подход: «8 × 60 кг», «8 × 24 кг/рука», «12 × свой вес», «12 повт.», «0:01:30»,
 * «5 км · 0:30:00 · наклон 4%». ex — признаки упражнения (вес на руку, вес необязателен).
 */
export function formatSet(s: SetValues, units: Units, ex?: LoadFlags): string {
  const parts: string[] = []
  const perHand = !!ex?.load_per_hand
  if (s.reps !== null) {
    if (s.weight_kg !== null && s.weight_kg > 0) parts.push(`${s.reps} × ${formatWeight(s.weight_kg, units.weight, perHand)}`)
    else parts.push(ex?.tracking === 'weight_reps' ? `${s.reps} × свой вес` : `${s.reps} повт.`)
  } else if (s.weight_kg !== null && s.weight_kg > 0) parts.push(formatWeight(s.weight_kg, units.weight, perHand))
  if (s.distance_m !== null && s.distance_m > 0) parts.push(formatDistance(s.distance_m, units.distance))
  if (s.duration_sec !== null) parts.push(formatClock(s.duration_sec))
  if (s.incline_pct !== null) parts.push(`наклон ${formatIncline(s.incline_pct)}`)
  return parts.join(' · ') || '—'
}

const sameSet = (a: SetValues, b: SetValues) =>
  a.reps === b.reps && a.weight_kg === b.weight_kg && a.duration_sec === b.duration_sec && a.distance_m === b.distance_m && a.incline_pct === b.incline_pct

/** Кратко о нескольких подходах: «3 × 8 × 60 кг» или «8 × 60 кг, 6 × 60 кг» (+ «, на каждую сторону»). */
export function summarizeSets(sets: SetValues[], units: Units, ex?: LoadFlags): string {
  if (!sets.length) return 'без подходов'
  const text =
    sets.length > 1 && sets.every((s) => sameSet(s, sets[0])) ? `${sets.length} × ${formatSet(sets[0], units, ex)}` : sets.map((s) => formatSet(s, units, ex)).join(', ')
  return ex?.reps_per_side && sets.some((s) => s.reps !== null) ? `${text}, ${SIDE_NOTE}` : text
}

/** Что показывать в строке подхода для способа учёта. */
export function setFields(tracking: ExerciseTracking) {
  return {
    weight: tracking === 'weight_reps',
    reps: tracking === 'weight_reps' || tracking === 'reps',
    duration: tracking === 'duration' || tracking === 'cardio',
    distance: tracking === 'cardio',
  }
}

/** Убираем значения, которые не относятся к способу учёта упражнения. */
export function trimSetToTracking<T extends SetValues>(s: T, tracking: ExerciseTracking): T {
  const f = setFields(tracking)
  return {
    ...s,
    reps: f.reps ? s.reps : null,
    weight_kg: f.weight ? s.weight_kg : null,
    duration_sec: f.duration ? s.duration_sec : null,
    distance_m: f.distance ? s.distance_m : null,
    incline_pct: f.duration ? s.incline_pct : null,
  }
}

export function workoutTitle(title: string | null | undefined) {
  return title?.trim() || 'Тренировка'
}

/** Поиск без учёта регистра и «ё». */
export function normalizeSearch(s: string) {
  return s.toLowerCase().replace(/ё/g, 'е').trim()
}
