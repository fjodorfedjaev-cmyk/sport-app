import type { DistanceUnit, LengthUnit, WeightUnit } from '@/types/models'

// В базе всегда храним метрические значения (кг, см, км).
// Пересчёт в выбранные пользователем единицы — только при показе и вводе.

const CM_PER_IN = 2.54
const KG_PER_LB = 0.45359237
const KM_PER_MI = 1.609344

export const UNIT_LABEL = {
  weight: { kg: 'кг', lb: 'lb' } satisfies Record<WeightUnit, string>,
  length: { cm: 'см', in: 'in' } satisfies Record<LengthUnit, string>,
  distance: { km: 'км', mi: 'mi' } satisfies Record<DistanceUnit, string>,
}

const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits

export function lengthFromCm(cm: number, unit: LengthUnit) {
  return unit === 'cm' ? round(cm) : round(cm / CM_PER_IN)
}
export function lengthToCm(value: number, unit: LengthUnit) {
  return unit === 'cm' ? round(value) : round(value * CM_PER_IN)
}
export function weightFromKg(kg: number, unit: WeightUnit) {
  return unit === 'kg' ? round(kg) : round(kg / KG_PER_LB)
}
export function weightToKg(value: number, unit: WeightUnit) {
  return unit === 'kg' ? round(value, 2) : round(value * KG_PER_LB, 2)
}
export function distanceFromKm(km: number, unit: DistanceUnit) {
  return unit === 'km' ? round(km, 2) : round(km / KM_PER_MI, 2)
}
export function distanceToKm(value: number, unit: DistanceUnit) {
  return unit === 'km' ? value : value * KM_PER_MI
}

/** Метры (как в базе) → км или мили для показа. */
export function distanceFromM(m: number, unit: DistanceUnit) {
  return distanceFromKm(m / 1000, unit)
}
/** Введённые км или мили → метры для базы (до 0,1 м). */
export function distanceToM(value: number, unit: DistanceUnit) {
  return round(distanceToKm(value, unit) * 1000, 1)
}

/** Вес из базы для показа: до 0,1 кг/фунта, но 2,25 кг не превращается в 2,3. */
export function weightForInput(kg: number, unit: WeightUnit) {
  return unit === 'kg' ? round(kg, 2) : round(kg / KG_PER_LB, 1)
}

/** Темп: секунды на километр (как считает база) → секунды на км или милю. */
export function paceFromSecPerKm(secPerKm: number, unit: DistanceUnit) {
  return unit === 'km' ? secPerKm : secPerKm * KM_PER_MI
}
