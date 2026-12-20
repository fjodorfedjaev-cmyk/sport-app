import type { IconType } from 'react-icons'
import { LuCalendarCheck, LuDumbbell, LuFootprints, LuRepeat, LuRuler, LuScale } from 'react-icons/lu'
import { MEASUREMENT_FIELDS } from '@/features/body/measurementFields'
import { SIDE_NOTE, formatDistance, formatWeight, weightUnitLabel } from '@/features/workouts/meta'
import { formatClock, formatNumber, plural } from '@/lib/format'
import { UNIT_LABEL, distanceFromM, distanceToM, lengthFromCm, lengthToCm, weightForInput, weightToKg } from '@/lib/units'
import type { DistanceUnit, Exercise, Goal, GoalType, LengthUnit, MeasurementField, WeightUnit } from '@/types/models'

// Описание видов целей, единицы и подписи. В базе всё метрическое.
// Для гантелей (load_per_hand) вес цели — одна гантель: подпись «кг/рука».

/** Признаки упражнения цели для подписей. */
export type GoalExerciseFlags = { load_per_hand?: boolean; reps_per_side?: boolean } | null | undefined

export interface GoalUnits {
  weight: WeightUnit
  distance: DistanceUnit
  length: LengthUnit
}

export const GOAL_TYPES: { type: GoalType; label: string; text: string; icon: IconType }[] = [
  { type: 'body_weight', label: 'Вес тела', text: 'Сбросить или набрать вес', icon: LuScale },
  { type: 'exercise_weight', label: 'Рабочий вес', text: 'Поднять больше в упражнении, например жим 100 кг', icon: LuDumbbell },
  { type: 'exercise_reps', label: 'Повторения', text: 'Больше повторов за подход, например 20 подтягиваний', icon: LuRepeat },
  { type: 'cardio', label: 'Кардио', text: 'Дистанция или время, например 5 км быстрее 25 минут', icon: LuFootprints },
  { type: 'frequency', label: 'Регулярность', text: 'Тренироваться N раз в неделю несколько недель подряд', icon: LuCalendarCheck },
  { type: 'measurement', label: 'Замер тела', text: 'Талия, бицепс, процент жира и другие обхваты', icon: LuRuler },
]

export const GOAL_TYPE_META = Object.fromEntries(GOAL_TYPES.map((t) => [t.type, t])) as Record<GoalType, (typeof GOAL_TYPES)[number]>

/** Подходит ли упражнение для вида цели (как проверка в базе). */
export function exerciseFitsGoal(type: GoalType, e: Pick<Exercise, 'tracking'>): boolean {
  if (type === 'exercise_weight') return e.tracking === 'weight_reps'
  if (type === 'exercise_reps') return e.tracking === 'reps' || e.tracking === 'weight_reps'
  if (type === 'cardio') return e.tracking === 'cardio'
  return false
}

export function measurementDef(field: MeasurementField | null) {
  return MEASUREMENT_FIELDS.find((f) => f.key === field) ?? MEASUREMENT_FIELDS[0]
}

/** Подпись единицы для поля ввода цели. */
export function targetSuffix(type: GoalType, units: GoalUnits, field: MeasurementField | null, ex?: GoalExerciseFlags): string {
  switch (type) {
    case 'body_weight':
      return UNIT_LABEL.weight[units.weight]
    case 'exercise_weight':
      return weightUnitLabel(units.weight, !!ex?.load_per_hand)
    case 'exercise_reps':
      return 'повт.'
    case 'cardio':
      return UNIT_LABEL.distance[units.distance]
    case 'frequency':
      return 'в неделю'
    case 'measurement':
      return measurementDef(field).kind === 'percent' ? '%' : UNIT_LABEL.length[units.length]
  }
}

/** Значение цели в базе → число в единицах пользователя (для поля ввода). */
export function toDisplayNumber(type: GoalType, value: number, units: GoalUnits, field: MeasurementField | null): number {
  switch (type) {
    case 'body_weight':
    case 'exercise_weight':
      return weightForInput(value, units.weight)
    case 'cardio':
      return distanceFromM(value, units.distance)
    case 'measurement':
      return measurementDef(field).kind === 'percent' ? value : lengthFromCm(value, units.length)
    default:
      return value
  }
}

/** Введённое число в единицах пользователя → значение для базы. */
export function fromDisplayNumber(type: GoalType, value: number, units: GoalUnits, field: MeasurementField | null): number {
  switch (type) {
    case 'body_weight':
    case 'exercise_weight':
      return weightToKg(value, units.weight)
    case 'cardio':
      return distanceToM(value, units.distance)
    case 'measurement':
      return measurementDef(field).kind === 'percent' ? Math.round(value * 10) / 10 : lengthToCm(value, units.length)
    default:
      return Math.round(value)
  }
}

/** Цель со временем на дистанции («5 км быстрее 25 минут»): значения — секунды, меньше — лучше. */
export function isTimedCardio(g: Pick<Goal, 'type' | 'target_duration_sec'>) {
  return g.type === 'cardio' && g.target_duration_sec !== null
}

/** Значение прогресса (текущее, стартовое, итоговое) с единицей. */
export function formatGoalValue(
  g: Pick<Goal, 'type' | 'target_duration_sec' | 'measurement_field'> & { exercise?: GoalExerciseFlags },
  value: number | null,
  units: GoalUnits,
): string {
  if (value === null) return '—'
  switch (g.type) {
    case 'body_weight':
      return formatWeight(value, units.weight)
    case 'exercise_weight':
      return formatWeight(value, units.weight, !!g.exercise?.load_per_hand)
    case 'exercise_reps':
      return `${formatNumber(value, 0)} повт.`
    case 'cardio':
      return isTimedCardio(g) ? formatClock(value) : formatDistance(value, units.distance)
    case 'frequency':
      return `${value} ${plural(value, 'неделя', 'недели', 'недель')}`
    case 'measurement': {
      const def = measurementDef(g.measurement_field)
      return def.kind === 'percent' ? `${formatNumber(value, 1)} %` : `${formatNumber(lengthFromCm(value, units.length), 1)} ${UNIT_LABEL.length[units.length]}`
    }
  }
}

/** Целевое значение в тех же единицах, что и прогресс. */
export function goalTargetValue(g: Pick<Goal, 'type' | 'target_value' | 'target_duration_sec' | 'target_weeks'>): number {
  if (g.type === 'cardio' && g.target_duration_sec !== null) return g.target_duration_sec
  if (g.type === 'frequency') return g.target_weeks ?? 1
  return g.target_value
}

/** Полная формулировка цели: «100 кг × 5», «5 км за 0:25:00», «3 раза в неделю, 4 недели подряд». */
export function describeTarget(
  g: Pick<Goal, 'type' | 'target_value' | 'target_reps' | 'target_duration_sec' | 'target_weeks' | 'measurement_field'> & { exercise?: GoalExerciseFlags },
  units: GoalUnits,
): string {
  switch (g.type) {
    case 'exercise_weight':
      return `${formatWeight(g.target_value, units.weight, !!g.exercise?.load_per_hand)}${g.target_reps && g.target_reps > 1 ? ` × ${g.target_reps}` : ''}`
    case 'exercise_reps':
      return `${formatNumber(g.target_value, 0)} повт.${g.exercise?.reps_per_side ? ` ${SIDE_NOTE}` : ''}`
    case 'cardio':
      return `${formatDistance(g.target_value, units.distance)}${g.target_duration_sec ? ` быстрее ${formatClock(g.target_duration_sec)}` : ''}`
    case 'frequency': {
      const n = g.target_value
      const w = g.target_weeks ?? 1
      return `${n} ${plural(n, 'раз', 'раза', 'раз')} в неделю, ${w} ${plural(w, 'неделя', 'недели', 'недель')} подряд`
    }
    default:
      return formatGoalValue({ ...g, target_duration_sec: null }, g.target_value, units)
  }
}

/** Автоматическое название: «Жим штанги лёжа 100 кг», «Вес 75 кг», «Талия 80 см». */
export function autoTitle(
  g: Pick<Goal, 'type' | 'target_value' | 'target_reps' | 'target_duration_sec' | 'target_weeks' | 'measurement_field'>,
  exercise: ({ name: string } & GoalExerciseFlags) | null,
  units: GoalUnits,
): string {
  const exerciseName = exercise?.name ?? null
  const target = describeTarget({ ...g, exercise }, units)
  let title: string
  switch (g.type) {
    case 'body_weight':
      title = `Вес ${target}`
      break
    case 'measurement':
      title = `${measurementDef(g.measurement_field).label} ${target}`
      break
    case 'frequency':
      title = `${g.target_value} ${plural(g.target_value, 'тренировка', 'тренировки', 'тренировок')} в неделю · ${g.target_weeks ?? 1} нед. подряд`
      break
    default:
      title = `${exerciseName ?? 'Упражнение'} ${target}`
  }
  return title.length > 80 ? `${title.slice(0, 79)}…` : title
}

/** Название цели для показа: своё, если задано, иначе автоматическое в текущих единицах. */
export function goalTitle(g: Goal, units: GoalUnits): string {
  return g.title ?? autoTitle(g, g.exercise, units)
}
