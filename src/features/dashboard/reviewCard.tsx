import { LuSparkles } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { ButtonLink, Card, ErrorState, InlineAlert, Skeleton, Spinner } from '@/components/ui'
import { weekLabel } from '@/features/reviews/ReviewView'
import { useReviews } from '@/features/reviews/useReviews'

/**
 * «Разбор недели»: итог последнего ИИ-разбора и 2–3 главные рекомендации.
 * Состояния: выключен, готовится, ошибка, пустая неделя, готов.
 */
export function WeeklyReviewCard() {
  const { settings } = useAccount()
  const { data, error, loading, reload } = useReviews(1)
  const review = data?.[0] ?? null
  const c = review?.content

  const recs = c ? [...(c.warnings ?? []).slice(0, 1), ...(c.next_week_plan ?? [])].slice(0, 3) : []

  return (
    <Card title="Разбор недели" icon={<LuSparkles size={16} />} className="wide-card">
      {!settings.ai_review_enabled && !review && (
        <div className="wide-card__cta">
          <p className="wide-card__empty">Каждый понедельник ИИ разберёт прошлую неделю и подскажет план на следующую.</p>
          <div className="button-row button-row--start">
            <ButtonLink to="/settings/workout" variant="primary" size="sm">
              Включить
            </ButtonLink>
          </div>
        </div>
      )}
      {settings.ai_review_enabled && loading && !data && !error && <Skeleton height={72} />}
      {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
      {settings.ai_review_enabled && data && !review && <p className="wide-card__empty">Разбор прошлой недели появится в понедельник утром.</p>}

      {review && (
        <div className="review-card">
          <p className="review-card__week muted num">Неделя {weekLabel(review.week_start)}</p>
          {review.status === 'pending' && (
            <div className="review-pending" role="status">
              <Spinner size={16} />
              <span>Разбор готовится…</span>
            </div>
          )}
          {review.status === 'error' && (
            <InlineAlert>
              {review.error_text ?? 'Не удалось сделать разбор.'}
              {review.attempts < 3 ? ' Следующая попытка — в течение часа.' : ''}
            </InlineAlert>
          )}
          {c && <p className="review-card__summary">{c.summary}</p>}
          {recs.length > 0 && (
            <ul className="review-lines">
              {recs.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
          {(review.status === 'ok' || review.status === 'empty') && (
            <div className="button-row button-row--start">
              <ButtonLink to="/analytics/review" size="sm">
                Открыть
              </ButtonLink>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
