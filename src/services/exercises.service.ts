import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import type { Exercise, ExerciseInput, ExercisePerformance, SetValues } from '@/types/models'

// Библиотека упражнений: системные (user_id = null, менять нельзя) и свои.
// RLS отдаёт системные и собственные упражнения; чужие не видны.

export const EXERCISE_COLUMNS = 'id, user_id, name, kind, tracking, muscle_group, is_archived, supports_incline, load_per_hand, reps_per_side'

function ownError(err: unknown): AppError {
  const e = err as { code?: string }
  if (e?.code === '23505') return new AppError('EXERCISE_NAME_TAKEN', 'Упражнение с таким названием у вас уже есть.')
  if (e?.code === '23503') return new AppError('EXERCISE_IN_USE', 'Упражнение уже есть в тренировках, шаблонах или целях — его можно только отправить в архив.')
  return toAppError(err)
}

/** Все доступные упражнения (включая архивные свои), по алфавиту. */
export async function listExercises(): Promise<Exercise[]> {
  const { data, error } = await supabase.from('exercises').select(EXERCISE_COLUMNS).order('name').limit(2000)
  if (error) throw toAppError(error)
  return (data ?? []) as Exercise[]
}

function clean(input: ExerciseInput): ExerciseInput {
  return {
    name: input.name.trim(),
    kind: input.kind,
    tracking: input.tracking,
    muscle_group: input.kind === 'cardio' ? null : input.muscle_group,
    supports_incline: input.kind === 'cardio' && input.supports_incline,
    load_per_hand: input.tracking === 'weight_reps' && input.load_per_hand,
    reps_per_side: (input.tracking === 'weight_reps' || input.tracking === 'reps') && input.reps_per_side,
  }
}

export async function createExercise(input: ExerciseInput): Promise<Exercise> {
  const { data, error } = await supabase.from('exercises').insert(clean(input)).select(EXERCISE_COLUMNS).single()
  if (error) throw ownError(error)
  emitDataChange('exercises')
  return data as Exercise
}

export async function updateExercise(id: string, input: ExerciseInput): Promise<Exercise> {
  const { data, error } = await supabase.from('exercises').update(clean(input)).eq('id', id).select(EXERCISE_COLUMNS).maybeSingle()
  if (error) throw ownError(error)
  if (!data) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('exercises')
  return data as Exercise
}

export async function setExerciseArchived(id: string, archived: boolean): Promise<void> {
  const { data, error } = await supabase.from('exercises').update({ is_archived: archived }).eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('exercises')
}

/** Удалить своё упражнение. Если оно уже использовалось — ошибка EXERCISE_IN_USE (можно только в архив). */
export async function deleteExercise(id: string): Promise<void> {
  const { data, error } = await supabase.from('exercises').delete().eq('id', id).select('id')
  if (error) throw ownError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Запись не найдена. Возможно, она уже удалена.')
  emitDataChange('exercises')
}

interface HistoryRow {
  exercise_id: string
  workout_id: string
  started_at: string
  title: string | null
  sets: SetValues[]
}

function num(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v)
}

/** Последние выполнения упражнений из завершённых тренировок (до limit на каждое), новые сверху. */
export async function getExerciseHistory(exerciseIds: string[], limit = 1): Promise<ExercisePerformance[]> {
  if (!exerciseIds.length) return []
  const { data, error } = await supabase.rpc('exercise_history', { p_exercise_ids: exerciseIds, p_limit: limit })
  if (error) throw toAppError(error)
  return ((data ?? []) as HistoryRow[]).map((r) => ({
    ...r,
    sets: (r.sets ?? []).map((s) => ({ reps: num(s.reps), weight_kg: num(s.weight_kg), duration_sec: num(s.duration_sec), distance_m: num(s.distance_m), incline_pct: num(s.incline_pct) })),
  }))
}

/** Упражнения, которые пользователь делал недавно (для «недавних» в выборе), без повторов. */
export async function getRecentExerciseIds(): Promise<string[]> {
  const { data, error } = await supabase.from('workout_exercises').select('exercise_id, created_at').order('created_at', { ascending: false }).limit(300)
  if (error) throw toAppError(error)
  const seen = new Set<string>()
  for (const row of (data ?? []) as { exercise_id: string }[]) seen.add(row.exercise_id)
  return [...seen]
}
