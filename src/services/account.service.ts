import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import { ALL_MEASUREMENT_KEYS, isMeasurementField } from '@/features/body/measurementFields'
import type { AccountAccess, Profile, UserSettings, ProfileUpdate, SettingsUpdate, DashboardCardPref } from '@/types/models'

// Работа с собственными данными аккаунта. RLS в базе гарантирует,
// что запросы вернут только строки текущего пользователя.

const PROFILE_COLUMNS = 'id, display_name, avatar_path, birth_date, height_cm, sex, timezone, created_at'
const SETTINGS_COLUMNS = 'user_id, weight_unit, length_unit, distance_unit, time_format, week_starts_on, dashboard_cards, measurement_fields, rest_seconds, rest_auto_start, rest_vibrate, keep_awake, ai_review_enabled'

export async function fetchAccess(userId: string): Promise<AccountAccess | null> {
  const { data, error } = await supabase.from('user_roles').select('role, is_blocked').eq('user_id', userId).maybeSingle()
  if (error) throw toAppError(error)
  return (data as AccountAccess | null) ?? null
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  if (error) throw toAppError(error)
  return data ? normalizeProfile(data as Profile) : null
}

export async function fetchSettings(userId: string): Promise<UserSettings | null> {
  const { data, error } = await supabase.from('user_settings').select(SETTINGS_COLUMNS).eq('user_id', userId).maybeSingle()
  if (error) throw toAppError(error)
  return data ? normalizeSettings(data as UserSettings) : null
}

export async function updateProfile(userId: string, patch: ProfileUpdate): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select(PROFILE_COLUMNS).single()
  if (error) throw toAppError(error)
  return normalizeProfile(data as Profile)
}

export async function updateSettings(userId: string, patch: SettingsUpdate): Promise<UserSettings> {
  const { data, error } = await supabase.from('user_settings').update(patch).eq('user_id', userId).select(SETTINGS_COLUMNS).single()
  if (error) throw toAppError(error)
  return normalizeSettings(data as UserSettings)
}

export async function deleteMyAccount() {
  const { error } = await supabase.rpc('delete_my_account')
  if (error) throw toAppError(error)
}

function normalizeProfile(p: Profile): Profile {
  return { ...p, height_cm: p.height_cm === null ? null : Number(p.height_cm) }
}

function normalizeSettings(s: UserSettings): UserSettings {
  const cards = Array.isArray(s.dashboard_cards) ? s.dashboard_cards : []
  const fields = Array.isArray(s.measurement_fields) ? s.measurement_fields.filter(isMeasurementField) : []
  return {
    ...s,
    // Порядок полей — как в описании замеров, а не как сохранено
    measurement_fields: fields.length ? ALL_MEASUREMENT_KEYS.filter((k) => fields.includes(k)) : [...ALL_MEASUREMENT_KEYS],
    dashboard_cards: cards
      .filter((c): c is DashboardCardPref => !!c && typeof (c as DashboardCardPref).id === 'string')
      .map((c) => ({ id: c.id, visible: c.visible !== false })),
  }
}
