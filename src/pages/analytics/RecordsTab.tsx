import { useMemo, useState } from 'react'
import { LuChevronRight, LuTrophy } from 'react-icons/lu'
import { Link } from '@/app/router'
import { EmptyState, ErrorState, TextField } from '@/components/ui'
import { AnalyticsSkeleton } from '@/features/analytics/common'
import { RECORD_LABEL, RECORD_ORDER, recordDetail, recordValue } from '@/features/analytics/records'
import { normalizeSearch } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel } from '@/lib/dates'
import { listPersonalRecords } from '@/services/analytics.service'
import type { PersonalRecord } from '@/types/models'

/** Категория рекордов: одно упражнение или общая группа («Бег» = бег + беговая дорожка). */
interface Group {
  key: string
  name: string
  /** В группе несколько упражнений — у рекорда подписываем, в каком из них он поставлен */
  isGroup: boolean
  search: string
  records: PersonalRecord[]
}

export default function RecordsTab() {
  const { units, timeZone } = useWorkoutPrefs()
  const { data, error, loading, reload } = useAsync(listPersonalRecords, [])
  useDataChange('workouts', () => void reload())
  const [query, setQuery] = useState('')

  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    for (const r of data ?? []) {
      const g = map.get(r.group_key) ?? { key: r.group_key, name: r.group_name, isGroup: r.group_key !== r.exercise_id, search: r.group_name, records: [] }
      g.records.push(r)
      if (!g.search.includes(r.exercise_name)) g.search += ` ${r.exercise_name}`
      map.set(r.group_key, g)
    }
    for (const g of map.values()) g.records.sort((a, b) => RECORD_ORDER.indexOf(a.record) - RECORD_ORDER.indexOf(b.record))
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  }, [data])

  const q = normalizeSearch(query.trim())
  const shown = q ? groups.filter((g) => normalizeSearch(g.search).includes(q)) : groups

  if (loading && !data) return <AnalyticsSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!groups.length) {
    return <EmptyState icon={<LuTrophy size={26} />} title="Рекордов пока нет" text="Рекорды появятся после первых тренировок." />
  }

  return (
    <div className="an-stack">
      <TextField
        label="Поиск упражнения"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Например, жим"
        autoComplete="off"
      />
      {!shown.length && <p className="muted an-footnote">Ничего не найдено.</p>}
      {shown.map((g) => (
        <section key={g.key} className="an-section" aria-label={g.name}>
          <h2 className="history__title">{g.name}</h2>
          <ul className="ex-list">
            {g.records.map((r) => {
              const detail = recordDetail(r, units)
              return (
                <li key={r.record}>
                  <Link to={`/workout/${r.workout_id}`} className="wk-row">
                    <span className="wk-row__main">
                      <span className="wk-row__meta">{RECORD_LABEL[r.record]}</span>
                      <span className="wk-row__title num">
                        {recordValue(r, units)}
                        {detail && <span className="muted"> {detail}</span>}
                      </span>
                      <span className="wk-row__meta num">
                        {g.isGroup && `${r.exercise_name}, `}
                        {formatDayLabel(dayKey(r.achieved_at, timeZone), timeZone)}
                      </span>
                    </span>
                    <LuChevronRight size={18} aria-hidden="true" className="wk-row__chev" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
