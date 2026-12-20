import type { MeasurementField, MeasurementValues } from '@/types/models'

// Описание замеров тела: подписи и допустимые диапазоны (как check в базе).
// Обхваты хранятся в см и показываются в единицах пользователя; жир — всегда в %.

export interface MeasurementFieldDef {
  key: MeasurementField
  label: string
  kind: 'length' | 'percent'
  min: number
  max: number
}

export const MEASUREMENT_FIELDS: MeasurementFieldDef[] = [
  { key: 'chest_cm', label: 'Грудь', kind: 'length', min: 40, max: 250 },
  { key: 'waist_cm', label: 'Талия', kind: 'length', min: 40, max: 250 },
  { key: 'hips_cm', label: 'Бёдра', kind: 'length', min: 40, max: 250 },
  { key: 'shoulders_cm', label: 'Плечи', kind: 'length', min: 50, max: 250 },
  { key: 'neck_cm', label: 'Шея', kind: 'length', min: 20, max: 80 },
  { key: 'biceps_cm', label: 'Бицепс', kind: 'length', min: 10, max: 80 },
  { key: 'forearm_cm', label: 'Предплечье', kind: 'length', min: 15, max: 60 },
  { key: 'thigh_cm', label: 'Бедро (одно)', kind: 'length', min: 20, max: 120 },
  { key: 'calf_cm', label: 'Икра', kind: 'length', min: 15, max: 80 },
  { key: 'body_fat_pct', label: 'Процент жира', kind: 'percent', min: 2, max: 70 },
]

export const ALL_MEASUREMENT_KEYS: MeasurementField[] = MEASUREMENT_FIELDS.map((f) => f.key)

export function isMeasurementField(v: unknown): v is MeasurementField {
  return typeof v === 'string' && (ALL_MEASUREMENT_KEYS as string[]).includes(v)
}

export function emptyMeasurementValues(): MeasurementValues {
  return Object.fromEntries(ALL_MEASUREMENT_KEYS.map((k) => [k, null])) as MeasurementValues
}
