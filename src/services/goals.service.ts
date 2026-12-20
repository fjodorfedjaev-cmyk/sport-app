import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import type { Goal, GoalInput, GoalType, GoalUpdate, GoalValue, MeasurementField } from '@/types/models'

// Цели. В базе всё метрическое (кг, метры, секунды, см, %), пересчёт — в интерфейсе.
// RLS отдаёт только цели текущего пользователя; вид, упражнение и замер после создания не меняются.
// Текущие значения считает функция goal_values (security invoker — только свои записи).

const COLUMNS =
  'id, type, title, exercise_id, measurement_field, target_value, target_reps, target_duration_sec, target_weeks, start_value, deadline, status, reached_at, reach_prompt_answered, completed_at, final_value, created_at, exercise:exercises(id, name, kind, tracking, is_archived, load_per_hand, reps_per_side)'

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

function normalize(row: Goal): Goal {
  return {
    ...row,
    target_value: Number(row.target_value),
    start_value: num(row.start_value),
    final_value: num(row.final_value),
    exercise: Array.isArray(row.exercise) ? (row.exercise[0] ?? null) : (row.exercise ?? null),
  }
}

function goalError(err: unknown): AppError {
  return toAppError(err)
}

/** Все цели: сначала активные, затем завершённые (новые сверху). */
export async function listGoals(): Promise<Goal[]> {
  const { data, error } = await supabase.from('goals').select(COLUMNS).order('created_at', { ascending: false }).limit(500)
  if (error) throw goalError(error)
  return ((data ?? []) as unknown as Goal[]).map(normalize)
}

export async function getGoal(id: string): Promise<Goal> {
  const { data, error } = await supabase.from('goals').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw goalError(error)
  if (!data) throw new AppError('NOT_FOUND', 'Цель не найдена. Возможно, она уже удалена.')
  return normalize(data as unknown as Goal)
}

export async function createGoal(input: GoalInput): Promise<Goal> {
  const { data, error } = await supabase.from('goals').insert({ ...input, title: input.title?.trim() || null }).select(COLUMNS).single()
  if (error) throw goalError(error)
  emitDataChange('goals')
  return normalize(data as unknown as Goal)
}

async function patch(id: string, values: Record<string, unknown>, notify = true): Promise<void> {
  const { data, error } = await supabase.from('goals').update(values).eq('id', id).select('id')
  if (error) throw goalError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Цель не найдена. Возможно, она уже удалена.')
  if (notify) emitDataChange('goals')
}

/**
 * Изменить цель. Если поменялось само условие (значение, повторы, время, недели),
 * отметка «достигнута» сбрасывается — приложение проверит заново и при необходимости спросит снова.
 */
export async function updateGoal(id: string, update: GoalUpdate, targetChanged: boolean): Promise<void> {
  const values: Record<string, unknown> = { ...update }
  if ('title' in update) values.title = update.title?.trim() || null
  if (targetChanged) {
    values.reached_at = null
    values.reach_prompt_answered = false
  }
  await patch(id, values)
}

/** Завершить цель с итоговым значением. */
export async function completeGoal(id: string, finalValue: number | null): Promise<void> {
  await patch(id, { status: 'completed', completed_at: new Date().toISOString(), final_value: finalValue, reach_prompt_answered: true })
}

/** «Пока нет»: цель остаётся активной с меткой «Достигнута», больше не спрашиваем. */
export async function answerReachLater(id: string): Promise<void> {
  await patch(id, { reach_prompt_answered: true })
}

/** Вернуть завершённую цель в активные. */
export async function reopenGoal(id: string): Promise<void> {
  await patch(id, { status: 'active', completed_at: null, final_value: null, reach_prompt_answered: true })
}

export async function deleteGoal(id: string): Promise<void> {
  const { data, error } = await supabase.from('goals').delete().eq('id', id).select('id')
  if (error) throw goalError(error)
  if (!data?.length) throw new AppError('NOT_FOUND', 'Цель не найдена. Возможно, она уже удалена.')
  emitDataChange('goals')
}

/**
 * Служебные отметки после расчёта прогресса: стартовое значение (если его ещё не было)
 * и момент первого достижения. Обновляем только пустые поля — повторный вызов ничего не портит.
 * Возвращает true, если что-то записано.
 */
export async function syncGoalMarks(marks: { id: string; start_value?: number; reached: boolean }[]): Promise<boolean> {
  let changed = false
  for (const m of marks) {
    if (m.start_value !== undefined) {
      const { data, error } = await supabase.from('goals').update({ start_value: m.start_value }).eq('id', m.id).is('start_value', null).select('id')
      if (error) throw goalError(error)
      if (data?.length) changed = true
    }
    if (m.reached) {
      const { data, error } = await supabase
        .from('goals')
        .update({ reached_at: new Date().toISOString() })
        .eq('id', m.id)
        .eq('status', 'active')
        .is('reached_at', null)
        .select('id')
      if (error) throw goalError(error)
      if (data?.length) changed = true
    }
  }
  if (changed) emitDataChange('goals')
  return changed
}

/* ---------- Текущие значения ---------- */

export interface GoalValueSpec {
  key: string
  type: Exclude<GoalType, 'frequency'>
  exercise_id?: string | null
  measurement_field?: MeasurementField | null
  target_reps?: number | null
  target_value?: number | null
  timed?: boolean
}

/** Текущие значения по записям пользователя (кроме регулярности). */
export async function getGoalValues(specs: GoalValueSpec[]): Promise<Map<string, GoalValue>> {
  const out = new Map<string, GoalValue>()
  if (!specs.length) return out
  const { data, error } = await supabase.rpc('goal_values', { p_specs: specs })
  if (error) throw toAppError(error)
  for (const row of (data ?? []) as { key: string; value: number | string | null; value_at: string | null; last_at: string | null }[]) {
    out.set(row.key, { value: num(row.value), value_at: row.value_at, last_at: row.last_at })
  }
  return out
}

/** Моменты начала завершённых тренировок начиная с sinceIso — для целей на регулярность. */
export async function listCompletedWorkoutStarts(sinceIso: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('workouts')
    .select('started_at')
    .eq('status', 'completed')
    .gte('started_at', sinceIso)
    .order('started_at', { ascending: false })
    .limit(2000)
  if (error) throw toAppError(error)
  return ((data ?? []) as { started_at: string }[]).map((r) => r.started_at)
}
