import { LuChevronRight } from 'react-icons/lu'
import { Link } from '@/app/router'
import { dayKey, formatDayLabel, formatTime } from '@/lib/dates'
import { formatMinutes, plural } from '@/lib/format'
import type { WorkoutSummary } from '@/types/models'
import { formatDistance, workoutTitle, type Units } from './meta'

/** «45 мин · 5 упражнений · 18 подходов · 5 км» */
export function workoutMeta(w: WorkoutSummary, units: Units) {
  const parts = [formatMinutes(w.duration_min), `${w.exercise_count} ${plural(w.exercise_count, 'упражнение', 'упражнения', 'упражнений')}`, `${w.set_count} ${plural(w.set_count, 'подход', 'подхода', 'подходов')}`]
  if (w.distance_m > 0) parts.push(formatDistance(w.distance_m, units.distance))
  return parts.join(' · ')
}

interface Props {
  workout: WorkoutSummary
  units: Units
  timeZone: string
  hour12: boolean
  /** Показывать день («Вчера, 18:30») или только время */
  withDay?: boolean
}

/** Строка завершённой тренировки, ведёт на её страницу. */
export function WorkoutRow({ workout, units, timeZone, hour12, withDay = true }: Props) {
  const started = workout.started_at ?? workout.updated_at
  const time = formatTime(started, timeZone, hour12)
  return (
    <Link to={`/workout/${workout.id}`} className="wk-row">
      <span className="wk-row__main">
        <span className="wk-row__title">{workoutTitle(workout.title)}</span>
        <span className="wk-row__meta num">
          {withDay ? `${formatDayLabel(dayKey(started, timeZone), timeZone)}, ${time}` : time} · {workoutMeta(workout, units)}
        </span>
      </span>
      <LuChevronRight size={18} aria-hidden="true" className="wk-row__chev" />
    </Link>
  )
}
