import type { ReactNode } from 'react'
import { LuChevronRight } from 'react-icons/lu'
import { Link } from '@/app/router'
import { SelectField, Skeleton } from '@/components/ui'
import { summarizeSets, workoutTitle, type LoadFlags, type Units } from '@/features/workouts/meta'
import { dayKey, formatDayLabel } from '@/lib/dates'
import type { AnalyticsExercise, ExerciseSession } from '@/types/models'

// Общие куски вкладок аналитики.

export function AnalyticsSkeleton() {
  return (
    <div className="an-stack" aria-busy="true" aria-label="Загрузка">
      <Skeleton height={44} />
      <Skeleton height={240} />
      <Skeleton height={240} />
    </div>
  )
}

/** Выбор упражнения: только те, по которым есть данные; недавние сверху. */
export function ExercisePicker({ exercises, value, onChange }: { exercises: AnalyticsExercise[]; value: string; onChange: (id: string) => void }) {
  return (
    <SelectField
      label="Упражнение"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={exercises.map((e) => ({ value: e.exercise_id, label: `${e.name}${e.is_archived ? ' (архив)' : ''}` }))}
    />
  )
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="an-toolbar">{children}</div>
}

/** Последние выполнения упражнения: дата и подходы, нажатие — открыть тренировку. */
export function SessionList({ sessions, units, timeZone, limit = 10, flags }: { sessions: ExerciseSession[]; units: Units; timeZone: string; limit?: number; flags?: LoadFlags }) {
  const recent = [...sessions].reverse().slice(0, limit)
  if (!recent.length) return null
  return (
    <section className="an-section" aria-labelledby="an-sessions">
      <h2 id="an-sessions" className="history__title">
        Последние выполнения
      </h2>
      <ul className="ex-list">
        {recent.map((s) => (
          <li key={s.workout_id}>
            <Link to={`/workout/${s.workout_id}`} className="wk-row">
              <span className="wk-row__main">
                <span className="wk-row__title">
                  {formatDayLabel(dayKey(s.started_at, timeZone), timeZone)} · {workoutTitle(s.title)}
                </span>
                <span className="wk-row__meta num">{summarizeSets(s.sets, units, flags)}</span>
              </span>
              <LuChevronRight size={18} aria-hidden="true" className="wk-row__chev" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
