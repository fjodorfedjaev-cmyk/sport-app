import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'

// Избранные упражнения. RLS отдаёт только свои строки; добавить можно только
// системное или своё упражнение (триггер в базе).

export interface FavoriteRow {
  exercise_id: string
  created_at: string
}

export async function listFavorites(): Promise<FavoriteRow[]> {
  const { data, error } = await supabase.from('exercise_favorites').select('exercise_id, created_at').order('created_at').limit(2000)
  if (error) throw toAppError(error)
  return (data ?? []) as FavoriteRow[]
}

export async function addFavorite(exerciseId: string): Promise<void> {
  const { error } = await supabase.from('exercise_favorites').insert({ exercise_id: exerciseId })
  // Уже в избранном (например, нажали на другом устройстве) — не ошибка
  if (error && (error as { code?: string }).code !== '23505') throw toAppError(error)
  emitDataChange('favorites')
}

export async function removeFavorite(exerciseId: string): Promise<void> {
  const { error } = await supabase.from('exercise_favorites').delete().eq('exercise_id', exerciseId)
  if (error) throw toAppError(error)
  emitDataChange('favorites')
}
