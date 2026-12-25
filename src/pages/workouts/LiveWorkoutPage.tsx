import { useCallback, useEffect, useRef, useState } from 'react'
import { LuCircleAlert, LuCloud, LuCloudOff, LuDumbbell, LuFlag, LuPlay, LuRefreshCw } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { navigate } from '@/app/router'
import { Button, ConfirmDialog, EmptyState, ErrorState, InlineAlert, Modal, PageSkeleton, TextField, useToast } from '@/components/ui'
import { draftStorageKey, useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { draftToContent, exerciseFromHistory, hintFor, isUntouched, upgradeDraft, workoutToDraft, type DraftExercise } from '@/features/workouts/draft'
import { workoutTitle } from '@/features/workouts/meta'
import { RestPanel } from '@/features/workouts/RestPanel'
import { useRestTimer } from '@/features/workouts/RestTimerContext'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useElapsed } from '@/features/workouts/useElapsed'
import { WorkoutEditor } from '@/features/workouts/WorkoutEditor'
import { errorMessage } from '@/lib/errors'
import { plural } from '@/lib/format'
import { getExerciseHistory } from '@/services/exercises.service'
import { getTemplate, updateTemplatesFromWorkout } from '@/services/templates.service'
import { cancelActiveWorkout, finishWorkout, getActiveWorkout, saveWorkoutContent, updateWorkoutTitle } from '@/services/workouts.service'
import type { WorkoutDetail } from '@/types/models'

const SAVE_DELAY_MS = 1200
const RETRY_MS = 10_000
const TITLE_MAX = 80
const NOTE_MAX = 500

interface StoredDraft {
  title: string
  exercises: DraftExercise[]
  savedAt: number
}

function readStored(id: string): StoredDraft | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(id))
    if (!raw) return null
    const d = JSON.parse(raw) as StoredDraft
    return Array.isArray(d.exercises) ? d : null
  } catch {
    return null
  }
}

function writeStored(id: string, d: StoredDraft) {
  try {
    localStorage.setItem(draftStorageKey(id), JSON.stringify(d))
  } catch {
    /* память устройства переполнена — остаётся сохранение на сервер */
  }
}

export function clearStoredDraft(id: string) {
  try {
    localStorage.removeItem(draftStorageKey(id))
  } catch {
    /* ничего */
  }
}

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'none' } | { status: 'ready'; workout: WorkoutDetail }

export default function LiveWorkoutPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const { openStart } = useActiveWorkout()

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const w = await getActiveWorkout()
      setState(w ? { status: 'ready', workout: w } : { status: 'none' })
    } catch (err) {
      setState({ status: 'error', message: errorMessage(err) })
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (state.status === 'loading') return <PageSkeleton />
  if (state.status === 'error') return <ErrorState message={state.message} onRetry={() => void load()} />
  if (state.status === 'none') {
    return (
      <EmptyState
        icon={<LuDumbbell size={26} />}
        title="Сейчас нет идущей тренировки"
        text="Начните новую — таймер запустится сразу."
        action={
          <Button icon={<LuPlay size={18} />} onClick={() => openStart()}>
            Начать тренировку
          </Button>
        }
      />
    )
  }
  return <Live workout={state.workout} />
}

type SaveStatus = 'saved' | 'pending' | 'saving' | 'error'

function Live({ workout }: { workout: WorkoutDetail }) {
  const { units } = useWorkoutPrefs()
  const toast = useToast()
  const { refresh } = useActiveWorkout()
  const { settings } = useAccount()
  const { start: startRest, clear: clearRest } = useRestTimer()
  const [askRest, setAskRest] = useState(false)
  const asked = useRef(false)
  // Время отдыха ещё не выбрано — спрашиваем один раз, дальше только по кнопке «Отдых»
  const autoRest = () => {
    if (settings.rest_seconds !== null) return startRest(workout.id, settings.rest_seconds)
    if (!asked.current) setAskRest(true)
    asked.current = true
  }
  const elapsed = useElapsed(workout.started_at)

  const [initial] = useState(() => {
    const stored = readStored(workout.id)
    if (stored) return { title: stored.title, exercises: upgradeDraft(stored.exercises, workout.exercises), fromStorage: true }
    return { title: workout.title ?? '', exercises: workoutToDraft(workout.exercises, units, { keepDone: true }), fromStorage: false }
  })
  const [title, setTitle] = useState(initial.title)
  const [exercises, setExercises] = useState<DraftExercise[]>(initial.exercises)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const latest = useRef({ title, exercises })
  latest.current = { title, exercises }
  const serverTitle = useRef(workout.title ?? '')
  const inFlight = useRef(false)
  const again = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const closed = useRef(false)

  // Подсказки «в прошлый раз» и подстановка подходов для упражнений без значений
  useEffect(() => {
    const ids = [...new Set(initial.exercises.map((e) => e.exercise.id))]
    if (!ids.length) return
    getExerciseHistory(ids, 1)
      .then((history) => {
        const byId = new Map(history.map((h) => [h.exercise_id, h]))
        setExercises((prev) =>
          prev.map((ex) => {
            const last = byId.get(ex.exercise.id)
            if (!last) return ex
            const empty = ex.sets.every(isUntouched)
            if (empty && !initial.fromStorage) {
              const filled = exerciseFromHistory(ex.exercise, last, units)
              return { ...ex, hint: filled.hint, sets: filled.sets }
            }
            return { ...ex, hint: hintFor(last, units, ex.exercise) }
          }),
        )
      })
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = useCallback(async () => {
    window.clearTimeout(timer.current)
    if (closed.current) return
    if (inFlight.current) {
      again.current = true
      return
    }
    inFlight.current = true
    setStatus('saving')
    const snapshot = latest.current
    try {
      await saveWorkoutContent(workout.id, draftToContent(snapshot.exercises, units, false).items)
      const t = snapshot.title.trim()
      if (t !== serverTitle.current) {
        await updateWorkoutTitle(workout.id, t || null)
        serverTitle.current = t
      }
      setSaveError(null)
      setStatus(again.current ? 'pending' : 'saved')
    } catch (err) {
      setSaveError(errorMessage(err))
      setStatus('error')
      timer.current = window.setTimeout(() => void save(), RETRY_MS)
    } finally {
      inFlight.current = false
      if (again.current && !closed.current) {
        again.current = false
        timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS)
      }
    }
  }, [workout.id, units])

  // Любое изменение: сразу в память устройства, на сервер — с задержкой
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    writeStored(workout.id, { title, exercises, savedAt: Date.now() })
    setStatus((s) => (s === 'error' ? s : 'pending'))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS)
  }, [title, exercises, workout.id, save])

  useEffect(() => {
    const online = () => void save()
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('online', online)
      window.clearTimeout(timer.current)
    }
  }, [save])

  const afterClose = async () => {
    closed.current = true
    window.clearTimeout(timer.current)
    clearStoredDraft(workout.id)
    clearRest()
    await refresh()
  }

  const cancel = async () => {
    try {
      closed.current = true
      await cancelActiveWorkout(workout)
      await afterClose()
      toast.show(workout.planned_date ? 'Тренировка отменена и возвращена в план' : 'Тренировка отменена')
      navigate('/workouts/history', { replace: true })
    } catch (err) {
      closed.current = false
      toast.show(errorMessage(err), 'error')
    }
  }

  return (
    <div className="live">
      {/* Закреплена сверху: время тренировки видно при прокрутке упражнений */}
      <header className="live__bar">
        <span className="live__clock num" role="timer" aria-label={`Идёт ${elapsed}`}>
          {elapsed}
        </span>
        <input
          className="live__title"
          value={title}
          maxLength={TITLE_MAX}
          placeholder="Тренировка"
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Название тренировки"
        />
        <SaveIndicator status={status} />
      </header>
      {status === 'error' && saveError && (
        <InlineAlert tone="warning">
          <span>
            Не удалось сохранить на сервер: {saveError} Всё введённое хранится на этом устройстве, повторим автоматически.
          </span>{' '}
          <button type="button" className="text-btn" onClick={() => void save()}>
            <LuRefreshCw size={14} /> Повторить сейчас
          </button>
        </InlineAlert>
      )}

      {exercises.length === 0 && <EmptyState compact icon={<LuDumbbell size={24} />} title="Добавьте первое упражнение" text="Подходы заполнятся как в прошлый раз — останется поправить." />}
      <WorkoutEditor exercises={exercises} setExercises={setExercises} units={units} showDone onSetDone={settings.rest_auto_start ? autoRest : undefined} />

      <div className="live__actions">
        <Button block icon={<LuFlag size={18} />} onClick={() => setFinishing(true)}>
          Завершить
        </Button>
        <Button variant="ghost" block onClick={() => setCancelling(true)}>
          Отменить тренировку
        </Button>
      </div>

      <RestPanel workoutId={workout.id} asking={askRest} onAskingChange={setAskRest} />

      {finishing && (
        <FinishModal
          workout={workout}
          title={title}
          exercises={exercises}
          onClose={() => setFinishing(false)}
          onDone={async (templateNote) => {
            await afterClose()
            toast.show(templateNote ? `Тренировка сохранена. ${templateNote}` : 'Тренировка сохранена')
            navigate(`/workout/${workout.id}`, { replace: true })
          }}
          beforeSave={() => {
            closed.current = true
            window.clearTimeout(timer.current)
          }}
          onFail={() => {
            closed.current = false
          }}
        />
      )}
      <ConfirmDialog
        open={cancelling}
        title="Отменить тренировку?"
        text={workout.planned_date ? 'Введённые подходы будут удалены, тренировка вернётся в план.' : 'Тренировка и все введённые подходы будут удалены. Это нельзя отменить.'}
        confirmLabel="Отменить тренировку"
        danger
        onConfirm={cancel}
        onClose={() => setCancelling(false)}
      />
    </div>
  )
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'error')
    return (
      <span className="save-ind is-error" role="status">
        <LuCloudOff size={15} /> Не сохранено
      </span>
    )
  if (status === 'saved')
    return (
      <span className="save-ind" role="status">
        <LuCloud size={15} /> Сохранено
      </span>
    )
  return (
    <span className="save-ind" role="status">
      <LuCloud size={15} /> Сохраняю…
    </span>
  )
}

interface FinishProps {
  workout: WorkoutDetail
  title: string
  exercises: DraftExercise[]
  onClose: () => void
  /** templateNote — «шаблон обновлён», если шаблон запомнил тренировку */
  onDone: (templateNote?: string) => Promise<void>
  beforeSave: () => void
  onFail: () => void
}

function FinishModal({ workout, title, exercises, onClose, onDone, beforeSave, onFail }: FinishProps) {
  const { units } = useWorkoutPrefs()
  const autoMin = Math.min(600, Math.max(1, Math.round((Date.now() - new Date(workout.started_at ?? Date.now()).getTime()) / 60_000)))
  const [minutes, setMinutes] = useState(String(autoMin))
  const [note, setNote] = useState(workout.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [minError, setMinError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  // Шаблон, по которому начата тренировка, и упражнения, которых в нём нет (спросить, добавить ли)
  const [asking, setAsking] = useState<{ templateName: string; names: string[] } | null>(null)
  const { items: filled, invalid } = draftToContent(exercises, units, true)
  // В запись попадают только отмеченные подходы; упражнение без отмеченных подходов не сохраняется
  const items = filled.map((i) => ({ ...i, sets: i.sets.filter((s) => s.is_done) })).filter((i) => i.sets.length > 0)
  const setCount = items.reduce((s, i) => s + i.sets.length, 0)
  const unchecked = filled.reduce((s, i) => s + i.sets.filter((x) => !x.is_done).length, 0)
  // Защита от забытой галочки: сначала спросить про неотмеченные подходы
  const [confirmed, setConfirmed] = useState(unchecked === 0)

  const submit = async () => {
    const m = Number(minutes.replace(',', '.'))
    if (!Number.isInteger(m) || m < 1 || m > 600) {
      setMinError('Длительность — целое число минут от 1 до 600.')
      return
    }
    setMinError(null)
    if (invalid > 0) {
      setError('Есть поля с ошибками (подсвечены красным). Исправьте или очистите их.')
      return
    }
    if (!items.length) {
      setError('Нет отмеченных подходов. Отметьте сделанные подходы галочкой или отмените тренировку.')
      return
    }
    if (note.trim().length > NOTE_MAX) {
      setError(`Заметка — не длиннее ${NOTE_MAX} символов.`)
      return
    }
    setError(null)
    setBusy(true)
    beforeSave()
    try {
      await finishWorkout(workout.id, { title: title.trim() || null, duration_min: m, note: note.trim() || null }, items)
    } catch (err) {
      onFail()
      setError(errorMessage(err))
      setBusy(false)
      return
    }
    // Тренировка сохранена. Новые подходы переносятся во все шаблоны с этими упражнениями.
    // Если тренировка начата по шаблону и в ней есть новые упражнения — спросить, добавить ли их.
    const template = workout.template_id ? await getTemplate(workout.template_id).catch(() => null) : null
    if (template) {
      const inTemplate = new Set(template.exercises.map((te) => te.exercise_id))
      const newIds = new Set(items.filter((i) => !inTemplate.has(i.exercise_id)).map((i) => i.exercise_id))
      if (newIds.size) {
        const names = [...new Set(exercises.filter((ex) => newIds.has(ex.exercise.id)).map((ex) => ex.exercise.name))]
        setAsking({ templateName: template.name, names })
        setBusy(false)
        return
      }
    }
    await finishTemplates(false)
  }

  /** Обновить шаблоны (одна функция в базе — всё или ничего) и закрыть окно. Тренировка уже сохранена. */
  const finishTemplates = async (addNew: boolean) => {
    setBusy(true)
    try {
      const names = await updateTemplatesFromWorkout(workout.id, addNew)
      await onDone(names.length ? `Шаблоны обновлены: ${names.map((n) => `«${n}»`).join(', ')}` : undefined)
    } catch (err) {
      toast.show(`Шаблоны не обновлены: ${errorMessage(err)}`, 'error')
      await onDone()
    }
  }

  if (asking) {
    return (
      <Modal
        open
        onClose={busy ? () => undefined : () => void finishTemplates(false)}
        title="Добавить новые упражнения в шаблон?"
        footer={
          <>
            <Button variant="secondary" onClick={() => void finishTemplates(false)} disabled={busy}>
              Нет
            </Button>
            <Button onClick={() => void finishTemplates(true)} loading={busy}>
              Добавить
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <p>
            Тренировка сохранена. В шаблоне «{asking.templateName}» не было: {asking.names.join(', ')}.
          </p>
          <p className="muted">«Добавить» — они встанут в конец шаблона со сделанными подходами. Подходы остальных упражнений обновятся во всех шаблонах в любом случае.</p>
        </div>
      </Modal>
    )
  }

  if (!confirmed) {
    return (
      <Modal
        open
        onClose={onClose}
        title="Завершить тренировку?"
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Вернуться
            </Button>
            <Button onClick={() => setConfirmed(true)}>Завершить</Button>
          </>
        }
      >
        <div className="form-stack">
          <InlineAlert tone="warning">
            Не отмечено {unchecked} {plural(unchecked, 'подход', 'подхода', 'подходов')} — они не попадут в запись.
          </InlineAlert>
          <p className="muted">«Вернуться» — отметить сделанные подходы галочкой.</p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Завершить тренировку"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Назад
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        {error && <InlineAlert>{error}</InlineAlert>}
        <p className="muted">
          {workoutTitle(title)}: упражнений — {items.length}, подходов — {setCount}. Сохранятся только отмеченные подходы.
        </p>
        {invalid > 0 && (
          <p className="field__error">
            <LuCircleAlert size={14} /> Полей с ошибками: {invalid}
          </p>
        )}
        <TextField label="Длительность" inputMode="numeric" suffix="мин" value={minutes} onChange={(e) => setMinutes(e.target.value)} error={minError} hint="Посчитано по таймеру, можно поправить" />
        <TextField label="Заметка" value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} hint={`Необязательно, до ${NOTE_MAX} символов`} autoComplete="off" />
      </div>
    </Modal>
  )
}
