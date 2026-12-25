import { useEffect } from 'react'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { listReviews } from '@/services/reviews.service'

const POLL_MS = 10_000

/**
 * Разборы пользователя (новые сверху). Пока последний «готовится» — раз в 10 секунд
 * перечитываем: сервер пишет результат в ту же строку.
 */
export function useReviews(limit = 20) {
  const state = useAsync(() => listReviews(limit), [limit])
  const { data, reload } = state
  useDataChange('reviews', () => void reload())

  const pending = data?.[0]?.status === 'pending'
  useEffect(() => {
    if (!pending) return
    const id = window.setInterval(() => void reload(), POLL_MS)
    return () => window.clearInterval(id)
  }, [pending, reload])

  return state
}
