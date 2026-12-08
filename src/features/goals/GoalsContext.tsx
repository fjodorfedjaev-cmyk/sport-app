import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LuTrophy } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, InlineAlert, Modal, useToast } from '@/components/ui'
import { useDataChange } from '@/lib/dataEvents'
import { dayKeyFromNumber, dayNumber, dayStartIso, todayKey } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { answerReachLater, completeGoal, getGoalValues, listCompletedWorkoutStarts, listGoals, syncGoalMarks, type GoalValueSpec } from '@/services/goals.service'
import type { Goal } from '@/types/models'
import { formatGoalValue, goalTitle, isTimedCardio, type GoalUnits } from './meta'
import { computeProgress, frequencyStats, FREQUENCY_LOOKBACK_WEEKS, type GoalProgress } from './progress'

// Цели и их прогресс для всего приложения: раздел «Цели», плитка на главной и окно
// «Цель достигнута». Данные перезагружаются после записи тренировки, веса, замера или цели.

interface GoalsState {
  goals: Goal[] | null
  progress: Map<string, GoalProgress>
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

const GoalsContext = createContext<GoalsState | null>(null)

export function useGoalUnits(): GoalUnits {
  const { settings } = useAccount()
  return useMemo(() => ({ weight: settings.weight_unit, distance: settings.distance_unit, length: settings.length_unit }), [settings.weight_unit, settings.distance_unit, settings.length_unit])
}

export function useGoals(): GoalsState {
  const ctx = useContext(GoalsContext)
  if (!ctx) throw new Error('useGoals вне GoalsProvider')
  return ctx
}

function specFor(g: Goal): GoalValueSpec | null {
  if (g.type === 'frequency') return null
  return {
    key: g.id,
    type: g.type,
    exercise_id: g.exercise_id,
    measurement_field: g.measurement_field,
    target_reps: g.target_reps,
    target_value: g.target_value,
    timed: isTimedCardio(g),
  }
}

export function GoalsProvider({ children }: { children: ReactNode }) {
  const { profile, settings } = useAccount()
  const timeZone = profile.timezone
  const weekStartsOn = settings.week_starts_on
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [progress, setProgress] = useState<Map<string, GoalProgress>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    try {
      const all = await listGoals()
      const active = all.filter((g) => g.status === 'active')
      const specs = active.map(specFor).filter((s): s is GoalValueSpec => s !== null)
      const freq = active.filter((g) => g.type === 'frequency')
      const since = dayStartIso(dayKeyFromNumber(dayNumber(todayKey(timeZone)) - FREQUENCY_LOOKBACK_WEEKS * 7), timeZone)
      const [values, starts] = await Promise.all([getGoalValues(specs), freq.length ? listCompletedWorkoutStarts(since) : Promise.resolve([] as string[])])
      if (my !== seq.current) return
      const map = new Map<string, GoalProgress>()
      const marks: { id: string; start_value?: number; reached: boolean }[] = []
      for (const g of active) {
        const p = computeProgress(g, values.get(g.id), g.type === 'frequency' ? frequencyStats(starts, g.target_value, timeZone, weekStartsOn) : undefined)
        map.set(g.id, p)
        const needStart = g.start_value === null && g.type !== 'frequency' && p.current !== null
        const needReached = p.reached && !g.reached_at
        if (needStart || needReached) marks.push({ id: g.id, start_value: needStart ? (p.current as number) : undefined, reached: needReached })
      }
      setGoals(all)
      setProgress(map)
      setError(null)
      setLoading(false)
      // Отметки «старт» и «достигнута» записываем после показа; запись сама вызовет перезагрузку
      if (marks.length) await syncGoalMarks(marks).catch(() => false)
    } catch (err) {
      if (my !== seq.current) return
      setError(errorMessage(err))
      setLoading(false)
    }
  }, [timeZone, weekStartsOn])

  useEffect(() => {
    void load()
  }, [load])
  const reloadSoon = () => void load()
  useDataChange('goals', reloadSoon)
  useDataChange('workouts', reloadSoon)
  useDataChange('weight', reloadSoon)
  useDataChange('measurements', reloadSoon)
  useDataChange('exercises', reloadSoon)

  const value = useMemo<GoalsState>(() => ({ goals, progress, loading, error, reload: load }), [goals, progress, loading, error, load])

  return (
    <GoalsContext.Provider value={value}>
      {children}
      <ReachPrompt goals={goals} progress={progress} />
    </GoalsContext.Provider>
  )
}

/** Окно «Цель достигнута». Несколько целей — по очереди. Закрытие крестиком — спросим при следующем открытии. */
function ReachPrompt({ goals, progress }: { goals: Goal[] | null; progress: Map<string, GoalProgress> }) {
  const units = useGoalUnits()
  const toast = useToast()
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<'complete' | 'later' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const goal = goals?.find((g) => g.status === 'active' && g.reached_at && !g.reach_prompt_answered && !dismissed.has(g.id)) ?? null
  if (!goal) return null
  const p = progress.get(goal.id)

  const skip = () => {
    setDismissed((s) => new Set(s).add(goal.id))
    setError(null)
  }
  const act = async (kind: 'complete' | 'later') => {
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'complete') {
        await completeGoal(goal.id, p?.current ?? null)
        toast.show('Цель завершена')
      } else {
        await answerReachLater(goal.id)
      }
      skip()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : skip}
      title="Цель достигнута"
      footer={
        <>
          <Button variant="secondary" onClick={() => void act('later')} loading={busy === 'later'} disabled={!!busy}>
            Пока нет
          </Button>
          <Button onClick={() => void act('complete')} loading={busy === 'complete'} disabled={!!busy}>
            Завершить
          </Button>
        </>
      }
    >
      <div className="form-stack goal-reached">
        {error && <InlineAlert>{error}</InlineAlert>}
        <span className="goal-reached__icon" aria-hidden="true">
          <LuTrophy size={28} />
        </span>
        <p className="goal-reached__title">{goalTitle(goal, units)}</p>
        {p?.current !== null && p?.current !== undefined && <p className="muted">Сейчас: {formatGoalValue(goal, p.current, units)}</p>}
        <p>Завершить цель?</p>
        <p className="muted">«Пока нет» — цель останется в активных с меткой «Достигнута», больше спрашивать не будем.</p>
      </div>
    </Modal>
  )
}
