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
