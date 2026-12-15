import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { useWakeLock } from '@/hooks/useWakeLock'
import { formatMinSec } from '@/lib/format'
import { beep, unlockAudio, vibrate } from '@/lib/restSignal'
import { useActiveWorkout } from './ActiveWorkoutContext'

// Таймер отдыха между подходами. Хранится момент окончания (Date.now), а не число
// оставшихся секунд: время остаётся верным, даже если телефон усыпил вкладку.
// Запись дублируется в localStorage, чтобы пережить перезагрузку страницы.
// Здесь же — «не гасить экран», пока идёт тренировка.

export const REST_STEP_MS = 15_000
const STORAGE_KEY = 'ur-boga:rest'
/** Опоздали с сигналом сильнее (экран был заблокирован) — уже не шумим. */
const SIGNAL_LATE_MS = 5000

export interface Rest {
  workoutId: string
  endsAt: number
  /** Сигнал об окончании уже был */
  signaled: boolean
}

interface ContextValue {
  rest: Rest | null
  start: (workoutId: string) => void
  shift: (deltaMs: number) => void
  clear: () => void
}

const Ctx = createContext<ContextValue | null>(null)

function readStored(): Rest | null {
  try {
    const r = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Rest | null
    return r && typeof r.workoutId === 'string' && Number.isFinite(r.endsAt) ? r : null
  } catch {
    return null
  }
}

function writeStored(rest: Rest | null) {
  try {
    if (rest) localStorage.setItem(STORAGE_KEY, JSON.stringify(rest))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* память недоступна — таймер просто не переживёт перезагрузку */
  }
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const { settings } = useAccount()
  const { active } = useActiveWorkout()
  const [rest, setRest] = useState<Rest | null>(readStored)
  const prefs = useRef(settings)
  prefs.current = settings

  useEffect(() => writeStored(rest), [rest])
  useWakeLock(!!active && settings.keep_awake)

  // После перезагрузки звук снова заблокирован: разрешаем его при первом нажатии
  const soundOn = settings.rest_sound && (!!active || !!rest)
  useEffect(() => {
    if (!soundOn) return
    document.addEventListener('click', unlockAudio)
    return () => document.removeEventListener('click', unlockAudio)
  }, [soundOn])

  useEffect(() => {
    if (!rest || rest.signaled) return
    let timer: number | undefined
    const check = () => {
      window.clearTimeout(timer)
      const late = Date.now() - rest.endsAt
      if (late < 0) {
        timer = window.setTimeout(check, -late)
        return
      }
      if (late < SIGNAL_LATE_MS) {
        if (prefs.current.rest_vibrate) vibrate()
        if (prefs.current.rest_sound) beep()
      }
      setRest((r) => (r === rest ? { ...r, signaled: true } : r))
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [rest])

  const start = useCallback((workoutId: string) => {
    if (prefs.current.rest_sound) unlockAudio()
    setRest({ workoutId, endsAt: Date.now() + prefs.current.rest_seconds * 1000, signaled: false })
  }, [])
  const shift = useCallback((deltaMs: number) => {
    const now = Date.now()
    // «+15» после нуля — ещё 15 секунд с этого момента
    setRest((r) => (r ? { ...r, endsAt: Math.max(now, Math.max(now, r.endsAt) + deltaMs), signaled: false } : r))
  }, [])
  const clear = useCallback(() => setRest(null), [])

  const value = useMemo(() => ({ rest, start, shift, clear }), [rest, start, shift, clear])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useRestTimer() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useRestTimer вне RestTimerProvider')
  return ctx
}

function clock(endsAt: number) {
  const left = endsAt - Date.now()
  return left > 0 ? { over: false, text: formatMinSec(Math.ceil(left / 1000)) } : { over: true, text: `+${formatMinSec(Math.floor(-left / 1000))}` }
}

/** Что показывать сейчас: «0:42», а после нуля — «+0:25». */
export function useRestClock(rest: Rest): { over: boolean; text: string } {
  const [, tick] = useState('')
  const { endsAt } = rest
  useEffect(() => {
    // Чаще раза в секунду, чтобы цифры не «перескакивали»; перерисовка — только при смене текста
    const update = () => tick(clock(endsAt).text)
    update()
    const t = window.setInterval(update, 250)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', update)
    }
  }, [endsAt])
  return clock(endsAt)
}
