import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import type { WeightEntry, WeightInput } from '@/types/models'

// Взвешивания. В базе вес всегда в килограммах; пересчёт в фунты — в интерфейсе через lib/units.
// RLS отдаёт только записи текущего пользователя, user_id проставляется базой.

const COLUMNS = 'id, measured_at, weight_kg, note'
const PAGE = 1000

function normalize(row: WeightEntry): WeightEntry {
  return { ...row, weight_kg: Number(row.weight_kg) }
}

/** Все взвешивания, новые сверху. */
export async function listWeights(): Promise<WeightEntry[]> {
  const all: WeightEntry[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('weight_entries')
      .select(COLUMNS)
      .order('measured_at', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw toAppError(error)
    const rows = (data ?? []) as WeightEntry[]
    all.push(...rows.map(normalize))
    if (rows.length < PAGE) return all
  }
}

/**
 * Взвешивания с указанного момента плюс последнее до него (точка отсчёта для «изменения за период»).
 * Новые сверху.
 */
export async function listWeightsWithBaseline(sinceIso: string): Promise<WeightEntry[]> {
  const [recent, baseline] = await Promise.all([
    supabase
      .from('weight_entries')
      .select(COLUMNS)
      .gt('measured_at', sinceIso)
      .order('measured_at', { ascending: false })
      .order('created_at', { ascending: false }),
    getWeightAtOrBefore(sinceIso),
  ])
  if (recent.error) throw toAppError(recent.error)
  const rows = ((recent.data ?? []) as WeightEntry[]).map(normalize)
  return baseline ? [...rows, baseline] : rows
}

/** Последнее взвешивание не позже указанного момента. */
async function getWeightAtOrBefore(iso: string): Promise<WeightEntry | null> {
  const { data, error } = await supabase
    .from('weight_entries')
    .select(COLUMNS)
    .lte('measured_at', iso)
    .order('measured_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw toAppError(error)
  return data ? normalize(data as WeightEntry) : null
}

export async function addWeight(input: WeightInput): Promise<WeightEntry> {
  const { data, error } = await supabase.from('weight_entries').insert(input).select(COLUMNS).single()
  if (error) throw toAppError(error)
  emitDataChange('weight')
  return normalize(data as WeightEntry)
}

export async function updateWeight(id: string, input: WeightInput): Promise<WeightEntry> {
  const { data, error } = await supabase.from('weight_entries').update(input).eq('id', id).select(COLUMNS).maybeSingle()
  if (error) throw toAppError(error)
  if (!data) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('weight')
  return normalize(data as WeightEntry)
}

export async function deleteWeight(id: string): Promise<void> {
  const { data, error } = await supabase.from('weight_entries').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('weight')
}
