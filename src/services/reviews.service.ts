import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { emitDataChange } from '@/lib/dataEvents'
import type { WeeklyReview } from '@/types/models'

// Еженедельный ИИ-разбор. Строки пишет только серверная функция weekly-review
// (RLS отдаёт клиенту лишь чтение своих разборов). Ключ Anthropic хранится только на сервере.

const COLUMNS = 'id, week_start, status, content, stats, error_text, attempts, created_at, updated_at'

/** Разборы пользователя, новые сверху. */
export async function listReviews(limit = 20): Promise<WeeklyReview[]> {
  const { data, error } = await supabase
    .from('weekly_reviews')
    .select(COLUMNS)
    .order('week_start', { ascending: false })
    .limit(limit)
  if (error) throw toAppError(error)
  return (data ?? []) as unknown as WeeklyReview[]
}

/** Последний разбор (или null, если разборов ещё не было). */
export async function getLatestReview(): Promise<WeeklyReview | null> {
  const list = await listReviews(1)
  return list[0] ?? null
}

/**
 * Попросить сервер разобрать прошлую неделю сейчас (при включении).
 * Сервер сам проверяет, что разбор включён и что этой недели ещё нет; повторно не делает.
 */
export async function requestReview(): Promise<void> {
  const { error } = await supabase.functions.invoke('weekly-review', { body: {} })
  // 409 — разбор выключен: это не ошибка для пользователя, просто ничего не запускаем
  if (error && !/409/.test(String((error as { context?: { status?: number } }).context?.status ?? ''))) {
    throw new AppError('REVIEW_START', 'Не удалось запустить разбор. Он придёт по расписанию в понедельник.')
  }
  emitDataChange('reviews')
}
