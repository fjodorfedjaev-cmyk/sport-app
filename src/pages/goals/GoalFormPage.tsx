import { useMemo, useState, type FormEvent } from 'react'
import { LuArrowLeft, LuChevronRight, LuDumbbell } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, navigate } from '@/app/router'
import { Button, ErrorState, InlineAlert, PageHeader, PageSkeleton, SelectField, Skeleton, TextField, useToast } from '@/components/ui'
import { MEASUREMENT_FIELDS } from '@/features/body/measurementFields'
import { useGoalUnits } from '@/features/goals/GoalsContext'
import {
  GOAL_TYPES,
  GOAL_TYPE_META,
  autoTitle,
  exerciseFitsGoal,
  formatGoalValue,
  fromDisplayNumber,
  measurementDef,
  targetSuffix,
  toDisplayNumber,
  type GoalUnits,
} from '@/features/goals/meta'
import { computeProgress, frequencyStats, FREQUENCY_LOOKBACK_WEEKS } from '@/features/goals/progress'
import { DurationInput, digitsToSeconds, secondsToDigits } from '@/features/workouts/DurationInput'
import { ExercisePicker } from '@/features/workouts/ExercisePicker'
import { formatDistance } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { dayKeyFromNumber, dayNumber, dayStartIso, todayKey } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatNumber, parseDecimal, plural } from '@/lib/format'
import { createGoal, getGoal, getGoalValues, listCompletedWorkoutStarts, updateGoal } from '@/services/goals.service'
import type { Exercise, Goal, GoalType, MeasurementField } from '@/types/models'

const TITLE_MAX = 80

/** /goal/new — шаг 1: вид, шаг 2: поля. /goal/:id/edit — сразу поля (вид не меняется). */
export default function GoalFormPage({ params }: PageProps) {
  const id = params.id
  const { data, error, loading, reload } = useAsync(() => (id ? getGoal(id) : Promise.resolve(null)), [id])
  if (id) {
    if (loading && !data) return <PageSkeleton />
    if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
    if (!data) return <PageSkeleton />
    return <FieldsStep key={data.id} type={data.type} goal={data} />
  }
  return <NewGoal />
}

function NewGoal() {
  const [type, setType] = useState<GoalType | null>(null)
  if (!type) return <TypeStep onPick={setType} />
  return <FieldsStep key={type} type={type} goal={null} onChangeType={() => setType(null)} />
}

function TypeStep({ onPick }: { onPick: (t: GoalType) => void }) {
  return (
    <div className="goal-form">
      <Link to="/goals/active" className="back-link">
        <LuArrowLeft size={16} /> Цели
      </Link>
      <PageHeader title="Новая цель" subtitle="Шаг 1 из 2: что хотите достичь?" />
      <ul className="goal-types">
        {GOAL_TYPES.map((t) => (
          <li key={t.type}>
            <button type="button" className="goal-type" onClick={() => onPick(t.type)}>
              <span className="goal-type__icon" aria-hidden="true">
                <t.icon size={22} />
              </span>
              <span className="goal-type__text">
                <span className="goal-type__label">{t.label}</span>
                <span className="goal-type__hint">{t.text}</span>
              </span>
              <LuChevronRight size={18} aria-hidden="true" className="goal-type__chev" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

type PickedExercise = Pick<Exercise, 'id' | 'name' | 'tracking' | 'load_per_hand' | 'reps_per_side'>

interface Draft {
  exercise: PickedExercise | null
  field: MeasurementField
  targetMetric: number | null
  reps: number | null
  durationSec: number | null
  weeks: number | null
}

/** Текущее значение по записям пользователя для черновика цели. */
async function loadCurrent(type: GoalType, d: Draft, timeZone: string, weekStartsOn: 0 | 1) {
  const fake = {
    id: 'draft',
    type,
    title: '',
    exercise_id: d.exercise?.id ?? null,
    measurement_field: type === 'measurement' ? d.field : null,
    target_value: d.targetMetric ?? 1,
    target_reps: type === 'exercise_weight' ? d.reps : null,
    target_duration_sec: type === 'cardio' ? d.durationSec : null,
    target_weeks: type === 'frequency' ? (d.weeks ?? 1) : null,
    start_value: null,
    deadline: null,
    status: 'active' as const,
    reached_at: null,
    reach_prompt_answered: false,
    completed_at: null,
    final_value: null,
    created_at: new Date().toISOString(),
    // Для подписей «кг/рука» и «на каждую сторону»
    exercise: d.exercise ? { ...d.exercise, kind: 'strength' as const, is_archived: false } : null,
  } satisfies Goal
  if (type === 'frequency') {
    const since = dayStartIso(dayKeyFromNumber(dayNumber(todayKey(timeZone)) - FREQUENCY_LOOKBACK_WEEKS * 7), timeZone)
    const starts = await listCompletedWorkoutStarts(since)
    const freq = frequencyStats(starts, d.targetMetric ?? 1, timeZone, weekStartsOn)
    return { goal: fake, value: undefined, freq, progress: computeProgress(fake, undefined, freq) }
  }
  if (type !== 'body_weight' && type !== 'measurement' && !d.exercise) return null
  if (type === 'cardio' && d.durationSec !== null && d.targetMetric === null) return null
  const values = await getGoalValues([
    {
      key: 'draft',
      type,
      exercise_id: fake.exercise_id,
      measurement_field: fake.measurement_field,
      target_reps: fake.target_reps,
      target_value: d.targetMetric,
      timed: type === 'cardio' && d.durationSec !== null,
    },
  ])
  const value = values.get('draft')
  return { goal: fake, value, freq: undefined, progress: computeProgress(fake, value) }
}

function rangeFor(type: GoalType, field: MeasurementField): [number, number] {
  switch (type) {
    case 'body_weight':
      return [20, 400]
    case 'exercise_weight':
      return [0.5, 1000]
    case 'exercise_reps':
      return [1, 10000]
    case 'cardio':
      return [10, 1000000]
    case 'frequency':
      return [1, 14]
    case 'measurement': {
      const def = measurementDef(field)
      return [def.min, def.max]
    }
  }
}

const intOrNull = (s: string) => {
  const t = s.trim()
  if (!t) return null
  return /^\d+$/.test(t) ? Number(t) : NaN
}

const toStr = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))

function FieldsStep({ type, goal, onChangeType }: { type: GoalType; goal: Goal | null; onChangeType?: () => void }) {
  const units = useGoalUnits()
  const { timeZone, weekStartsOn } = useWorkoutPrefs()
  const toast = useToast()
  const meta = GOAL_TYPE_META[type]
  const editing = goal !== null

  const [initial] = useState(() => ({
    target: goal ? toStr(toDisplayNumber(type, goal.target_value, units, goal.measurement_field)) : '',
    reps: toStr(goal?.target_reps),
    duration: secondsToDigits(goal?.target_duration_sec),
    weeks: goal ? toStr(goal.target_weeks) : '4',
    deadline: goal?.deadline ?? '',
  }))
  const [exercise, setExercise] = useState<PickedExercise | null>(goal?.exercise ?? null)
  const [field, setField] = useState<MeasurementField>(goal?.measurement_field ?? 'waist_cm')
  const [target, setTarget] = useState(initial.target)
  const [reps, setReps] = useState(initial.reps)
  const [duration, setDuration] = useState(initial.duration)
  const [weeks, setWeeks] = useState(initial.weeks)
  const [deadline, setDeadline] = useState(initial.deadline)
  const [picking, setPicking] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  // Разобранные значения (метрические). Неизменённое поле при правке берём из базы как есть.
  const draft: Draft = useMemo(() => {
    const t = parseDecimal(target)
    const targetMetric =
      goal && target === initial.target ? goal.target_value : t === null || !Number.isFinite(t) ? null : fromDisplayNumber(type, t, units, field)
    const r = intOrNull(reps)
    const w = intOrNull(weeks)
    return {
      exercise,
      field,
      targetMetric,
      reps: type === 'exercise_weight' && r !== null && !Number.isNaN(r) && r > 0 ? r : null,
      durationSec: type === 'cardio' ? (goal && duration === initial.duration ? goal.target_duration_sec : digitsToSeconds(duration)) : null,
      weeks: type === 'frequency' && w !== null && !Number.isNaN(w) ? w : null,
    }
  }, [target, reps, weeks, duration, exercise, field, type, units, goal, initial])

  const goalShape = {
    type,
    target_value: draft.targetMetric ?? 0,
    target_reps: draft.reps,
    target_duration_sec: draft.durationSec,
    target_weeks: draft.weeks,
    measurement_field: type === 'measurement' ? field : null,
  }
  const suggested = draft.targetMetric !== null ? autoTitle(goalShape, exercise, units) : ''
  // Своё название — только если его ввели вручную; иначе title = null и оно собирается на лету
  const [title, setTitle] = useState(goal?.title ?? '')
  const [titleTouched, setTitleTouched] = useState(goal ? goal.title !== null : false)
  const shownTitle = titleTouched ? title : suggested

  const preview = useAsync(
    () => loadCurrent(type, draft, timeZone, weekStartsOn),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, draft.exercise?.id, draft.field, draft.reps, draft.durationSec === null, type === 'cardio' && draft.durationSec !== null ? draft.targetMetric : 0, type === 'frequency' ? draft.targetMetric : 0, timeZone, weekStartsOn],
  )

  const needsExercise = type === 'exercise_weight' || type === 'exercise_reps' || type === 'cardio'
  const decimalInput = type === 'body_weight' || type === 'exercise_weight' || type === 'cardio' || type === 'measurement'
  const [minV, maxV] = rangeFor(type, field)
  const rangeHint = (v: number) => formatNumber(toDisplayNumber(type, v, units, field), 2)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (needsExercise && !exercise) next.exercise = 'Выберите упражнение.'
    const v = draft.targetMetric
    const wholeOnly = type === 'exercise_reps' || type === 'frequency'
    if (v === null) next.target = 'Укажите цель.'
    else if (v < minV || v > maxV || (wholeOnly && !Number.isInteger(v))) {
      next.target = `${wholeOnly ? 'Целое число' : 'Число'} от ${rangeHint(minV)} до ${rangeHint(maxV)} ${targetSuffix(type, units, field, exercise)}.`
    }
    if (type === 'exercise_weight' && reps.trim()) {
      const r = intOrNull(reps)
      if (r === null || Number.isNaN(r) || r < 1 || r > 1000) next.reps = 'Целое число повторов от 1 до 1000 или пусто.'
    }
    if (type === 'cardio' && editing && goal?.target_duration_sec && !draft.durationSec) next.duration = 'Укажите время: у этой цели оно обязательно.'
    if (type === 'cardio' && draft.durationSec !== null && (draft.durationSec < 1 || draft.durationSec > 360000)) next.duration = 'Время до 99:59:59.'
    if (type === 'frequency') {
      const w = intOrNull(weeks)
      if (w === null || Number.isNaN(w) || w < 1 || w > 52) next.weeks = 'Целое число недель от 1 до 52.'
    }
    if (deadline) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < '2000-01-01' || deadline > '2200-12-31') next.deadline = 'Некорректная дата.'
      else if (deadline !== initial.deadline && dayNumber(deadline) < dayNumber(todayKey(timeZone))) next.deadline = 'Срок не может быть в прошлом.'
    }
    const finalTitle = shownTitle.trim()
    if (!finalTitle || finalTitle.length > TITLE_MAX) next.title = `Название — от 1 до ${TITLE_MAX} символов.`
    setErrors(next)
    if (Object.keys(next).length || v === null) return
    const ownTitle = titleTouched && finalTitle !== suggested ? finalTitle : null

    setBusy(true)
    try {
      // Текущее значение на момент сохранения — оно станет стартом
      const fresh = await loadCurrent(type, draft, timeZone, weekStartsOn).catch(() => null)
      const current = type === 'frequency' ? 0 : (fresh?.progress.current ?? null)
      if (!goal) {
        const created = await createGoal({
          type,
          title: ownTitle,
          exercise_id: needsExercise ? (exercise?.id ?? null) : null,
          measurement_field: type === 'measurement' ? field : null,
          target_value: v,
          target_reps: draft.reps,
          target_duration_sec: draft.durationSec,
          target_weeks: type === 'frequency' ? draft.weeks : null,
          start_value: current,
          deadline: deadline || null,
        })
        toast.show('Цель создана')
        navigate(`/goal/${created.id}`, { replace: true })
      } else {
        const targetChanged =
          v !== goal.target_value || draft.reps !== goal.target_reps || draft.durationSec !== goal.target_duration_sec || (type === 'frequency' && draft.weeks !== goal.target_weeks)
        // Если поменялось само правило подсчёта (повторы, дистанция для времени) — старт пересчитываем
        const metricChanged = (type === 'exercise_weight' && draft.reps !== goal.target_reps) || (type === 'cardio' && goal.target_duration_sec !== null && v !== goal.target_value)
        await updateGoal(
          goal.id,
          {
            title: ownTitle,
            target_value: v,
            target_reps: draft.reps,
            target_duration_sec: draft.durationSec,
            target_weeks: type === 'frequency' ? draft.weeks : null,
            deadline: deadline || null,
            ...(metricChanged ? { start_value: current } : {}),
          },
          targetChanged,
        )
        toast.show('Цель обновлена')
        navigate(`/goal/${goal.id}`, { replace: true })
      }
    } catch (err) {
      setErrors({ form: errorMessage(err) })
      setBusy(false)
    }
  }

  const back = goal ? `/goal/${goal.id}` : '/goals/active'

  return (
    <form className="goal-form" onSubmit={submit} noValidate>
      <Link to={back} className="back-link">
        <LuArrowLeft size={16} /> {goal ? 'Назад' : 'Цели'}
      </Link>
      <PageHeader title={editing ? 'Изменить цель' : 'Новая цель'} subtitle={editing ? meta.label : `Шаг 2 из 2: ${meta.label.toLowerCase()}`} />
      {!editing && onChangeType && (
        <button type="button" className="text-btn goal-form__change" onClick={onChangeType}>
          Выбрать другой вид цели
        </button>
      )}

      <div className="form-stack">
        {needsExercise && (
          <div className="field">
            <span className="field__label">Упражнение</span>
            {editing ? (
              <div className="goal-exercise is-static">
                <LuDumbbell size={18} aria-hidden="true" />
                <span>{goal?.exercise?.name ?? 'Упражнение'}</span>
              </div>
            ) : (
              <button type="button" className={`goal-exercise${errors.exercise ? ' is-invalid' : ''}`} onClick={() => setPicking(true)}>
                <LuDumbbell size={18} aria-hidden="true" />
                <span>{exercise ? exercise.name : 'Выбрать упражнение'}</span>
                <LuChevronRight size={18} aria-hidden="true" className="goal-exercise__chev" />
              </button>
            )}
            {errors.exercise && <span className="field__error">{errors.exercise}</span>}
          </div>
        )}

        {type === 'measurement' &&
          (editing ? (
            <TextField label="Замер" value={measurementDef(field).label} readOnly disabled />
          ) : (
            <SelectField
              label="Замер"
              value={field}
              onChange={(e) => setField(e.target.value as MeasurementField)}
              options={MEASUREMENT_FIELDS.map((f) => ({ value: f.key, label: f.label }))}
            />
          ))}

        <TextField
          label={targetLabel(type)}
          inputMode={decimalInput ? 'decimal' : 'numeric'}
          suffix={targetSuffix(type, units, field, exercise)}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          error={errors.target}
          autoComplete="off"
        />

        {type === 'exercise_weight' && (
          <TextField
            label="На сколько повторов"
            inputMode="numeric"
            suffix="повт."
            value={reps}
            onChange={(e) => setReps(e.target.value)}
            error={errors.reps}
            hint="Необязательно. Пусто — засчитывается любой подход от 1 повтора."
            autoComplete="off"
          />
        )}

        {type === 'cardio' && (!editing || goal?.target_duration_sec !== null) && (
          <div className="field">
            <label className="field__label" htmlFor="goal-duration">
              Быстрее чем
            </label>
            <DurationInput id="goal-duration" className="input" digits={duration} onDigits={setDuration} aria-invalid={!!errors.duration || undefined} />
            {errors.duration ? (
              <span className="field__error">{errors.duration}</span>
            ) : (
              <span className="field__hint">{editing ? 'Время на дистанции, чч:мм:сс.' : 'Необязательно. Пусто — цель на дистанцию за один подход.'}</span>
            )}
          </div>
        )}

        {type === 'frequency' && (
          <TextField
            label="Сколько недель подряд"
            inputMode="numeric"
            suffix={plural(Number(weeks) || 0, 'неделя', 'недели', 'недель')}
            value={weeks}
            onChange={(e) => setWeeks(e.target.value)}
            error={errors.weeks}
            autoComplete="off"
          />
        )}

        <Preview type={type} draft={draft} units={units} state={preview} startValue={goal?.start_value ?? null} />

        <TextField
          label="Срок"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          error={errors.deadline}
          hint="Необязательно. Когда срок пройдёт, цель останется активной."
        />

        <TextField
          label="Название"
          value={shownTitle}
          maxLength={TITLE_MAX}
          placeholder={meta.label}
          onChange={(e) => {
            setTitle(e.target.value)
            setTitleTouched(true)
          }}
          error={errors.title}
          hint={titleTouched ? undefined : 'Составляется само, можно изменить.'}
          autoComplete="off"
        />
      </div>

      {errors.form && <InlineAlert>{errors.form}</InlineAlert>}
      <div className="button-row">
        <Button variant="secondary" onClick={() => navigate(back)} disabled={busy}>
          Отмена
        </Button>
        <Button type="submit" loading={busy}>
          {editing ? 'Сохранить' : 'Создать цель'}
        </Button>
      </div>

      <ExercisePicker open={picking} onClose={() => setPicking(false)} onPick={(e) => setExercise(e)} title="Упражнение для цели" accept={(e) => exerciseFitsGoal(type, e)} />
    </form>
  )
}

function targetLabel(type: GoalType): string {
  switch (type) {
    case 'body_weight':
      return 'Целевой вес'
    case 'exercise_weight':
      return 'Рабочий вес'
    case 'exercise_reps':
      return 'Повторов за подход'
    case 'cardio':
      return 'Дистанция'
    case 'frequency':
      return 'Тренировок в неделю'
    case 'measurement':
      return 'Цель'
  }
}

interface PreviewState {
  data: Awaited<ReturnType<typeof loadCurrent>> | null
  loading: boolean
  error: string | null
}

function Preview({ type, draft, units, state, startValue }: { type: GoalType; draft: Draft; units: GoalUnits; state: PreviewState; startValue: number | null }) {
  const { data, loading, error } = state
  if ((type === 'exercise_weight' || type === 'exercise_reps' || type === 'cardio') && !draft.exercise) return null
  if (loading && !data) return <Skeleton height={44} radius={12} />
  if (error) return <p className="muted goal-now">Не удалось узнать текущее значение.</p>
  if (!data) return null
  // Значение загружается не на каждое нажатие клавиши, а «достигнута ли цель» считаем по цели, введённой сейчас
  const goal: Goal = { ...data.goal, target_value: draft.targetMetric ?? data.goal.target_value, target_reps: type === 'exercise_weight' ? draft.reps : null, start_value: type === 'frequency' ? null : startValue }
  const progress = computeProgress(goal, data.value, data.freq)
  if (type === 'frequency') {
    return (
      <p className="goal-now">
        На этой неделе: <b className="num">{progress.week?.done ?? 0}</b>. Недель подряд с нормой: <b className="num">{progress.current ?? 0}</b>
      </p>
    )
  }
  if (progress.current === null) {
    const text =
      type === 'cardio' && draft.durationSec !== null && draft.targetMetric !== null
        ? `Ещё не было дистанции ${formatDistance(draft.targetMetric, units.distance)}. Старт запишется после первой такой тренировки.`
        : 'Записей пока нет. Старт запишется с первой подходящей записи.'
    return <p className="muted goal-now">{text}</p>
  }
  return (
    <p className="goal-now">
      Сейчас: <b className="num">{formatGoalValue(goal, progress.current, units)}</b>
      {draft.targetMetric !== null && progress.reached && <span className="goal-now__reached"> — цель уже достигнута по вашим записям</span>}
    </p>
  )
}
