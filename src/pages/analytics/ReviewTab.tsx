import { useState } from 'react'
import { LuChevronRight, LuSparkles } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Badge, ButtonLink, EmptyState, ErrorState, InlineAlert, Spinner } from '@/components/ui'
import { AnalyticsSkeleton } from '@/features/analytics/common'
import { REVIEW_DISCLAIMER, ReviewView, weekLabel } from '@/features/reviews/ReviewView'
import { useReviews } from '@/features/reviews/useReviews'
import type { WeeklyReview } from '@/types/models'

const STATUS_BADGE: Record<WeeklyReview['status'], { tone: 'accent' | 'neutral' | 'danger' | 'warning'; text: string }> = {
  ok: { tone: 'accent', text: 'Готов' },
  empty: { tone: 'neutral', text: 'Пустая неделя' },
  pending: { tone: 'warning', text: 'Готовится' },
  error: { tone: 'danger', text: 'Ошибка' },
}

/** Один разбор: готовый, пустая неделя, готовится или ошибка. */
function ReviewBody({ review, latest, units }: { review: WeeklyReview; latest: boolean; units: { weight: 'kg' | 'lb'; distance: 'km' | 'mi' } }) {
  if (review.status === 'pending') {
    return (
      <div className="review-pending" role="status">
        <Spinner />
        <span>Разбор готовится, обычно это меньше минуты. Страница обновится сама.</span>
      </div>
    )
  }
  if (review.status === 'error') {
    return (
      <InlineAlert>
        {review.error_text ?? 'Не удалось сделать разбор.'}{' '}
        {latest && review.attempts < 3 ? 'Следующая попытка — в течение часа.' : 'Попытки на эту неделю закончились.'}
      </InlineAlert>
    )
  }
  return <ReviewView review={review} units={units} />
}

export default function ReviewTab() {
  const { settings } = useAccount()
  const { data, error, loading, reload } = useReviews()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const units = { weight: settings.weight_unit, distance: settings.distance_unit }

  if (loading && !data) return <AnalyticsSkeleton />
  if (error || !data) return <ErrorState message={error ?? 'Не удалось загрузить разбор.'} onRetry={() => void reload()} />

  if (!data.length) {
    return (
      <EmptyState
        icon={<LuSparkles size={28} />}
        title={settings.ai_review_enabled ? 'Разбора пока нет' : 'Еженедельный ИИ-разбор выключен'}
        text={
          settings.ai_review_enabled
            ? 'Разбор прошлой недели появится в понедельник утром.'
            : 'Каждый понедельник ИИ разберёт прошлую неделю и подскажет план на следующую.'
        }
        action={
          settings.ai_review_enabled ? undefined : (
            <ButtonLink to="/settings/workout" variant="primary" size="sm">
              Включить
            </ButtonLink>
          )
        }
      />
    )
  }

  const current = data.find((r) => r.id === selectedId) ?? data[0]
  const others = data.filter((r) => r.id !== current.id)

  return (
    <div className="an-stack">
      <div className="review-head">
        <h2 className="review-head__title num">Неделя {weekLabel(current.week_start)}</h2>
        <Badge tone={STATUS_BADGE[current.status].tone}>{STATUS_BADGE[current.status].text}</Badge>
      </div>
      {!settings.ai_review_enabled && <p className="muted an-footnote">Разбор выключен: новые недели разбираться не будут.</p>}

      <ReviewBody review={current} latest={current.id === data[0].id} units={units} />

      {others.length > 0 && (
        <section className="an-section">
          <h3 className="review-past__title">Прошлые недели</h3>
          <ul className="review-past">
            {others.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="review-past__item"
                  onClick={() => {
                    setSelectedId(r.id)
                    window.scrollTo({ top: 0 })
                  }}
                >
                  <span className="num">{weekLabel(r.week_start)}</span>
                  <span className="review-past__meta">
                    <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].text}</Badge>
                    <LuChevronRight size={16} aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted an-footnote">{REVIEW_DISCLAIMER}</p>
    </div>
  )
}
