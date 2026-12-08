import { LuCalendarClock, LuDumbbell, LuHistory, LuPlay, LuPlus } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { Button, Card, ErrorState, Skeleton } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { workoutTitle } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { WorkoutRow } from '@/features/workouts/WorkoutRow'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayStartIso, formatDayLabel, startOfWeekKey, todayKey } from '@/lib/dates'
import { plural } from '@/lib/format'
import { countCompletedSince, getNextPlanned, listRecentWorkouts } from '@/services/workouts.service'
import { LOADING_VALUE, MetricShell, RetryHint } from './weightCards'

// Карточки главной про тренировки. Каждая загружает свои данные сама.

export function WeeklyWorkoutsCard() {
  const { timeZone, weekStartsOn } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const weekStart = startOfWeekKey(todayKey(timeZone), weekStartsOn)
  const { data, error, loading, reload } = useAsync(() => countCompletedSince(dayStartIso(weekStart, timeZone)), [weekStart, timeZone])
  useDataChange('workouts', () => void reload())
  const title = 'Тренировок за неделю'

  if (loading && data === null && !error) return <MetricShell title={title} icon={LuDumbbell} value={LOADING_VALUE} hint="Загрузка…" />
  if (error) return <MetricShell title={title} icon={LuDumbbell} value="—" empty hint={<RetryHint onRetry={() => void reload()} />} />
  if (!data) {
    return (
      <MetricShell
        title={title}
        icon={LuDumbbell}
        value="0"
        to="/workouts/history"
        hint={
          <Button size="sm" variant="secondary" icon={<LuPlay size={16} />} onClick={() => openStart()} className="metric-card__action">
            Начать тренировку
          </Button>
        }
      />
    )
  }
  return <MetricShell title={title} icon={LuDumbbell} to="/workouts/history" value={data} hint={`${plural(data, 'завершена', 'завершены', 'завершено')} с начала недели`} />
}

function WideLoading() {
  return (
    <div className="form-stack" aria-busy="true">
      <Skeleton height={56} radius={12} />
    </div>
  )
}

export function RecentWorkoutsCard() {
  const { units, timeZone, hour12 } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const { data, error, loading, reload } = useAsync(() => listRecentWorkouts(3), [])
  useDataChange('workouts', () => void reload())
  return (
    <Card title="Последние тренировки" icon={<LuHistory size={16} />} className="wide-card">
      {loading && !data && !error && <WideLoading />}
      {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
      {data && data.length === 0 && (
        <div className="wide-card__cta">
          <p className="wide-card__empty">Тренировок пока нет.</p>
          <div className="button-row button-row--start">
            <Button size="sm" icon={<LuPlay size={16} />} onClick={() => openStart()}>
              Начать
            </Button>
            <Button size="sm" variant="secondary" icon={<LuPlus size={16} />} onClick={() => navigate('/workout/log')}>
              Записать прошедшую
            </Button>
          </div>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="ex-list">
          {data.map((w) => (
            <li key={w.id}>
              <WorkoutRow workout={w} units={units} timeZone={timeZone} hour12={hour12} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function NextWorkoutCard() {
  const { timeZone } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const today = todayKey(timeZone)
  const { data, error, loading, reload } = useAsync(() => getNextPlanned(today), [today])
  useDataChange('workouts', () => void reload())
  return (
    <Card title="Следующая тренировка" icon={<LuCalendarClock size={16} />} className="wide-card">
      {loading && data === null && !error && <WideLoading />}
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {!loading && !error && !data && (
        <div className="wide-card__cta">
          <p className="wide-card__empty">Запланированных тренировок нет.</p>
          <div className="button-row button-row--start">
            <Button size="sm" variant="secondary" icon={<LuCalendarClock size={16} />} onClick={() => navigate('/workouts/plan')}>
              Запланировать
            </Button>
          </div>
        </div>
      )}
      {data && (
        <div className="next-workout">
          <div className="next-workout__main">
            <span className="next-workout__title">{workoutTitle(data.title)}</span>
            <span className="muted">{formatDayLabel(data.planned_date!, timeZone)}</span>
          </div>
          <Button size="sm" icon={<LuPlay size={16} />} onClick={() => openStart({ kind: 'planned', workout: data })}>
            Начать
          </Button>
        </div>
      )}
    </Card>
  )
}
