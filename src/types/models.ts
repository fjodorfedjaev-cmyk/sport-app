// Модели приложения. Имена полей совпадают с колонками в базе.

export type AppRole = 'admin' | 'user'
export type Sex = 'male' | 'female' | 'other'
export type WeightUnit = 'kg' | 'lb'
export type LengthUnit = 'cm' | 'in'
export type DistanceUnit = 'km' | 'mi'
export type TimeFormat = '24h' | '12h'

export interface AccountAccess {
  role: AppRole
  is_blocked: boolean
}

export interface Profile {
  id: string
  display_name: string
  avatar_path: string | null
  birth_date: string | null
  height_cm: number | null
  sex: Sex | null
  timezone: string
  created_at: string
}

export type ProfileUpdate = Partial<Pick<Profile, 'display_name' | 'avatar_path' | 'birth_date' | 'height_cm' | 'sex' | 'timezone'>>

export interface DashboardCardPref {
  id: string
  visible: boolean
}

export interface UserSettings {
  user_id: string
  weight_unit: WeightUnit
  length_unit: LengthUnit
  distance_unit: DistanceUnit
  time_format: TimeFormat
  week_starts_on: 0 | 1
  dashboard_cards: DashboardCardPref[]
  /** Какие замеры показывать в форме добавления */
  measurement_fields: MeasurementField[]
  /** Отдых между подходами, секунды; null — пользователь ещё не выбрал */
  rest_seconds: number | null
  rest_auto_start: boolean
  rest_vibrate: boolean
  /** Не гасить экран во время тренировки */
  keep_awake: boolean
  /** Еженедельный ИИ-разбор (данные уходят в Anthropic) */
  ai_review_enabled: boolean
}

export type SettingsUpdate = Partial<Omit<UserSettings, 'user_id'>>

/* ---------- Вес и замеры тела (в базе всегда кг и см) ---------- */

export interface WeightEntry {
  id: string
  measured_at: string
  weight_kg: number
  note: string | null
}

export interface WeightInput {
  measured_at: string
  weight_kg: number
  note: string | null
}

/** Ключи замеров совпадают с колонками таблицы body_measurements. */
export type MeasurementField =
  | 'chest_cm'
  | 'waist_cm'
  | 'hips_cm'
  | 'shoulders_cm'
  | 'neck_cm'
  | 'biceps_cm'
  | 'forearm_cm'
  | 'thigh_cm'
  | 'calf_cm'
  | 'body_fat_pct'

export type MeasurementValues = Record<MeasurementField, number | null>

export interface BodyMeasurement extends MeasurementValues {
  id: string
  measured_at: string
  note: string | null
}

export interface MeasurementInput extends MeasurementValues {
  measured_at: string
  note: string | null
}

export type InvitationStatus = 'active' | 'used' | 'expired' | 'revoked'

export interface InvitationRow {
  id: string
  email: string | null
  note: string | null
  status: InvitationStatus
  created_at: string
  expires_at: string
  used_at: string | null
  used_by_name: string | null
}

export interface CreatedInvitation {
  id: string
  token: string
  expires_at: string
}

export type InvitationCheck =
  | { status: 'valid'; email: string | null; expires_at: string }
  | { status: 'invalid' | 'used' | 'expired' | 'revoked' }

export interface AdminUserRow {
  user_id: string
  email: string
  display_name: string | null
  role: AppRole
  is_blocked: boolean
  created_at: string
  last_sign_in_at: string | null
}

/* ---------- Тренировки (в базе всегда кг, метры и секунды) ---------- */

export type ExerciseKind = 'strength' | 'cardio'
/** weight_reps — вес × повторы, reps — только повторы, duration — время, cardio — время и дистанция */
export type ExerciseTracking = 'weight_reps' | 'reps' | 'duration' | 'cardio'
export type MuscleGroup = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core' | 'full_body'

export interface Exercise {
  id: string
  /** null — системное упражнение */
  user_id: string | null
  name: string
  kind: ExerciseKind
  tracking: ExerciseTracking
  muscle_group: MuscleGroup | null
  is_archived: boolean
  /** Показывать «Наклон, %» у подходов (только кардио) */
  supports_incline: boolean
  /** Вес — одна гантель («кг/рука»); тоннаж ×2 */
  load_per_hand: boolean
  /** Повторы — на каждую сторону по очереди */
  reps_per_side: boolean
}

export interface ExerciseInput {
  name: string
  kind: ExerciseKind
  tracking: ExerciseTracking
  muscle_group: MuscleGroup | null
  supports_incline: boolean
  load_per_hand: boolean
  reps_per_side: boolean
}

export interface SetValues {
  reps: number | null
  weight_kg: number | null
  duration_sec: number | null
  distance_m: number | null
  /** Наклон, % (только кардио) */
  incline_pct: number | null
}

export interface WorkoutSet extends SetValues {
  is_done: boolean
}

export interface WorkoutExercise {
  exercise_id: string
  exercise: Exercise
  note: string | null
  sets: WorkoutSet[]
}

export type WorkoutStatus = 'planned' | 'in_progress' | 'completed'

export interface Workout {
  id: string
  status: WorkoutStatus
  title: string | null
  template_id: string | null
  planned_date: string | null
  started_at: string | null
  finished_at: string | null
  duration_min: number | null
  note: string | null
  updated_at: string
}

export interface WorkoutDetail extends Workout {
  exercises: WorkoutExercise[]
}

export interface WorkoutSummary extends Workout {
  exercise_count: number
  set_count: number
  /** Суммарная дистанция кардио, метры */
  distance_m: number
}

/** Содержимое тренировки для сохранения: упражнения по порядку. */
export interface WorkoutContentItem {
  exercise_id: string
  note: string | null
  sets: WorkoutSet[]
}

/** Упражнение шаблона: подходы по отдельности (кг, метры, секунды, наклон в %). */
export interface TemplateExercise {
  exercise_id: string
  exercise: Exercise
  sets: SetValues[]
}

export interface WorkoutTemplate {
  id: string
  name: string
  note: string | null
  exercises: TemplateExercise[]
}

export interface TemplateContentItem {
  exercise_id: string
  sets: SetValues[]
}

/** Одно выполнение упражнения в завершённой тренировке. */
export interface ExercisePerformance {
  exercise_id: string
  workout_id: string
  started_at: string
  title: string | null
  sets: SetValues[]
}

/* ---------- Цели ---------- */

export type GoalType = 'body_weight' | 'exercise_weight' | 'exercise_reps' | 'cardio' | 'frequency' | 'measurement'
export type GoalStatus = 'active' | 'completed'

/**
 * Цель. Значения в метрических единицах вида:
 * кг (body_weight, exercise_weight), повторы, метры (cardio; при target_duration_sec
 * start/final — секунды), тренировок в неделю (frequency; start/final — недель подряд), см или %.
 */
export interface Goal {
  id: string
  type: GoalType
  /** null — название собирается автоматически в текущих единицах (goalTitle). */
  title: string | null
  exercise_id: string | null
  measurement_field: MeasurementField | null
  target_value: number
  target_reps: number | null
  target_duration_sec: number | null
  target_weeks: number | null
  start_value: number | null
  deadline: string | null
  status: GoalStatus
  reached_at: string | null
  reach_prompt_answered: boolean
  completed_at: string | null
  final_value: number | null
  created_at: string
  exercise: Pick<Exercise, 'id' | 'name' | 'kind' | 'tracking' | 'is_archived' | 'load_per_hand' | 'reps_per_side'> | null
}

export interface GoalInput {
  type: GoalType
  title: string | null
  exercise_id: string | null
  measurement_field: MeasurementField | null
  target_value: number
  target_reps: number | null
  target_duration_sec: number | null
  target_weeks: number | null
  start_value: number | null
  deadline: string | null
}

/** Что можно менять у существующей цели (не вид, не упражнение и не замер). */
export type GoalUpdate = Partial<Pick<GoalInput, 'title' | 'target_value' | 'target_reps' | 'target_duration_sec' | 'target_weeks' | 'deadline' | 'start_value'>>

/** Текущее значение для цели из записей пользователя (goal_values). */
export interface GoalValue {
  value: number | null
  value_at: string | null
  last_at: string | null
}

// ---------- Аналитика и рекорды (этап 5). Единицы как в базе: кг, метры, секунды. ----------

export interface AnalyticsSummary {
  workouts: number
  duration_min: number
  tonnage_kg: number
  distance_m: number
  /** Последнее взвешивание внутри периода. */
  weight_last: number | null
  /** Последнее взвешивание до начала периода. */
  weight_before: number | null
}

export interface AnalyticsExercise {
  exercise_id: string
  name: string
  kind: ExerciseKind
  tracking: ExerciseTracking
  is_archived: boolean
  sessions: number
  last_at: string
  load_per_hand: boolean
  reps_per_side: boolean
}

export interface ExerciseSession {
  workout_id: string
  started_at: string
  title: string | null
  best_weight: number | null
  best_e1rm: number | null
  tonnage: number
  max_reps: number | null
  best_duration: number | null
  total_distance: number
  paired_duration: number | null
  paired_distance: number | null
  sets: SetValues[]
}

export type RecordKind = 'best_weight' | 'weight_3' | 'weight_5' | 'weight_10' | 'max_reps' | 'max_duration' | 'max_distance' | 'best_pace'

export interface PersonalRecord {
  exercise_id: string
  exercise_name: string
  tracking: ExerciseTracking
  record: RecordKind
  /** best_weight/weight_N — кг, max_reps — повторы, max_duration — сек, max_distance — м, best_pace — сек на км. */
  value: number
  reps: number | null
  weight_kg: number | null
  duration_sec: number | null
  distance_m: number | null
  workout_id: string
  achieved_at: string
  load_per_hand: boolean
  reps_per_side: boolean
  /** Категория рекорда: общая группа (record_group) или само упражнение */
  group_key: string
  /** Название категории («Бег») или упражнения */
  group_name: string
}

/* ---------- Еженедельный ИИ-разбор (пишет только серверная функция) ---------- */

export type WeeklyReviewStatus = 'pending' | 'ok' | 'error' | 'empty'

/**
 * Ответ модели (короткий формат). Точно есть только summary: старые разборы
 * в прежнем формате показываются по тем полям, что совпадают.
 */
export interface WeeklyReviewContent {
  summary: string
  key_actions?: string[]
  dynamics_comment?: string[]
  goals?: { goal: string; comment?: string }[]
  body?: string | null
  nutrition?: string[]
  frequency_rest?: string
  /** Новый формат — строки; в старых разборах тут были объекты (не показываются) */
  cardio?: unknown[] | null
}

/** Показатели одной недели или периода из stats (метрика: кг, метры, секунды). */
export interface ReviewMetrics {
  workouts: number
  minutes: number
  tonnage_kg: number
  sets: number
  sets_by_muscle: Record<string, number>
  cardio_distance_m: number
  cardio_duration_sec: number
  cardio_pace_sec_per_km: number | null
  cardio_incline_avg_pct: number | null
}

export interface ReviewCompare {
  cur: ReviewMetrics
  prev: ReviewMetrics
  change_pct: Partial<Record<keyof ReviewMetrics, number | null>>
}

export interface WeeklyReview {
  id: string
  week_start: string
  status: WeeklyReviewStatus
  content: WeeklyReviewContent | null
  stats: {
    week_vs_prev?: ReviewCompare
    month_vs_prev?: ReviewCompare
    week_end?: string
    body?: { weight_weekly?: { week_start: string; avg_kg: number; entries: number }[] }
    goals?: { type: string; start_value: number | null; target_value: number; current: number | null }[]
  } | null
  error_text: string | null
  attempts: number
  created_at: string
  updated_at: string
}
