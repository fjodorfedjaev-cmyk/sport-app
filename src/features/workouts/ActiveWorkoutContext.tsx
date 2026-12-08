import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useDataChange } from '@/lib/dataEvents'
import { getActiveWorkoutBrief } from '@/services/workouts.service'
import type { Workout, WorkoutDetail, WorkoutTemplate } from '@/types/models'
import { StartWorkoutSheet } from './StartWorkoutSheet'

// Общее состояние «идёт тренировка» (для плашки и запрета второй)
// и единая точка входа «Начать тренировку».

export type ActiveBrief = Pick<Workout, 'id' | 'started_at' | 'title'>

export type StartPreset =
  | { kind: 'template'; template: WorkoutTemplate }
  | { kind: 'repeat'; workout: WorkoutDetail }
  | { kind: 'planned'; workout: Workout }

interface ContextValue {
  active: ActiveBrief | null
  /** true, пока не знаем, идёт ли тренировка */
  checking: boolean
  refresh: () => Promise<void>
  /** Открыть «Начать тренировку»: меню, либо сразу с шаблоном / повтором / из плана */
  openStart: (preset?: StartPreset) => void
}

const Ctx = createContext<ContextValue | null>(null)

export function ActiveWorkoutProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveBrief | null>(null)
  const [checking, setChecking] = useState(true)
  const [sheet, setSheet] = useState<{ open: boolean; preset: StartPreset | null }>({ open: false, preset: null })

  const refresh = useCallback(async () => {
    try {
      setActive(await getActiveWorkoutBrief())
    } catch {
      // Нет сети — оставляем последнее известное состояние
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])
  useDataChange('workouts', () => void refresh())

  const openStart = useCallback((preset?: StartPreset) => {
    setSheet({ open: true, preset: preset ?? null })
    void refresh()
  }, [refresh])

  const value = useMemo(() => ({ active, checking, refresh, openStart }), [active, checking, refresh, openStart])

  return (
    <Ctx.Provider value={value}>
      {children}
      <StartWorkoutSheet open={sheet.open} preset={sheet.preset} onClose={() => setSheet({ open: false, preset: null })} />
    </Ctx.Provider>
  )
}

export function useActiveWorkout() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useActiveWorkout вне ActiveWorkoutProvider')
  return ctx
}

/** Ключ черновика идущей тренировки в памяти устройства. */
export const draftStorageKey = (workoutId: string) => `ur-boga:workout-draft:${workoutId}`
