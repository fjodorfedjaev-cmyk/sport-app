import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import type { AnalyticsExercise, AnalyticsSummary, ExerciseSession, PersonalRecord, SetValues } from '@/types/models'

// Аналитика и рекорды. Все функции в базе — security invoker: только свои данные,
// только завершённые тренировки. Единицы как в базе: кг, метры, секунды.

function num(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v)
}

/** Сводка за период [fromIso, toIso). */
export async function getSummary(fromIso: string, toIso: string): Promise<AnalyticsSummary> {
  const { data, error } = await supabase.rpc('analytics_summary', { p_from: fromIso, p_to: toIso })
  if (error) throw toAppError(error)
  const r = ((data ?? []) as Record<string, unknown>[])[0] ?? {}
  return {
    workouts: num(r.workouts) ?? 0,
    duration_min: num(r.duration_min) ?? 0,
    tonnage_kg: num(r.tonnage_kg) ?? 0,
    distance_m: num(r.distance_m) ?? 0,
    weight_last: num(r.weight_last),
    weight_before: num(r.weight_before),
  }
}

/** Упражнения, по которым есть данные в завершённых тренировках; недавние сверху. */
export async function listAnalyticsExercises(): Promise<AnalyticsExercise[]> {
  const { data, error } = await supabase.rpc('analytics_exercises')
  if (error) throw toAppError(error)
  return ((data ?? []) as AnalyticsExercise[])
    .map((e) => ({ ...e, sessions: Number(e.sessions), load_per_hand: !!e.load_per_hand, reps_per_side: !!e.reps_per_side }))
    .sort((a, b) => b.last_at.localeCompare(a.last_at))
}

/** Выполнения упражнения — строка на тренировку, по возрастанию даты. sinceIso = null — за всё время. */
export async function listExerciseSessions(exerciseId: string, sinceIso: string | null): Promise<ExerciseSession[]> {
  const { data, error } = await supabase.rpc('exercise_sessions', { p_exercise_id: exerciseId, p_since: sinceIso })
  if (error) throw toAppError(error)
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    workout_id: r.workout_id as string,
    started_at: r.started_at as string,
    title: (r.title as string | null) ?? null,
    best_weight: num(r.best_weight),
    best_e1rm: num(r.best_e1rm),
    tonnage: num(r.tonnage) ?? 0,
    max_reps: num(r.max_reps),
    best_duration: num(r.best_duration),
    total_distance: num(r.total_distance) ?? 0,
    paired_duration: num(r.paired_duration),
    paired_distance: num(r.paired_distance),
    sets: ((r.sets as Record<string, unknown>[] | null) ?? []).map(
      (s): SetValues => ({ reps: num(s.reps), weight_kg: num(s.weight_kg), duration_sec: num(s.duration_sec), distance_m: num(s.distance_m), incline_pct: num(s.incline_pct) }),
    ),
  }))
}

/** Личные рекорды по всем упражнениям. */
export async function listPersonalRecords(): Promise<PersonalRecord[]> {
  const { data, error } = await supabase.rpc('personal_records')
  if (error) throw toAppError(error)
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    ...(r as unknown as PersonalRecord),
    value: Number(r.value),
    reps: num(r.reps),
    weight_kg: num(r.weight_kg),
    duration_sec: num(r.duration_sec),
    distance_m: num(r.distance_m),
    load_per_hand: !!r.load_per_hand,
    reps_per_side: !!r.reps_per_side,
    group_key: typeof r.group_key === 'string' ? r.group_key : String(r.exercise_id),
    group_name: typeof r.group_name === 'string' ? r.group_name : String(r.exercise_name),
  }))
}
