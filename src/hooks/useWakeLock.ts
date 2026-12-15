import { useEffect } from 'react'

/**
 * Не давать экрану гаснуть, пока enabled. Браузер сам снимает блокировку, когда
 * вкладку сворачивают, поэтому при возврате запрашиваем её заново.
 * Если браузер не умеет (или отказал) — тихо ничего не делаем.
 */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let pending = false
    let stopped = false

    const request = async () => {
      if (stopped || pending || (lock && !lock.released) || document.visibilityState !== 'visible') return
      pending = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) void next.release().catch(() => undefined)
        else lock = next
      } catch {
        /* нет разрешения или включена экономия заряда */
      } finally {
        pending = false
      }
    }
    const retry = () => void request()

    retry()
    document.addEventListener('visibilitychange', retry)
    // Некоторые браузеры разрешают только после нажатия
    document.addEventListener('pointerdown', retry)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', retry)
      document.removeEventListener('pointerdown', retry)
      void lock?.release().catch(() => undefined)
    }
  }, [enabled])
}
