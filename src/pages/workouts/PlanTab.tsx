import { useId, useMemo, useState, type FormEvent } from 'react'
import { LuCalendarPlus, LuCheck, LuChevronLeft, LuChevronRight, LuPlay, LuPlus } from 'react-icons/lu'
import { Link } from '@/app/router'
import { Badge, Button, ErrorState, IconButton, InlineAlert, Modal, SelectField, Skeleton, TextField, useToast } from '@/components/ui'
import { EntryFormFooter } from '@/features/body/EntryFormParts'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { workoutTitle } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { workoutMeta } from '@/features/workouts/WorkoutRow'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, dayKeyFromNumber, dayNumber, dayStartIso, formatDayShort, formatTime, formatWeekdayShort, startOfWeekKey, todayKey } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { listTemplates } from '@/services/templates.service'
import { deleteWorkout, listWorkoutsForPlan, planWorkout, updatePlannedWorkout } from '@/services/workouts.service'
import type { Workout, WorkoutSummary } from '@/types/models'

export default function PlanTab() {
  const { units, timeZone, hour12, weekStartsOn } = useWorkoutPrefs()
  const { openStart } = useActiveWorkout()
  const today = todayKey(timeZone)
  const [offset, setOffset] = useState(0)
  const startKey = dayKeyFromNumber(dayNumber(startOfWeekKey(today, weekStartsOn)) + offset * 7)
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => dayKeyFromNumber(dayNumber(startKey) + i)), [startKey])
  const endKey = days[6]
  const nextKey = dayKeyFromNumber(dayNumber(endKey) + 1)

  const { data, error, loading, reload } = useAsync(
    () => listWorkoutsForPlan(startKey, endKey, dayStartIso(startKey, timeZone), dayStartIso(nextKey, timeZone)),
    [startKey, timeZone],
  )
  useDataChange('workouts', () => void reload())
  const [form, setForm] = useState<{ open: boolean; date: string; workout: Workout | null }>({ open: false, date: today, workout: null })

  const byDay = useMemo(() => {
    const map = new Map<string, WorkoutSummary[]>()
    for (const w of data ?? []) {
      const key = w.status === 'planned' ? w.planned_date! : dayKey(w.started_at!, timeZone)
      const list = map.get(key)
      if (list) list.push(w)
      else map.set(key, [w])
    }
    return map
  }, [data, timeZone])

  const rangeLabel = `${formatDayShort(startKey)} – ${formatDayShort(endKey)}`

  return (
    <div className="workouts-tab">
      <div className="week-nav">
        <IconButton label="Предыдущая неделя" variant="secondary" onClick={() => setOffset((o) => o - 1)}>
          <LuChevronLeft size={20} />
        </IconButton>
        <div className="week-nav__label">
          <span className="num">{rangeLabel}</span>
          {offset !== 0 && (
            <button type="button" className="text-btn" onClick={() => setOffset(0)}>
              К текущей неделе
            </button>
          )}
        </div>
        <IconButton label="Следующая неделя" variant="secondary" onClick={() => setOffset((o) => o + 1)}>
          <LuChevronRight size={20} />
        </IconButton>
      </div>
      <Button icon={<LuCalendarPlus size={18} />} onClick={() => setForm({ open: true, date: today >= startKey && today <= endKey ? today : startKey, workout: null })}>
        Запланировать
      </Button>

      {loading && !data && (
        <div className="form-stack" aria-busy="true" aria-label="Загрузка">
          {days.map((d) => (
            <Skeleton key={d} height={56} radius={14} />
          ))}
        </div>
      )}
      {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
      {data && (
        <ol className="plan-days">
          {days.map((key) => {
            const items = byDay.get(key) ?? []
            const isToday = key === today
            return (
              <li key={key} className={`plan-day${isToday ? ' is-today' : ''}`}>
                <div className="plan-day__head">
                  <span className="plan-day__label">
                    {formatWeekdayShort(key)} {isToday && <Badge tone="accent">сегодня</Badge>}
                  </span>
                  <IconButton label={`Запланировать на ${formatWeekdayShort(key)}`} onClick={() => setForm({ open: true, date: key, workout: null })}>
                    <LuPlus size={18} />
                  </IconButton>
                </div>
                {items.length === 0 ? (
                  <p className="plan-day__empty">Отдых</p>
                ) : (
                  <ul className="plan-day__list">
                    {items.map((w) => (
                      <li key={w.id}>
                        {w.status === 'planned' ? (
                          <div className="plan-item">
                            <button type="button" className="plan-item__main" onClick={() => setForm({ open: true, date: key, workout: w })}>
                              <span className="plan-item__title">{workoutTitle(w.title)}</span>
                              {key < today ? <Badge tone="warning">пропущена</Badge> : <Badge>запланирована</Badge>}
                            </button>
                            <Button size="sm" icon={<LuPlay size={14} />} onClick={() => openStart({ kind: 'planned', workout: w })}>
                              Начать
                            </Button>
                          </div>
                        ) : (
                          <Link to={w.status === 'in_progress' ? '/workout/active' : `/workout/${w.id}`} className="plan-item plan-item--done">
                            <span className="plan-item__main">
                              <span className="plan-item__title">
                                {w.status === 'completed' && <LuCheck size={16} className="plan-item__check" aria-hidden="true" />}
                                {workoutTitle(w.title)}
                              </span>
                              <span className="plan-item__meta num">
                                {w.status === 'in_progress' ? 'идёт сейчас' : `${formatTime(w.started_at!, timeZone, hour12)} · ${workoutMeta(w, units)}`}
                              </span>
                            </span>
                            <LuChevronRight size={18} aria-hidden="true" />
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {form.open && <PlanModal date={form.date} workout={form.workout} onClose={() => setForm((f) => ({ ...f, open: false }))} />}
    </div>
  )
}

function PlanModal({ date, workout, onClose }: { date: string; workout: Workout | null; onClose: () => void }) {
  const toast = useToast()
  const formId = useId()
  const templates = useAsync(listTemplates, [])
  const [day, setDay] = useState(workout?.planned_date ?? date)
  const [templateId, setTemplateId] = useState(workout?.template_id ?? '')
  const [title, setTitle] = useState(workout?.title ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2000-01-01' || day > '2100-12-31') return setError('Укажите дату.')
    const template = templates.data?.find((t) => t.id === templateId) ?? null
    const t = title.trim() || template?.name || ''
    if (!t) return setError('Выберите шаблон или напишите название.')
    if (t.length > 80) return setError('Название — не длиннее 80 символов.')
    setError(null)
    setBusy(true)
    try {
      const input = { planned_date: day, title: t, template_id: template?.id ?? null }
      if (workout) await updatePlannedWorkout(workout.id, input)
      else await planWorkout(input)
      toast.show(workout ? 'План обновлён' : 'Тренировка запланирована')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!workout) return
    try {
      await deleteWorkout(workout.id)
      toast.show('Удалено из плана')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const options = [{ value: '', label: 'Без шаблона' }, ...(templates.data ?? []).map((t) => ({ value: t.id, label: t.name }))]

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={workout ? 'Запланированная тренировка' : 'Запланировать'}
      footer={<EntryFormFooter formId={formId} busy={busy} canDelete={!!workout} onCancel={onClose} onDelete={remove} />}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        {error && <InlineAlert>{error}</InlineAlert>}
        <TextField label="Дата" type="date" value={day} onChange={(e) => setDay(e.target.value)} min="2000-01-01" max="2100-12-31" />
        <SelectField label="Шаблон" value={templateId} onChange={(e) => setTemplateId(e.target.value)} options={options} disabled={templates.loading && !templates.data} hint={templates.error ? 'Не удалось загрузить шаблоны' : undefined} />
        <TextField label="Название" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={templates.data?.find((t) => t.id === templateId)?.name ?? 'например, Ноги'} hint="Если пусто — возьмём название шаблона" autoComplete="off" />
      </form>
    </Modal>
  )
}
