import { useMemo } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import type { Units } from './meta'

/** Единицы пользователя для тренировок и параметры дат. */
export function useWorkoutPrefs() {
  const { settings, profile } = useAccount()
  const units = useMemo<Units>(() => ({ weight: settings.weight_unit, distance: settings.distance_unit }), [settings.weight_unit, settings.distance_unit])
  return { units, timeZone: profile.timezone, hour12: settings.time_format === '12h', weekStartsOn: settings.week_starts_on }
}
