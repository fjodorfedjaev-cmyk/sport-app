import { useEffect, useState, type FormEvent } from 'react'
import { LuArrowLeft, LuPlay, LuPlus, LuTrash2 } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, navigate } from '@/app/router'
import { Button, ConfirmDialog, EmptyState, ErrorState, InlineAlert, PageHeader, PageSkeleton, TextField, useToast } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { emptySet, hintFor, newKey, readSet, setToDraft, type DraftExercise } from '@/features/workouts/draft'
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor'
import { type Units } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { getExerciseHistory } from '@/services/exercises.service'
import { createTemplate, deleteTemplate, getTemplate, updateTemplate } from '@/services/templates.service'
import type { SetValues, TemplateContentItem, WorkoutTemplate } from '@/types/models'

const NAME_MAX = 80
const NOTE_MAX = 500
const SETS_MAX = 100

/** Шаблон: /template/new и /template/:id */
export default function TemplateEditPage({ params }: PageProps) {
  const id = params.id
  const { data, error, loading, reload } = useAsync(() => (id ? getTemplate(id) : Promise.resolve(null)), [id])
  if (id) {
    if (loading && !data) return <PageSkeleton />
    if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
    if (!data) return <PageSkeleton />
  }
  return <TemplateForm key={id ?? 'new'} template={id ? data : null} />
}

function templateToDraft(t: WorkoutTemplate | null, units: Units): DraftExercise[] {
  return (t?.exercises ?? []).map((te) => ({
    key: newKey(),
    exercise: te.exercise,
    note: '',
    sets: te.sets.length ? te.sets.map((s) => setToDraft(s, units)) : [emptySet()],
    hint: null,
  }))
}

/**
 * Черновик → содержимое шаблона. Подходы сохраняются все, даже пустые
 * (пустой подход — «запланированный подход без значений»). null — есть неверные поля.
 */
function collect(exercises: DraftExercise[], units: Units): TemplateContentItem[] | null {
  const out: TemplateContentItem[] = []
  for (const ex of exercises) {
    if (ex.sets.length > SETS_MAX) return null
    const sets: SetValues[] = []
    for (const s of ex.sets) {
      const r = readSet(s, ex.exercise, units)
      if (r.invalid.length) return null
      sets.push(r.values)
    }
    out.push({ exercise_id: ex.exercise.id, sets })
  }
  return out
}

function TemplateForm({ template }: { template: WorkoutTemplate | null }) {
  const { units } = useWorkoutPrefs()
  const toast = useToast()
  const { openStart } = useActiveWorkout()
  const [name, setName] = useState(template?.name ?? '')
  const [note, setNote] = useState(template?.note ?? '')
  const [exercises, setExercises] = useState<DraftExercise[]>(() => templateToDraft(template, units))
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Подсказки «в прошлый раз» под названиями упражнений (подходы шаблона не меняются)
  useEffect(() => {
    const ids = [...new Set(exercises.map((e) => e.exercise.id))]
    if (!ids.length) return
    getExerciseHistory(ids, 1)
      .then((history) => {
        const byId = new Map(history.map((h) => [h.exercise_id, h]))
        setExercises((prev) => prev.map((ex) => (byId.has(ex.exercise.id) ? { ...ex, hint: hintFor(byId.get(ex.exercise.id), units, ex.exercise) } : ex)))
      })
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    const n = name.trim()
    if (!n) next.name = 'Введите название.'
    else if (n.length > NAME_MAX) next.name = `Не длиннее ${NAME_MAX} символов.`
    const content = collect(exercises, units)
    if (!content) next.form = `Проверьте подсвеченные поля: значения в допустимых пределах, подходов — не больше ${SETS_MAX}.`
    else if (!content.length) next.form = 'Добавьте хотя бы одно упражнение.'
    if (note.trim().length > NOTE_MAX) next.form = `Заметка — не длиннее ${NOTE_MAX} символов.`
    setErrors(next)
    if (Object.keys(next).length || !content) return
    setBusy(true)
    try {
      const input = { name: n, note: note.trim() || null, exercises: content }
      if (template) {
        await updateTemplate(template.id, input)
        toast.show('Шаблон сохранён')
      } else {
        await createTemplate(input)
        toast.show('Шаблон создан')
      }
      navigate('/workouts/templates', { replace: true })
    } catch (err) {
      setErrors({ form: errorMessage(err) })
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!template) return
    try {
      await deleteTemplate(template.id)
      toast.show('Шаблон удалён')
      navigate('/workouts/templates', { replace: true })
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    }
  }

  return (
    <form className="log-page" onSubmit={submit} noValidate>
      <Link to="/workouts/templates" className="back-link">
        <LuArrowLeft size={16} /> Шаблоны
      </Link>
      <PageHeader
        title={template ? 'Шаблон' : 'Новый шаблон'}
        actions={
          template && template.exercises.length > 0 ? (
            <Button size="sm" icon={<LuPlay size={16} />} onClick={() => openStart({ kind: 'template', template })}>
              Начать
            </Button>
          ) : undefined
        }
      />
      <div className="form-stack">
        <TextField label="Название" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" placeholder="например, Верх тела" />
        <TextField label="Заметка" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} hint={`Необязательно, до ${NOTE_MAX} символов`} autoComplete="off" />
      </div>

      <h2 className="history__title">Упражнения и подходы</h2>
      <p className="muted">После завершённой тренировки по шаблону подходы сделанных упражнений обновятся сами.</p>
      {exercises.length === 0 && <EmptyState compact icon={<LuPlus size={22} />} title="Пока пусто" text="Добавьте упражнения — подходы подставятся как в прошлый раз, их можно поправить." />}
      <WorkoutEditor exercises={exercises} setExercises={setExercises} units={units} showDone={false} context="template" />

      {errors.form && <InlineAlert>{errors.form}</InlineAlert>}
      <div className="entry-foot">
        {template && (
          <Button variant="ghost" icon={<LuTrash2 size={16} />} onClick={() => setDeleting(true)} disabled={busy} className="entry-foot__delete">
            Удалить
          </Button>
        )}
        <div className="entry-foot__buttons">
          <Button variant="secondary" onClick={() => navigate('/workouts/templates')} disabled={busy}>
            Отмена
          </Button>
          <Button type="submit" loading={busy}>
            Сохранить
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={deleting}
        title="Удалить шаблон?"
        text="Шаблон удалится. Тренировки, начатые по нему, останутся в истории."
        confirmLabel="Удалить"
        danger
        onConfirm={remove}
        onClose={() => setDeleting(false)}
      />
    </form>
  )
}
