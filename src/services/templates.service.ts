import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import { EXERCISE_COLUMNS } from './exercises.service'
import type { Exercise, TemplateContentItem, WorkoutDetail, WorkoutTemplate } from '@/types/models'

// Шаблоны тренировок. Целевые значения хранятся в кг, метрах и секундах.

const COLUMNS = `id, name, note, template_exercises(position, exercise_id, target_sets, target_reps, target_weight_kg, target_duration_sec, target_distance_m, exercise:exercises(${EXERCISE_COLUMNS}))`

interface RawTemplateExercise {
  position: number
  exercise_id: string
  target_sets: number
  target_reps: number | null
  target_weight_kg: number | string | null
  target_duration_sec: number | null
  target_distance_m: number | string | null
  exercise: Exercise
}

interface RawTemplate {
  id: string
  name: string
  note: string | null
  template_exercises: RawTemplateExercise[]
}

const n = (v: number | string | null) => (v === null ? null : Number(v))

function normalize(row: RawTemplate): WorkoutTemplate {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    exercises: [...(row.template_exercises ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((te) => ({
        exercise_id: te.exercise_id,
        exercise: te.exercise,
        target_sets: te.target_sets,
        target_reps: te.target_reps,
        target_weight_kg: n(te.target_weight_kg),
        target_duration_sec: te.target_duration_sec,
        target_distance_m: n(te.target_distance_m),
      })),
  }
}

export async function listTemplates(): Promise<WorkoutTemplate[]> {
  const { data, error } = await supabase.from('workout_templates').select(COLUMNS).order('name').limit(500)
  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as RawTemplate[]).map(normalize)
}

export async function getTemplate(id: string): Promise<WorkoutTemplate> {
  const { data, error } = await supabase.from('workout_templates').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw toAppError(error)
  if (!data) throw new AppError('NOT_FOUND', 'Шаблон не найден. Возможно, он уже удалён.')
  return normalize(data as unknown as RawTemplate)
}

async function saveContent(templateId: string, items: TemplateContentItem[]) {
  const { error } = await supabase.rpc('save_template_content', { p_template_id: templateId, p_exercises: items })
  if (error) throw toAppError(error)
}

export interface TemplateInput {
  name: string
  note: string | null
  exercises: TemplateContentItem[]
}

export async function createTemplate(input: TemplateInput): Promise<string> {
  const { data, error } = await supabase.from('workout_templates').insert({ name: input.name.trim(), note: input.note }).select('id').single()
  if (error) throw toAppError(error)
  const id = (data as { id: string }).id
  try {
    await saveContent(id, input.exercises)
  } catch (err) {
    // Не оставляем пустой шаблон, если упражнения не сохранились
    await supabase.from('workout_templates').delete().eq('id', id)
    throw err
  }
  emitDataChange('templates')
  return id
}

export async function updateTemplate(id: string, input: TemplateInput): Promise<void> {
  const { data, error } = await supabase.from('workout_templates').update({ name: input.name.trim(), note: input.note }).eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Шаблон не найден. Возможно, он уже удалён.')
  await saveContent(id, input.exercises)
  emitDataChange('templates')
}

export async function deleteTemplate(id: string): Promise<void> {
  const { data, error } = await supabase.from('workout_templates').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Шаблон не найден. Возможно, он уже удалён.')
  emitDataChange('templates')
}

/** Цели шаблона по выполненной тренировке: число подходов и значения последнего подхода. */
export function templateItemsFromWorkout(workout: WorkoutDetail): TemplateContentItem[] {
  return workout.exercises
    .filter((we) => we.sets.length > 0)
    .map((we) => {
      const last = we.sets[we.sets.length - 1]
      return {
        exercise_id: we.exercise_id,
        target_sets: Math.min(20, Math.max(1, we.sets.length)),
        target_reps: last.reps,
        target_weight_kg: last.weight_kg,
        target_duration_sec: last.duration_sec,
        target_distance_m: last.distance_m,
      }
    })
}
