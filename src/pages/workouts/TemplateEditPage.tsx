import { useState, type FormEvent } from 'react'
import { LuArrowDown, LuArrowLeft, LuArrowUp, LuPlay, LuPlus, LuTrash2 } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, navigate } from '@/app/router'
import { Button, ConfirmDialog, EmptyState, ErrorState, IconButton, InlineAlert, PageHeader, PageSkeleton, TextField, useToast } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { emptySet, newKey, readSet, setToDraft, type DraftSet, type SetField } from '@/features/workouts/draft'
import { DurationInput } from '@/features/workouts/DurationInput'
import { ExercisePicker } from '@/features/workouts/ExercisePicker'
import { exerciseSubtitle, setFields, type Units } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { UNIT_LABEL } from '@/lib/units'
import { createTemplate, deleteTemplate, getTemplate, updateTemplate } from '@/services/templates.service'
import type { Exercise, TemplateContentItem, WorkoutTemplate } from '@/types/models'

const NAME_MAX = 80
const NOTE_MAX = 500

interface DraftItem {
  key: string
  exercise: Exercise
  sets: string
  target: DraftSet
}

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

function TemplateForm({ template }: { template: WorkoutTemplate | null }) {
  const { units } = useWorkoutPrefs()
  const toast = useToast()
  const { openStart } = useActiveWorkout()
  const [name, setName] = useState(template?.name ?? '')
  const [note, setNote] = useState(template?.note ?? '')
  const [items, setItems] = useState<DraftItem[]>(() =>
    (template?.exercises ?? []).map((te) => ({
      key: newKey(),
      exercise: te.exercise,
      sets: String(te.target_sets),
      target: setToDraft({ reps: te.target_reps, weight_kg: te.target_weight_kg, duration_sec: te.target_duration_sec, distance_m: te.target_distance_m, incline_pct: null }, units),
    })),
  )
  const [picking, setPicking] = useState(false)
  const [errors, setErrors] = useState<{ name?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const update = (key: string, patch: Partial<DraftItem>) => setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const move = (index: number, dir: -1 | 1) =>
    setItems((prev) => {
      const t = index + dir
      if (t < 0 || t >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[t]] = [next[t], next[index]]
      return next
    })

  const collect = (): TemplateContentItem[] | null => {
    const out: TemplateContentItem[] = []
    for (const i of items) {
      const n = Number(i.sets)
      if (!Number.isInteger(n) || n < 1 || n > 20) return null
      const r = readSet(i.target, i.exercise, units)
      if (r.invalid.length) return null
      out.push({
        exercise_id: i.exercise.id,
        target_sets: n,
        target_reps: r.values.reps,
        target_weight_kg: r.values.weight_kg,
        target_duration_sec: r.values.duration_sec,
        target_distance_m: r.values.distance_m,
      })
    }
    return out
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    const n = name.trim()
    if (!n) next.name = 'Введите название.'
    else if (n.length > NAME_MAX) next.name = `Не длиннее ${NAME_MAX} символов.`
    const content = collect()
    if (!content) next.form = 'Проверьте подсвеченные поля: подходов — от 1 до 20, значения в допустимых пределах.'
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

      <h2 className="history__title">Упражнения и цели</h2>
      {items.length === 0 && <EmptyState compact icon={<LuPlus size={22} />} title="Пока пусто" text="Добавьте упражнения и задайте цели: подходы, повторы и вес или время и дистанцию." />}
      <div className="wx-list">
        {items.map((item, i) => (
          <TemplateItem
            key={item.key}
            item={item}
            units={units}
            first={i === 0}
            last={i === items.length - 1}
            onChange={(patch) => update(item.key, patch)}
            onMove={(dir) => move(i, dir)}
            onRemove={() => setItems((prev) => prev.filter((x) => x.key !== item.key))}
          />
        ))}
        <Button variant="secondary" block icon={<LuPlus size={18} />} onClick={() => setPicking(true)}>
          Упражнение
        </Button>
      </div>
      <ExercisePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(ex) => setItems((prev) => [...prev, { key: newKey(), exercise: ex, sets: ex.kind === 'cardio' ? '1' : '3', target: emptySet() }])}
      />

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

interface ItemProps {
  item: DraftItem
  units: Units
  first: boolean
  last: boolean
  onChange: (patch: Partial<DraftItem>) => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
}

function TemplateItem({ item, units, first, last, onChange, onMove, onRemove }: ItemProps) {
  const f = setFields(item.exercise.tracking)
  const invalid = new Set<SetField>(readSet(item.target, item.exercise, units).invalid)
  const setsN = Number(item.sets)
  const setsBad = !Number.isInteger(setsN) || setsN < 1 || setsN > 20
  const t = (patch: Partial<DraftSet>) => onChange({ target: { ...item.target, ...patch } })
  const cls = (field: SetField, extra = '') => `set-input${invalid.has(field) ? ' is-invalid' : ''}${extra}`
  const name = item.exercise.name
  return (
    <section className="wx" aria-label={name}>
      <header className="wx__head">
        <div className="wx__title">
          <h3>{name}</h3>
          <span className="wx__sub">{exerciseSubtitle(item.exercise)}</span>
        </div>
        <div className="wx__tools">
          <IconButton label="Выше" onClick={() => onMove(-1)} disabled={first}>
            <LuArrowUp size={18} />
          </IconButton>
          <IconButton label="Ниже" onClick={() => onMove(1)} disabled={last}>
            <LuArrowDown size={18} />
          </IconButton>
          <IconButton label="Убрать упражнение" onClick={onRemove}>
            <LuTrash2 size={18} />
          </IconButton>
        </div>
      </header>
      <div className="set-head" aria-hidden="true">
        <span className="set-head__col">подходов</span>
        {f.weight && <span className="set-head__col">{UNIT_LABEL.weight[units.weight]}</span>}
        {f.reps && <span className="set-head__col">повт.</span>}
        {f.duration && <span className="set-head__col set-head__col--wide">время</span>}
        {f.distance && <span className="set-head__col">{UNIT_LABEL.distance[units.distance]}</span>}
      </div>
      <div className="set-row">
        <input className={`set-input${setsBad ? ' is-invalid' : ''}`} inputMode="numeric" value={item.sets} onChange={(e) => onChange({ sets: e.target.value })} aria-label={`${name}: число подходов`} />
        {f.weight && <input className={cls('weight')} inputMode="decimal" placeholder="—" value={item.target.weight} onChange={(e) => t({ weight: e.target.value })} aria-label={`${name}: вес`} />}
        {f.reps && <input className={cls('reps')} inputMode="numeric" placeholder="—" value={item.target.reps} onChange={(e) => t({ reps: e.target.value })} aria-label={`${name}: повторы`} />}
        {f.duration && <DurationInput className={cls('duration', ' set-input--wide')} digits={item.target.duration} onDigits={(d) => t({ duration: d })} aria-label={`${name}: время`} />}
        {f.distance && <input className={cls('distance')} inputMode="decimal" placeholder="—" value={item.target.distance} onChange={(e) => t({ distance: e.target.value })} aria-label={`${name}: дистанция`} />}
      </div>
    </section>
  )
}
