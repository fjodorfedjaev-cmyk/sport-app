import { useState, type FormEvent } from 'react'
import { LuArrowLeft } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, navigate } from '@/app/router'
import { Button, ErrorState, InlineAlert, PageHeader, PageSkeleton, TextField, useToast } from '@/components/ui'
import { DateTimeField, readMeasuredAt } from '@/features/body/EntryFormParts'
import { draftToContent, workoutToDraft, type DraftExercise } from '@/features/workouts/draft'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor'
import { useAsync } from '@/hooks/useAsync'
import { toLocalInput } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { updateTemplatesFromWorkout } from '@/services/templates.service'
import { getWorkout, logPastWorkout, updateCompletedWorkout } from '@/services/workouts.service'
import type { WorkoutDetail } from '@/types/models'

const TITLE_MAX = 80
const NOTE_MAX = 500

/** «Записать прошедшую» (/workout/log) и правка завершённой (/workout/:id/edit). */
export default function WorkoutLogPage({ params }: PageProps) {
  const id = params.id
  const { data, error, loading, reload } = useAsync(() => (id ? getWorkout(id) : Promise.resolve(null)), [id])
  if (id) {
    if (loading && !data) return <PageSkeleton />
    if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
    if (data && data.status !== 'completed') return <ErrorState message="Эту тренировку нельзя изменить здесь: она ещё не завершена." />
    if (!data) return <PageSkeleton />
  }
  return <LogForm key={id ?? 'new'} workout={id ? data : null} />
}

function LogForm({ workout }: { workout: WorkoutDetail | null }) {
  const { units, timeZone } = useWorkoutPrefs()
  const toast = useToast()
  const [initial] = useState(() => ({
    when: toLocalInput(workout?.started_at ?? new Date(Date.now() - 3_600_000), timeZone),
  }))
  const [title, setTitle] = useState(workout?.title ?? '')
  const [when, setWhen] = useState(initial.when)
  const [minutes, setMinutes] = useState(String(workout?.duration_min ?? 60))
  const [note, setNote] = useState(workout?.note ?? '')
  const [exercises, setExercises] = useState<DraftExercise[]>(() => (workout ? workoutToDraft(workout.exercises, units, { keepDone: true }) : []))
  const [errors, setErrors] = useState<{ when?: string; minutes?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  const back = workout ? `/workout/${workout.id}` : '/workouts/history'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    const at = readMeasuredAt(when, initial.when, workout?.started_at ?? null, timeZone)
    if ('error' in at) next.when = at.error.replace('Дата и время не могут', 'Начало не может')
    const m = Number(minutes.replace(',', '.'))
    if (!Number.isInteger(m) || m < 1 || m > 600) next.minutes = 'Целое число минут от 1 до 600.'
    const { items, invalid } = draftToContent(exercises, units, true)
    if (invalid > 0) next.form = 'Есть поля с ошибками (подсвечены красным). Исправьте или очистите их.'
    else if (!items.length) next.form = 'Добавьте хотя бы одно упражнение с заполненным подходом.'
    if (note.trim().length > NOTE_MAX) next.form = `Заметка — не длиннее ${NOTE_MAX} символов.`
    setErrors(next)
    if (Object.keys(next).length || 'error' in at) return

    // В прошедшей тренировке все записанные подходы считаем выполненными
    const content = items.map((i) => ({ ...i, sets: i.sets.map((s) => ({ ...s, is_done: true })) }))
    const input = { title: title.trim() || null, started_at: at.iso, duration_min: m, note: note.trim() || null }
    setBusy(true)
    try {
      if (workout) {
        await updateCompletedWorkout(workout.id, input, content)
        toast.show('Тренировка обновлена')
        navigate(`/workout/${workout.id}`, { replace: true })
      } else {
        const id = await logPastWorkout(input, content)
        // Шаблоны меняются, только если эта тренировка — самая свежая по упражнению (проверяет база).
        // Правка уже завершённой тренировки шаблоны не трогает.
        const names = await updateTemplatesFromWorkout(id, false).catch(() => [] as string[])
        toast.show(names.length ? `Тренировка записана. Шаблоны обновлены: ${names.map((n) => `«${n}»`).join(', ')}` : 'Тренировка записана')
        navigate(`/workout/${id}`, { replace: true })
      }
    } catch (err) {
      setErrors({ form: errorMessage(err) })
      setBusy(false)
    }
  }

  return (
    <form className="log-page" onSubmit={submit} noValidate>
      <Link to={back} className="back-link">
        <LuArrowLeft size={16} /> Назад
      </Link>
      <PageHeader title={workout ? 'Изменить тренировку' : 'Прошедшая тренировка'} />
      <div className="form-stack">
        <TextField label="Название" value={title} maxLength={TITLE_MAX} placeholder="Тренировка" onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        <DateTimeField value={when} onChange={setWhen} timeZone={timeZone} error={errors.when} />
        <TextField label="Длительность" inputMode="numeric" suffix="мин" value={minutes} onChange={(e) => setMinutes(e.target.value)} error={errors.minutes} />
        <TextField label="Заметка" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} hint={`Необязательно, до ${NOTE_MAX} символов`} autoComplete="off" />
      </div>

      <h2 className="history__title">Упражнения</h2>
      <WorkoutEditor exercises={exercises} setExercises={setExercises} units={units} showDone={false} />

      {errors.form && <InlineAlert>{errors.form}</InlineAlert>}
      <div className="button-row">
        <Button variant="secondary" onClick={() => navigate(back)} disabled={busy}>
          Отмена
        </Button>
        <Button type="submit" loading={busy}>
          Сохранить
        </Button>
      </div>
    </form>
  )
}
