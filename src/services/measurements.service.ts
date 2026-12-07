import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import { ALL_MEASUREMENT_KEYS } from '@/features/body/measurementFields'
import type { BodyMeasurement, MeasurementInput } from '@/types/models'

// Замеры тела. В базе обхваты всегда в сантиметрах, жир — в процентах.
// Пересчёт в дюймы — в интерфейсе через lib/units.

const COLUMNS = ['id', 'measured_at', 'note', ...ALL_MEASUREMENT_KEYS].join(', ')
const PAGE = 1000

function normalize(row: BodyMeasurement): BodyMeasurement {
  const out = { ...row }
  for (const k of ALL_MEASUREMENT_KEYS) out[k] = row[k] === null || row[k] === undefined ? null : Number(row[k])
  return out
}

/** Все замеры, новые сверху. */
export async function listMeasurements(): Promise<BodyMeasurement[]> {
  const all: BodyMeasurement[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('body_measurements')
      .select(COLUMNS)
      .order('measured_at', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw toAppError(error)
    const rows = (data ?? []) as unknown as BodyMeasurement[]
    all.push(...rows.map(normalize))
    if (rows.length < PAGE) return all
  }
}

export async function addMeasurement(input: MeasurementInput): Promise<BodyMeasurement> {
  const { data, error } = await supabase.from('body_measurements').insert(input).select(COLUMNS).single()
  if (error) throw toAppError(error)
  emitDataChange('measurements')
  return normalize(data as unknown as BodyMeasurement)
}

export async function updateMeasurement(id: string, input: MeasurementInput): Promise<BodyMeasurement> {
  const { data, error } = await supabase.from('body_measurements').update(input).eq('id', id).select(COLUMNS).maybeSingle()
  if (error) throw toAppError(error)
  if (!data) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('measurements')
  return normalize(data as unknown as BodyMeasurement)
}

export async function deleteMeasurement(id: string): Promise<void> {
  const { data, error } = await supabase.from('body_measurements').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('measurements')
}
