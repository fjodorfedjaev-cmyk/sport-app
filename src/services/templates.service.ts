import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import { EXERCISE_COLUMNS } from './exercises.service'
import type { Exercise, SetValues, TemplateContentItem, WorkoutDetail, WorkoutTemplate } from '@/types/models'

// Шаблоны тренировок. Подходы хранятся по отдельности (template_sets) в кг, метрах и секундах.

const COLUMNS = `id, name, note, template_exercises(position, exercise_id, exercise:exercises(${EXERCISE_COLUMNS}), template_sets(position, reps, weight_kg, duration_sec, distance_m, incline_pct))`

type Num = number | string | null

interface RawTemplateSet {
  position: number
  reps: number | null
  weight_kg: Num
  duration_sec: number | null
  distance_m: Num
  incline_pct: Num
}

interface RawTemplateExercise {
  position: number
  exercise_id: string
  exercise: Exercise
  template_sets: RawTemplateSet[] | null
}

interface RawTemplate {
  id: string
  name: string
  note: string | null
  template_exercises: RawTemplateExercise[]
}

const n = (v: Num) => (v === null ? null : Number(v))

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
        sets: [...(te.template_sets ?? [])]
          .sort((a, b) => a.position - b.position)
          .map((s): SetValues => ({ reps: s.reps, weight_kg: n(s.weight_kg), duration_sec: s.duration_sec, distance_m: n(s.distance_m), incline_pct: n(s.incline_pct) })),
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

/**
 * Шаблоны запоминают завершённую тренировку (одна функция в базе — всё или ничего):
 * во всех шаблонах подходы упражнений, отмеченных в этой тренировке, заменяются этими подходами,
 * если тренировка — самая свежая по упражнению. addNew — добавить в конец шаблона, по которому
 * начата тренировка, упражнения, которых в нём не было. Возвращает названия изменённых шаблонов.
 */
export async function updateTemplatesFromWorkout(workoutId: string, addNew: boolean): Promise<string[]> {
  const { data, error } = await supabase.rpc('update_templates_from_workout', { p_workout_id: workoutId, p_add_new: addNew })
  if (error) throw toAppError(error)
  const names = Array.isArray(data) ? (data as unknown[]).filter((x): x is string => typeof x === 'string') : []
  if (names.length) emitDataChange('templates')
  return names
}

/** Шаблон из выполненной тренировки: те же упражнения и подходы. */
export function templateItemsFromWorkout(workout: WorkoutDetail): TemplateContentItem[] {
  return workout.exercises
    .filter((we) => we.sets.length > 0)
    .map((we) => ({
      exercise_id: we.exercise_id,
      sets: we.sets.map(({ reps, weight_kg, duration_sec, distance_m, incline_pct }) => ({ reps, weight_kg, duration_sec, distance_m, incline_pct })),
    }))
}
