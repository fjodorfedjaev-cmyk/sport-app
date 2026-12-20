import { useState, type Dispatch, type SetStateAction } from 'react'
import { LuArrowDown, LuArrowUp, LuCheck, LuPlus, LuTrash2, LuX } from 'react-icons/lu'
import { Button, IconButton, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { UNIT_LABEL } from '@/lib/units'
import { getExerciseHistory } from '@/services/exercises.service'
import type { Exercise } from '@/types/models'
import { copySet, exerciseFromHistory, isUntouched, readSet, showsIncline, type DraftExercise, type DraftSet, type SetField } from './draft'
import { DurationInput } from './DurationInput'
import { ExercisePicker } from './ExercisePicker'
import { exerciseSubtitle, setFields, weightUnitLabel, type Units } from './meta'

// Редактор содержимого тренировки: упражнения, подходы, «+ подход», «+ упражнение».
// Используется на экране идущей тренировки, в записи прошедшей и при правке.

interface Props {
  exercises: DraftExercise[]
  setExercises: Dispatch<SetStateAction<DraftExercise[]>>
  units: Units
  /** Показывать отметку «сделано» (только для идущей тренировки) */
  showDone: boolean
  /** Подход отметили «сделано» (не вызывается, когда отметку снимают) */
  onSetDone?: () => void
  /** Где редактируем: тренировка или шаблон (текст подтверждения удаления) */
  context?: 'workout' | 'template'
}

export function WorkoutEditor({ exercises, setExercises, units, showDone, onSetDone, context = 'workout' }: Props) {
  const toast = useToast()
  const [picking, setPicking] = useState(false)

  const addExercise = async (exercise: Exercise) => {
    // Сразу добавляем с одним пустым подходом, затем подставляем «как в прошлый раз»
    const placeholder = exerciseFromHistory(exercise, undefined, units)
    setExercises((prev) => [...prev, placeholder])
    try {
      const [last] = await getExerciseHistory([exercise.id], 1)
      if (!last) return
      const filled = exerciseFromHistory(exercise, last, units)
      setExercises((prev) =>
        prev.map((ex) => {
          if (ex.key !== placeholder.key) return ex
          const untouched = ex.sets.length === 1 && isUntouched(ex.sets[0])
          return { ...ex, hint: filled.hint, sets: untouched ? filled.sets : ex.sets }
        }),
      )
    } catch (err) {
      toast.show(`Не удалось загрузить прошлый раз: ${errorMessage(err)}`, 'error')
    }
  }

  const update = (key: string, fn: (ex: DraftExercise) => DraftExercise) => setExercises((prev) => prev.map((ex) => (ex.key === key ? fn(ex) : ex)))

  const move = (index: number, dir: -1 | 1) =>
    setExercises((prev) => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  return (
    <div className="wx-list">
      {exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.key}
          ex={ex}
          index={i}
          total={exercises.length}
          units={units}
          showDone={showDone}
          onSetDone={onSetDone}
          context={context}
          onChange={(fn) => update(ex.key, fn)}
          onMove={(dir) => move(i, dir)}
          onRemove={() => setExercises((prev) => prev.filter((x) => x.key !== ex.key))}
        />
      ))}
      <Button variant="secondary" block icon={<LuPlus size={18} />} onClick={() => setPicking(true)} className="wx-add">
        Упражнение
      </Button>
      <ExercisePicker open={picking} onClose={() => setPicking(false)} onPick={(e) => void addExercise(e)} />
    </div>
  )
}

interface CardProps {
  ex: DraftExercise
  index: number
  total: number
  units: Units
  showDone: boolean
  onSetDone?: () => void
  context: 'workout' | 'template'
  onChange: (fn: (ex: DraftExercise) => DraftExercise) => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
}

function ExerciseCard({ ex, index, total, units, showDone, onSetDone, context, onChange, onMove, onRemove }: CardProps) {
  const [confirm, setConfirm] = useState(false)
  const f = setFields(ex.exercise.tracking)
  const incline = showsIncline(ex)
  const setSet = (key: string, patch: Partial<DraftSet>) => onChange((e) => ({ ...e, sets: e.sets.map((s) => (s.key === key ? { ...s, ...patch } : s)) }))

  return (
    <section className="wx" aria-label={ex.exercise.name}>
      <header className="wx__head">
        <div className="wx__title">
          <h3>{ex.exercise.name}</h3>
          <span className="wx__sub">{ex.hint ?? exerciseSubtitle(ex.exercise)}</span>
        </div>
        <div className="wx__tools">
          <IconButton label="Выше" onClick={() => onMove(-1)} disabled={index === 0}>
            <LuArrowUp size={18} />
          </IconButton>
          <IconButton label="Ниже" onClick={() => onMove(1)} disabled={index === total - 1}>
            <LuArrowDown size={18} />
          </IconButton>
          <IconButton label="Удалить упражнение" onClick={() => setConfirm(true)}>
            <LuTrash2 size={18} />
          </IconButton>
        </div>
      </header>

      {confirm && (
        <div className="wx__confirm" role="alert">
          <span>{context === 'template' ? 'Убрать упражнение из шаблона?' : 'Убрать упражнение из тренировки?'}</span>
          <div className="button-row">
            <Button size="sm" variant="secondary" onClick={() => setConfirm(false)}>
              Нет
            </Button>
            <Button size="sm" variant="danger" onClick={onRemove}>
              Убрать
            </Button>
          </div>
        </div>
      )}

      <div className="set-head" aria-hidden="true">
        <span className="set-row__n">№</span>
        {f.weight && <span className="set-head__col">{weightUnitLabel(units.weight, ex.exercise.load_per_hand)}</span>}
        {f.reps && <span className="set-head__col">{ex.exercise.reps_per_side ? 'на сторону' : 'повт.'}</span>}
        {f.duration && <span className="set-head__col set-head__col--wide">время</span>}
        {f.distance && <span className="set-head__col">{UNIT_LABEL.distance[units.distance]}</span>}
        {showDone && <span className="set-head__check" />}
        <span className="set-head__del" />
      </div>
      <ol className="set-list">
        {ex.sets.map((s, i) => (
          <SetRow
            key={s.key}
            n={i + 1}
            set={s}
            ex={ex}
            units={units}
            showDone={showDone}
            incline={incline}
            onSetDone={onSetDone}
            onChange={(patch) => setSet(s.key, patch)}
            onRemove={() => onChange((e) => ({ ...e, sets: e.sets.filter((x) => x.key !== s.key) }))}
          />
        ))}
      </ol>
      <Button variant="ghost" size="sm" icon={<LuPlus size={16} />} onClick={() => onChange((e) => ({ ...e, sets: [...e.sets, copySet(e.sets[e.sets.length - 1])] }))} className="wx__add-set">
        Подход
      </Button>
    </section>
  )
}

interface RowProps {
  n: number
  set: DraftSet
  ex: DraftExercise
  units: Units
  showDone: boolean
  /** Показывать поле «Наклон, %» */
  incline: boolean
  onSetDone?: () => void
  onChange: (patch: Partial<DraftSet>) => void
  onRemove: () => void
}

function SetRow({ n, set, ex, units, showDone, incline, onSetDone, onChange, onRemove }: RowProps) {
  const f = setFields(ex.exercise.tracking)
  const invalid = new Set<SetField>(readSet(set, ex.exercise, units).invalid)
  const cls = (field: SetField, extra = '') => `set-input${invalid.has(field) ? ' is-invalid' : ''}${extra}`
  const name = `${ex.exercise.name}, подход ${n}`
  const toggleDone = () => {
    onChange({ done: !set.done })
    if (!set.done) onSetDone?.()
  }
  // На цифровой клавиатуре iPhone нет минуса — для спуска есть кнопка «±»
  const flipIncline = () => onChange({ incline: /^[-−]/.test(set.incline) ? set.incline.slice(1) : `-${set.incline}` })
  return (
    <li className={`set-row${set.done ? ' is-done' : ''}`}>
      <span className="set-row__n num">{n}</span>
      {f.weight && (
        <input
          className={cls('weight')}
          inputMode="decimal"
          autoComplete="off"
          placeholder="свой"
          value={set.weight}
          onChange={(e) => onChange({ weight: e.target.value })}
          aria-label={`${name}: вес, ${weightUnitLabel(units.weight, ex.exercise.load_per_hand)}, пусто — свой вес`}
          aria-invalid={invalid.has('weight') || undefined}
        />
      )}
      {f.reps && (
        <input
          className={cls('reps')}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={set.reps}
          onChange={(e) => onChange({ reps: e.target.value })}
          aria-label={`${name}: повторы`}
          aria-invalid={invalid.has('reps') || undefined}
        />
      )}
      {f.duration && (
        <DurationInput
          className={cls('duration', ' set-input--wide')}
          digits={set.duration}
          onDigits={(d) => onChange({ duration: d })}
          aria-label={`${name}: время, чч:мм:сс`}
          aria-invalid={invalid.has('duration') || undefined}
        />
      )}
      {f.distance && (
        <input
          className={cls('distance')}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={set.distance}
          onChange={(e) => onChange({ distance: e.target.value })}
          aria-label={`${name}: дистанция, ${UNIT_LABEL.distance[units.distance]}`}
          aria-invalid={invalid.has('distance') || undefined}
        />
      )}
      {showDone && (
        <button type="button" className={`set-check${set.done ? ' is-on' : ''}`} aria-pressed={set.done} aria-label={`${name}: сделано`} onClick={toggleDone}>
          <LuCheck size={20} />
        </button>
      )}
      <button type="button" className="set-del" aria-label={`Удалить ${name.toLowerCase()}`} onClick={onRemove}>
        <LuX size={16} />
      </button>
      {incline && (
        <div className="set-row__extra">
          <span aria-hidden="true">Наклон, %</span>
          <input
            className={cls('incline')}
            inputMode="decimal"
            autoComplete="off"
            placeholder="—"
            value={set.incline}
            onChange={(e) => onChange({ incline: e.target.value })}
            aria-label={`${name}: наклон, %`}
            aria-invalid={invalid.has('incline') || undefined}
          />
          <button type="button" className="set-sign" aria-label={`${name}: сменить знак наклона`} onClick={flipIncline}>
            ±
          </button>
        </div>
      )}
    </li>
  )
}
