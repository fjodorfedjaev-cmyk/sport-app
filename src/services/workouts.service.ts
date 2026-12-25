import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import { EXERCISE_COLUMNS } from './exercises.service'
import type { Exercise, Workout, WorkoutContentItem, WorkoutDetail, WorkoutSummary } from '@/types/models'

// Тренировки: запланированные, идущая (одна на пользователя) и завершённые.
// В базе всегда кг, метры и секунды. Содержимое (упражнения и подходы) сохраняется
// одной функцией save_workout_content: она заменяет всё целиком и пропускает пустые подходы.

const BASE = 'id, status, title, template_id, planned_date, started_at, finished_at, duration_min, note, updated_at'
const CONTENT = `workout_exercises(position, exercise_id, note, exercise:exercises(${EXERCISE_COLUMNS}), workout_sets(position, reps, weight_kg, duration_sec, distance_m, incline_pct, is_done))`
const FULL = `${BASE}, ${CONTENT}`
const PAGE = 200

const notFound = () => new AppError('NOT_FOUND', 'Тренировка не найдена. Возможно, она уже удалена.')
const alreadyActive = () => new AppError('WORKOUT_ALREADY_ACTIVE', 'Уже идёт другая тренировка. Продолжите или завершите её.')

interface RawSet {
  position: number
  reps: number | null
  weight_kg: number | string | null
  duration_sec: number | null
  distance_m: number | string | null
  incline_pct: number | string | null
  is_done: boolean
}
interface RawExercise {
  position: number
  exercise_id: string
  note: string | null
  exercise: Exercise
  workout_sets: RawSet[]
}
interface RawWorkout extends Workout {
  workout_exercises?: RawExercise[]
}

const n = (v: number | string | null) => (v === null ? null : Number(v))

/**
 * В завершённой тренировке учитываются только отмеченные подходы: неотмеченные (старые данные)
 * не показываются, упражнение без отмеченных подходов скрывается. У идущей — все подходы.
 */
function toDetail(row: RawWorkout): WorkoutDetail {
  const { workout_exercises, ...base } = row
  const onlyDone = base.status === 'completed'
  const exercises = [...(workout_exercises ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((we) => ({
      exercise_id: we.exercise_id,
      exercise: we.exercise,
      note: we.note,
      sets: [...(we.workout_sets ?? [])]
        .filter((s) => !onlyDone || s.is_done)
        .sort((a, b) => a.position - b.position)
        .map((s) => ({ reps: s.reps, weight_kg: n(s.weight_kg), duration_sec: s.duration_sec, distance_m: n(s.distance_m), incline_pct: n(s.incline_pct), is_done: s.is_done })),
      hadSets: (we.workout_sets ?? []).length > 0,
    }))
    // Упражнение, у которого были только неотмеченные подходы, в записи не показываем
    .filter((we) => !onlyDone || we.sets.length > 0 || !we.hadSets)
    .map(({ hadSets: _hadSets, ...we }) => we)
  return { ...base, exercises }
}

export function summarize(w: WorkoutDetail): WorkoutSummary {
  const { exercises, ...base } = w
  let sets = 0
  let distance = 0
  for (const we of exercises) {
    sets += we.sets.length
    for (const s of we.sets) distance += s.distance_m ?? 0
  }
  return { ...base, exercise_count: exercises.length, set_count: sets, distance_m: distance }
}

/* ---------- Чтение ---------- */

export async function getWorkout(id: string): Promise<WorkoutDetail> {
  const { data, error } = await supabase.from('workouts').select(FULL).eq('id', id).maybeSingle()
  if (error) throw toAppError(error)
  if (!data) throw notFound()
  return toDetail(data as unknown as RawWorkout)
}

/** Идущая тренировка (или null). */
export async function getActiveWorkout(): Promise<WorkoutDetail | null> {
  const { data, error } = await supabase.from('workouts').select(FULL).eq('status', 'in_progress').maybeSingle()
  if (error) throw toAppError(error)
  return data ? toDetail(data as unknown as RawWorkout) : null
}

/** Только факт и время начала идущей тренировки — для плашки «Тренировка идёт». */
export async function getActiveWorkoutBrief(): Promise<Pick<Workout, 'id' | 'started_at' | 'title'> | null> {
  const { data, error } = await supabase.from('workouts').select('id, started_at, title').eq('status', 'in_progress').maybeSingle()
  if (error) throw toAppError(error)
  return (data as Pick<Workout, 'id' | 'started_at' | 'title'> | null) ?? null
}

/** Все завершённые тренировки (с содержимым), новые сверху. */
export async function listCompletedWorkouts(): Promise<WorkoutDetail[]> {
  const all: WorkoutDetail[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('workouts')
      .select(FULL)
      .eq('status', 'completed')
      .order('started_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw toAppError(error)
    const rows = (data ?? []) as unknown as RawWorkout[]
    all.push(...rows.map(toDetail))
    if (rows.length < PAGE) return all
  }
}

export async function listRecentWorkouts(limit = 3): Promise<WorkoutSummary[]> {
  const { data, error } = await supabase.from('workouts').select(FULL).eq('status', 'completed').order('started_at', { ascending: false }).limit(limit)
  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as RawWorkout[]).map((r) => summarize(toDetail(r)))
}

/** Сколько тренировок завершено с указанного момента. */
export async function countCompletedSince(iso: string): Promise<number> {
  const { count, error } = await supabase.from('workouts').select('id', { count: 'exact', head: true }).eq('status', 'completed').gte('started_at', iso)
  if (error) throw toAppError(error)
  return count ?? 0
}

/** Ближайшая запланированная тренировка начиная с дня todayKey. */
export async function getNextPlanned(todayKey: string): Promise<Workout | null> {
  const { data, error } = await supabase
    .from('workouts')
    .select(BASE)
    .eq('status', 'planned')
    .gte('planned_date', todayKey)
    .order('planned_date')
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error) throw toAppError(error)
  return (data as Workout | null) ?? null
}

/**
 * Тренировки для плана: запланированные на дни [fromKey; toKey]
 * и начатые/завершённые в интервале [fromIso; toIso).
 */
export async function listWorkoutsForPlan(fromKey: string, toKey: string, fromIso: string, toIso: string): Promise<WorkoutSummary[]> {
  const { data, error } = await supabase
    .from('workouts')
    .select(FULL)
    .or(`and(status.eq.planned,planned_date.gte.${fromKey},planned_date.lte.${toKey}),and(status.neq.planned,started_at.gte.${fromIso},started_at.lt.${toIso})`)
    .order('started_at', { ascending: true, nullsFirst: false })
    .order('created_at')
    .limit(500)
  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as RawWorkout[]).map((r) => summarize(toDetail(r)))
}


/** Все запланированные тренировки (для выгрузки). */
export async function listPlannedWorkouts(): Promise<Workout[]> {
  const { data, error } = await supabase.from('workouts').select(BASE).eq('status', 'planned').order('planned_date').limit(5000)
  if (error) throw toAppError(error)
  return (data ?? []) as Workout[]
}

/* ---------- Запись ---------- */

async function saveContent(id: string, items: WorkoutContentItem[]) {
  const { error } = await supabase.rpc('save_workout_content', { p_workout_id: id, p_exercises: items })
  if (error) throw toAppError(error)
}

/** Автосохранение содержимого идущей тренировки (без оповещения экранов). */
export async function saveWorkoutContent(id: string, items: WorkoutContentItem[]): Promise<void> {
  await saveContent(id, items)
}

export async function updateWorkoutTitle(id: string, title: string | null): Promise<void> {
  const { data, error } = await supabase.from('workouts').update({ title }).eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw notFound()
}

function isUniqueViolation(err: unknown) {
  return (err as { code?: string })?.code === '23505'
}

export interface StartOptions {
  title: string | null
  template_id: string | null
  /** Начать запланированную тренировку (её строка становится «идёт») */
  planned_id?: string | null
  content: WorkoutContentItem[]
}

/** Начать тренировку сейчас. Если уже идёт другая — ошибка WORKOUT_ALREADY_ACTIVE. */
export async function startWorkout(opts: StartOptions): Promise<string> {
  const startedAt = new Date().toISOString()
  let id: string
  if (opts.planned_id) {
    const { data, error } = await supabase
      .from('workouts')
      .update({ status: 'in_progress', started_at: startedAt, title: opts.title, template_id: opts.template_id })
      .eq('id', opts.planned_id)
      .eq('status', 'planned')
      .select('id')
      .maybeSingle()
    if (error) throw isUniqueViolation(error) ? alreadyActive() : toAppError(error)
    if (!data) throw notFound()
    id = (data as { id: string }).id
  } else {
    const { data, error } = await supabase
      .from('workouts')
      .insert({ status: 'in_progress', started_at: startedAt, title: opts.title, template_id: opts.template_id })
      .select('id')
      .single()
    if (error) throw isUniqueViolation(error) ? alreadyActive() : toAppError(error)
    id = (data as { id: string }).id
  }
  emitDataChange('workouts')
  if (opts.content.length) {
    // Если сеть подвела, экран тренировки сохранит содержимое сам при следующей попытке
    await saveContent(id, opts.content).catch(() => undefined)
  }
  return id
}

export interface FinishInput {
  title: string | null
  duration_min: number
  note: string | null
}

/** Завершить идущую тренировку: сохранить содержимое и перевести в «завершена». */
export async function finishWorkout(id: string, input: FinishInput, items: WorkoutContentItem[]): Promise<void> {
  await saveContent(id, items)
  const { data, error } = await supabase
    .from('workouts')
    .update({ status: 'completed', title: input.title, duration_min: input.duration_min, note: input.note, finished_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw notFound()
  emitDataChange('workouts')
}

export interface PastWorkoutInput {
  title: string | null
  started_at: string
  duration_min: number
  note: string | null
  template_id?: string | null
}

function finishedAt(startedAt: string, durationMin: number) {
  return new Date(new Date(startedAt).getTime() + durationMin * 60_000).toISOString()
}

/** Записать прошедшую тренировку целиком. */
export async function logPastWorkout(input: PastWorkoutInput, items: WorkoutContentItem[]): Promise<string> {
  const { data, error } = await supabase
    .from('workouts')
    .insert({
      status: 'completed',
      title: input.title,
      started_at: input.started_at,
      duration_min: input.duration_min,
      finished_at: finishedAt(input.started_at, input.duration_min),
      note: input.note,
      template_id: input.template_id ?? null,
    })
    .select('id')
    .single()
  if (error) throw toAppError(error)
  const id = (data as { id: string }).id
  try {
    await saveContent(id, items)
  } catch (err) {
    // Не оставляем тренировку без упражнений, если содержимое не сохранилось
    await supabase.from('workouts').delete().eq('id', id)
    throw err
  }
  emitDataChange('workouts')
  return id
}

/** Изменить завершённую тренировку. */
export async function updateCompletedWorkout(id: string, input: PastWorkoutInput, items: WorkoutContentItem[]): Promise<void> {
  const { data, error } = await supabase
    .from('workouts')
    .update({
      title: input.title,
      started_at: input.started_at,
      duration_min: input.duration_min,
      finished_at: finishedAt(input.started_at, input.duration_min),
      note: input.note,
    })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw notFound()
  await saveContent(id, items)
  emitDataChange('workouts')
}

export interface PlanInput {
  planned_date: string
  title: string | null
  template_id: string | null
}

export async function planWorkout(input: PlanInput): Promise<void> {
  const { error } = await supabase.from('workouts').insert({ status: 'planned', ...input })
  if (error) throw toAppError(error)
  emitDataChange('workouts')
}

export async function updatePlannedWorkout(id: string, input: PlanInput): Promise<void> {
  const { data, error } = await supabase.from('workouts').update(input).eq('id', id).eq('status', 'planned').select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw notFound()
  emitDataChange('workouts')
}

export async function deleteWorkout(id: string): Promise<void> {
  const { data, error } = await supabase.from('workouts').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  if (!data?.length) throw notFound()
  emitDataChange('workouts')
}

/**
 * Отменить идущую тренировку. Если она была начата из плана — возвращается
 * в план (упражнения удаляются), иначе удаляется целиком.
 */
export async function cancelActiveWorkout(workout: Pick<Workout, 'id' | 'planned_date'>): Promise<void> {
  if (workout.planned_date) {
    await saveContent(workout.id, [])
    const { data, error } = await supabase
      .from('workouts')
      .update({ status: 'planned', started_at: null, finished_at: null, duration_min: null })
      .eq('id', workout.id)
      .select('id')
    if (error) throw toAppError(error)
    if (!data?.length) throw notFound()
    emitDataChange('workouts')
    return
  }
  await deleteWorkout(workout.id)
}
