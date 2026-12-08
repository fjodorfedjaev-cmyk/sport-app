import { LuChevronRight, LuMedal } from 'react-icons/lu'
import { Link } from '@/app/router'
import { Card, ErrorState, Skeleton } from '@/components/ui'
import { RECORD_LABEL, RECORD_ORDER, recordValue } from '@/features/analytics/records'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel } from '@/lib/dates'
import { listPersonalRecords } from '@/services/analytics.service'

/** «Последние рекорды»: три рекорда, установленных позже всех. Нажатие — раздел «Рекорды». */
export function RecentRecordsCard() {
  const { units, timeZone } = useWorkoutPrefs()
  const { data, error, loading, reload } = useAsync(listPersonalRecords, [])
  useDataChange('workouts', () => void reload())
  // Свежие сверху; от одного упражнения — один, самый главный рекорд (один подход часто ставит сразу несколько)
  const seen = new Set<string>()
  const latest = (data ?? [])
    .slice()
    .sort((a, b) => b.achieved_at.localeCompare(a.achieved_at) || RECORD_ORDER.indexOf(a.record) - RECORD_ORDER.indexOf(b.record))
    .filter((r) => !seen.has(r.exercise_id) && seen.add(r.exercise_id))
    .slice(0, 3)

  return (
    <Card title="Последние рекорды" icon={<LuMedal size={16} />} className="wide-card">
      {loading && !data && !error && (
        <div className="an-stack" aria-busy="true" aria-label="Загрузка">
          <Skeleton height={48} />
          <Skeleton height={48} />
        </div>
      )}
      {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
      {data && latest.length === 0 && <p className="wide-card__empty">Рекорды появятся после первых тренировок</p>}
      {latest.length > 0 && (
        <ul className="ex-list">
          {latest.map((r) => (
            <li key={`${r.exercise_id}-${r.record}`}>
              <Link to="/analytics/records" className="wk-row">
                <span className="wk-row__main">
                  <span className="wk-row__title">{r.exercise_name}</span>
                  <span className="wk-row__meta num">
                    {RECORD_LABEL[r.record]}: <b className="an-strong">{recordValue(r, units)}</b> · {formatDayLabel(dayKey(r.achieved_at, timeZone), timeZone)}
                  </span>
                </span>
                <LuChevronRight size={18} aria-hidden="true" className="wk-row__chev" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
