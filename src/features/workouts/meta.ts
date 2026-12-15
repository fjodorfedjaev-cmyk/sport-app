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

export function exerciseSubtitle(e: Exercise) {
  if (e.kind === 'cardio') return e.tracking === 'cardio' ? 'Кардио · время и дистанция' : 'Кардио · время'
  const how = e.tracking === 'weight_reps' ? 'вес и повторы' : e.tracking === 'reps' ? 'повторы' : 'время'
  return `${e.muscle_group ? MUSCLE_LABEL[e.muscle_group] : 'Силовое'} · ${how}`
}

export interface Units {
  weight: WeightUnit
  distance: DistanceUnit
}

export function formatWeight(kg: number, unit: WeightUnit) {
  return `${formatNumber(weightFromKg(kg, unit), 1)} ${UNIT_LABEL.weight[unit]}`
}

export function formatDistance(m: number, unit: DistanceUnit) {
  return `${formatNumber(distanceFromM(m, unit), 2)} ${UNIT_LABEL.distance[unit]}`
}

/** Наклон: «4%», «−2,5%». */
const formatIncline = (pct: number) => `${formatNumber(pct, 1).replace('-', '−')}%`

/** Один подход: «8 × 60 кг», «12 повт.», «0:01:30», «5 км · 0:30:00 · наклон 4%». */
export function formatSet(s: SetValues, units: Units): string {
  const parts: string[] = []
  if (s.reps !== null) parts.push(s.weight_kg !== null && s.weight_kg > 0 ? `${s.reps} × ${formatWeight(s.weight_kg, units.weight)}` : `${s.reps} повт.`)
  else if (s.weight_kg !== null && s.weight_kg > 0) parts.push(formatWeight(s.weight_kg, units.weight))
  if (s.distance_m !== null && s.distance_m > 0) parts.push(formatDistance(s.distance_m, units.distance))
  if (s.duration_sec !== null) parts.push(formatClock(s.duration_sec))
  if (s.incline_pct !== null) parts.push(`наклон ${formatIncline(s.incline_pct)}`)
  return parts.join(' · ') || '—'
}

const sameSet = (a: SetValues, b: SetValues) =>
  a.reps === b.reps && a.weight_kg === b.weight_kg && a.duration_sec === b.duration_sec && a.distance_m === b.distance_m && a.incline_pct === b.incline_pct

/** Кратко о нескольких подходах: «3 × 8 × 60 кг» или «8 × 60 кг, 6 × 60 кг». */
export function summarizeSets(sets: SetValues[], units: Units): string {
  if (!sets.length) return 'без подходов'
  if (sets.length > 1 && sets.every((s) => sameSet(s, sets[0]))) return `${sets.length} × ${formatSet(sets[0], units)}`
  return sets.map((s) => formatSet(s, units)).join(', ')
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
