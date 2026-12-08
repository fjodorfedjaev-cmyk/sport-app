import { formatNumber, parseDecimal } from '@/lib/format'
import { distanceFromM, distanceToM, weightForInput, weightToKg } from '@/lib/units'
import type { Exercise, ExercisePerformance, SetValues, WorkoutContentItem, WorkoutExercise, WorkoutSet } from '@/types/models'
import { digitsToSeconds, secondsToDigits } from './DurationInput'
import { type Units, summarizeSets, trimSetToTracking } from './meta'

// Черновик тренировки: то, что пользователь вводит в поля (строки), и пересчёт
// в значения для базы (кг, метры, секунды). Если поле не трогали, сохраняется
// исходное значение без пересчёта туда-обратно.

interface SetStrings {
  reps: string
  weight: string
  /** цифры для поля «чч:мм:сс» */
  duration: string
  distance: string
}

export interface DraftSet extends SetStrings {
  key: string
  done: boolean
  /** Исходные значения (из базы или прошлой тренировки) и их строки */
  orig: SetValues | null
  origStr: SetStrings | null
}

export interface DraftExercise {
  key: string
  exercise: Exercise
  note: string
  sets: DraftSet[]
  /** «в прошлый раз: 3 × 8 × 60 кг» */
  hint: string | null
}

export const newKey = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

function toStrings(s: SetValues, units: Units): SetStrings {
  return {
    reps: s.reps !== null ? String(s.reps) : '',
    weight: s.weight_kg !== null ? formatNumber(weightForInput(s.weight_kg, units.weight), 2) : '',
    duration: secondsToDigits(s.duration_sec),
    distance: s.distance_m !== null ? formatNumber(distanceFromM(s.distance_m, units.distance), 2) : '',
  }
}

export function setToDraft(s: SetValues & { is_done?: boolean }, units: Units, done = false): DraftSet {
  const values: SetValues = { reps: s.reps, weight_kg: s.weight_kg, duration_sec: s.duration_sec, distance_m: s.distance_m }
  const str = toStrings(values, units)
  return { key: newKey(), ...str, done: s.is_done ?? done, orig: values, origStr: str }
}

export function emptySet(): DraftSet {
  return { key: newKey(), reps: '', weight: '', duration: '', distance: '', done: false, orig: null, origStr: null }
}

/** «+ подход»: копия предыдущего, ещё не выполненная. */
export function copySet(prev: DraftSet | undefined): DraftSet {
  if (!prev) return emptySet()
  return { ...prev, key: newKey(), done: false }
}

export type SetField = 'reps' | 'weight' | 'duration' | 'distance'

export interface ReadSet {
  values: SetValues
  invalid: SetField[]
}

const LIMITS = {
  reps: [1, 1000],
  weight: [0, 1000],
  duration: [1, 86400],
  distance: [0, 1_000_000],
} as const

/** Строки подхода → значения в кг, метрах и секундах + список неверных полей. */
export function readSet(d: DraftSet, exercise: Exercise, units: Units): ReadSet {
  const invalid: SetField[] = []
  const same = (f: SetField) => d.orig !== null && d.origStr !== null && d[f] === d.origStr[f]

  let reps: number | null = null
  if (same('reps')) reps = d.orig!.reps
  else if (d.reps.trim()) {
    const v = parseDecimal(d.reps)
    if (v === null || Number.isNaN(v) || !Number.isInteger(v) || v < LIMITS.reps[0] || v > LIMITS.reps[1]) invalid.push('reps')
    else reps = v
  }

  let weight: number | null = null
  if (same('weight')) weight = d.orig!.weight_kg
  else if (d.weight.trim()) {
    const v = parseDecimal(d.weight)
    const kg = v === null || Number.isNaN(v) ? NaN : weightToKg(v, units.weight)
    if (Number.isNaN(kg) || kg < LIMITS.weight[0] || kg > LIMITS.weight[1]) invalid.push('weight')
    else weight = kg
  }

  let duration: number | null = null
  if (same('duration')) duration = d.orig!.duration_sec
  else if (d.duration) {
    const v = digitsToSeconds(d.duration)
    if (v === null || v > LIMITS.duration[1]) invalid.push('duration')
    else duration = v
  }

  let distance: number | null = null
  if (same('distance')) distance = d.orig!.distance_m
  else if (d.distance.trim()) {
    const v = parseDecimal(d.distance)
    const m = v === null || Number.isNaN(v) ? NaN : distanceToM(v, units.distance)
    if (Number.isNaN(m) || m < LIMITS.distance[0] || m > LIMITS.distance[1]) invalid.push('distance')
    else distance = m
  }

  const values = trimSetToTracking({ reps, weight_kg: weight, duration_sec: duration, distance_m: distance }, exercise.tracking)
  return { values, invalid }
}

export const isEmptySet = (v: SetValues) => v.reps === null && v.duration_sec === null && (v.distance_m === null || v.distance_m === 0)

/**
 * Черновик → содержимое для сохранения.
 * strict (завершение, запись прошедшей): пустые подходы и упражнения без подходов отбрасываются,
 * неверные поля считаются в invalid. Для автосохранения неверные поля просто пропускаются.
 */
export function draftToContent(exercises: DraftExercise[], units: Units, strict: boolean): { items: WorkoutContentItem[]; invalid: number } {
  let invalid = 0
  const items: WorkoutContentItem[] = []
  for (const ex of exercises) {
    const sets: WorkoutSet[] = []
    for (const s of ex.sets) {
      const r = readSet(s, ex.exercise, units)
      invalid += r.invalid.length
      if (isEmptySet(r.values)) continue
      sets.push({ ...r.values, is_done: s.done })
    }
    if (strict && !sets.length) continue
    items.push({ exercise_id: ex.exercise.id, note: ex.note.trim() || null, sets })
  }
  return { items, invalid }
}

export function workoutToDraft(exercises: WorkoutExercise[], units: Units, opts: { keepDone: boolean }): DraftExercise[] {
  return exercises.map((we) => ({
    key: newKey(),
    exercise: we.exercise,
    note: we.note ?? '',
    sets: we.sets.length ? we.sets.map((s) => setToDraft({ ...s, is_done: opts.keepDone ? s.is_done : false }, units)) : [emptySet()],
    hint: null,
  }))
}

/** Новое упражнение в тренировке: подходы как в прошлый раз (или один пустой) и подсказка. */
export function exerciseFromHistory(exercise: Exercise, last: ExercisePerformance | undefined, units: Units): DraftExercise {
  return {
    key: newKey(),
    exercise,
    note: '',
    sets: last?.sets.length ? last.sets.map((s) => setToDraft(s, units)) : [emptySet()],
    hint: last?.sets.length ? `в прошлый раз: ${summarizeSets(last.sets, units)}` : null,
  }
}

export function hintFor(last: ExercisePerformance | undefined, units: Units) {
  return last?.sets.length ? `в прошлый раз: ${summarizeSets(last.sets, units)}` : null
}
