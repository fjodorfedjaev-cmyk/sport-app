import { useEffect, useState } from 'react'
import { formatTimer } from '@/lib/format'

/** Секундомер от момента startedAt: «42:07». Обновляется раз в секунду. */
export function useElapsed(startedAt: string | null): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!startedAt) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [startedAt])
  if (!startedAt) return '00:00'
  return formatTimer((now - new Date(startedAt).getTime()) / 1000)
}
