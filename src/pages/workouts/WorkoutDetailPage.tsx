import { useState } from 'react'
import { LuArrowLeft, LuLayoutTemplate, LuPencil, LuPlay, LuRepeat, LuTrash2 } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, Redirect, navigate } from '@/app/router'
import { Badge, Button, ButtonLink, Card, ConfirmDialog, ErrorState, InlineAlert, Modal, PageHeader, PageSkeleton, TextField, useToast } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { SIDE_NOTE, formatDistance, formatSet, workoutTitle } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel, formatTime } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatMinutes } from '@/lib/format'
import { createTemplate, templateItemsFromWorkout } from '@/services/templates.service'
import { deleteWorkout, getWorkout, summarize } from '@/services/workouts.service'
import type { WorkoutDetail } from '@/types/models'

export default function WorkoutDetailPage({ params }: PageProps) {
  const { data, error, loading, reload } = useAsync(() => getWorkout(params.id), [params.id])
  useDataChange('workouts', () => void reload())
  if (loading && !data) return <PageSkeleton />
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!data) return null
  if (data.status === 'in_progress') return <Redirect to="/workout/active" />
  return <Detail workout={data} />
}

function Detail({ workout }: { workout: WorkoutDetail }) {
  const { units, timeZone, hour12 } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const toast = useToast()
  const [deleting, setDeleting] = useState(false)
  const [saveTemplate, setSaveTemplate] = useState(false)
  const s = summarize(workout)
  const completed = workout.status === 'completed'

  const when = completed && workout.started_at
    ? `${formatDayLabel(dayKey(workout.started_at, timeZone), timeZone)}, ${formatTime(workout.started_at, timeZone, hour12)}`
    : workout.planned_date
      ? `Запланирована на ${formatDayLabel(workout.planned_date, timeZone).toLowerCase()}`
      : ''

  const remove = async () => {
    try {
      await deleteWorkout(workout.id)
      toast.show('Тренировка удалена')
      navigate('/workouts/history', { replace: true })
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    }
  }

  return (
    <div className="detail-page">
      <Link to={completed ? '/workouts/history' : '/workouts/plan'} className="back-link">
        <LuArrowLeft size={16} /> {completed ? 'История' : 'План'}
      </Link>
      <PageHeader title={workoutTitle(workout.title)} />
      <p className="muted detail-page__when">{when}</p>

      {completed && (
        <div className="detail-stats">
          <Stat label="Длительность" value={formatMinutes(workout.duration_min)} />
          <Stat label="Упражнений" value={String(s.exercise_count)} />
          <Stat label="Подходов" value={String(s.set_count)} />
          {s.distance_m > 0 && <Stat label="Дистанция" value={formatDistance(s.distance_m, units.distance)} />}
        </div>
      )}
      {workout.note && <p className="detail-page__note">{workout.note}</p>}

      <div className="button-row button-row--start">
        {completed ? (
          <>
            <Button icon={<LuRepeat size={16} />} onClick={() => openStart({ kind: 'repeat', workout })}>
              Повторить
            </Button>
            <ButtonLink to={`/workout/${workout.id}/edit`} icon={<LuPencil size={16} />}>
              Изменить
            </ButtonLink>
            {workout.exercises.length > 0 && (
              <Button variant="secondary" icon={<LuLayoutTemplate size={16} />} onClick={() => setSaveTemplate(true)}>
                Сохранить как шаблон
              </Button>
            )}
          </>
        ) : (
          <Button icon={<LuPlay size={16} />} onClick={() => openStart({ kind: 'planned', workout })}>
            Начать
          </Button>
        )}
        <Button variant="ghost" icon={<LuTrash2 size={16} />} onClick={() => setDeleting(true)}>
          Удалить
        </Button>
      </div>

      <div className="detail-list">
        {workout.exercises.map((we, i) => (
          <Card key={`${we.exercise_id}-${i}`} title={we.exercise.name} action={we.exercise.is_archived ? <Badge>в архиве</Badge> : undefined}>
            {we.exercise.reps_per_side && we.sets.some((s) => s.reps !== null) && <p className="muted">Повторы {SIDE_NOTE}</p>}
            {we.note && <p className="muted">{we.note}</p>}
            {we.sets.length === 0 ? (
              <p className="muted">Без подходов</p>
            ) : (
              <ol className="detail-sets">
                {we.sets.map((set, j) => (
                  <li key={j} className="detail-sets__row">
                    <span className="detail-sets__n num">{j + 1}</span>
                    <span className="num">{formatSet(set, units, we.exercise)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        ))}
        {workout.exercises.length === 0 && <p className="muted">В этой тренировке нет упражнений.</p>}
      </div>

      <ConfirmDialog
        open={deleting}
        title="Удалить тренировку?"
        text="Тренировка и все её подходы будут удалены. Это нельзя отменить."
        confirmLabel="Удалить"
        danger
        onConfirm={remove}
        onClose={() => setDeleting(false)}
      />
      {saveTemplate && <SaveTemplateModal workout={workout} onClose={() => setSaveTemplate(false)} />}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-stat">
      <span className="detail-stat__label">{label}</span>
      <span className="detail-stat__value num">{value}</span>
    </div>
  )
}

function SaveTemplateModal({ workout, onClose }: { workout: WorkoutDetail; onClose: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(workoutTitle(workout.title))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    const n = name.trim()
    if (!n || n.length > 80) {
      setError('Название — от 1 до 80 символов.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const id = await createTemplate({ name: n, note: null, exercises: templateItemsFromWorkout(workout) })
      toast.show('Шаблон сохранён')
      onClose()
      navigate(`/template/${id}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Сохранить как шаблон"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Отмена
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {error && <InlineAlert>{error}</InlineAlert>}
        <TextField label="Название шаблона" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />
        <p className="muted">Упражнения и все подходы этой тренировки попадут в шаблон. Их можно поменять потом.</p>
      </div>
    </Modal>
  )
}
