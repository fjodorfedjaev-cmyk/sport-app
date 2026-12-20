import { useState, type FormEvent } from 'react'
import { Button, InlineAlert, Segmented, SelectField, Switch, TextField, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { createExercise, updateExercise } from '@/services/exercises.service'
import type { Exercise, ExerciseKind, ExerciseTracking, MuscleGroup } from '@/types/models'
import { MUSCLE_GROUPS, TRACKING_OPTIONS } from './meta'

const NAME_MAX = 80

interface Props {
  /** Своё упражнение для правки; без него — новое */
  exercise?: Exercise | null
  onDone: (saved: Exercise) => void
  onCancel: () => void
}

/** Форма своего упражнения: название, тип, способ учёта, группа мышц. Кнопки — внутри формы. */
export function ExerciseForm({ exercise, onDone, onCancel }: Props) {
  const toast = useToast()
  const [name, setName] = useState(exercise?.name ?? '')
  const [kind, setKind] = useState<ExerciseKind>(exercise?.kind ?? 'strength')
  const [tracking, setTracking] = useState<ExerciseTracking>(exercise?.tracking ?? 'weight_reps')
  const [muscle, setMuscle] = useState<MuscleGroup>(exercise?.muscle_group ?? 'chest')
  const [incline, setIncline] = useState(exercise?.supports_incline ?? false)
  const [perHand, setPerHand] = useState(exercise?.load_per_hand ?? false)
  const [perSide, setPerSide] = useState(exercise?.reps_per_side ?? false)
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const changeKind = (k: ExerciseKind) => {
    setKind(k)
    if (!TRACKING_OPTIONS[k].some((o) => o.value === tracking)) setTracking(TRACKING_OPTIONS[k][0].value)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const trimmed = name.trim()
    if (!trimmed) return setNameError('Введите название.')
    if (trimmed.length > NAME_MAX) return setNameError(`Не длиннее ${NAME_MAX} символов.`)
    setNameError(null)
    setError(null)
    setBusy(true)
    try {
      const input = { name: trimmed, kind, tracking, muscle_group: kind === 'strength' ? muscle : null, supports_incline: kind === 'cardio' && incline,
        load_per_hand: tracking === 'weight_reps' && perHand,
        reps_per_side: (tracking === 'weight_reps' || tracking === 'reps') && perSide,
      }
      const saved = exercise ? await updateExercise(exercise.id, input) : await createExercise(input)
      toast.show(exercise ? 'Упражнение сохранено' : 'Упражнение добавлено')
      onDone(saved)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      {error && <InlineAlert>{error}</InlineAlert>}
      <TextField label="Название" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} error={nameError} autoComplete="off" autoFocus={!exercise} />
      <Segmented
        label="Тип"
        value={kind}
        onChange={changeKind}
        options={[
          { value: 'strength', label: 'Силовое' },
          { value: 'cardio', label: 'Кардио' },
        ]}
      />
      <Segmented label="Что записывать" value={tracking} onChange={setTracking} options={TRACKING_OPTIONS[kind]} />
      {kind === 'strength' && <SelectField label="Группа мышц" value={muscle} onChange={(e) => setMuscle(e.target.value as MuscleGroup)} options={MUSCLE_GROUPS} />}
      {kind === 'cardio' && (
        <div className="switch-row">
          <span>
            Есть наклон
            <span className="field__hint">У подходов появится поле «Наклон, %»</span>
          </span>
          <Switch label="Есть наклон" checked={incline} onChange={setIncline} disabled={busy} />
        </div>
      )}
      {tracking === 'weight_reps' && (
        <div className="switch-row">
          <span>
            Вес на одну руку (гантели)
            <span className="field__hint">Вес — одна гантель, подпись «кг/рука»; в тоннаже ×2</span>
          </span>
          <Switch label="Вес на одну руку (гантели)" checked={perHand} onChange={setPerHand} disabled={busy} />
        </div>
      )}
      {(tracking === 'weight_reps' || tracking === 'reps') && (
        <div className="switch-row">
          <span>
            Повторы на каждую сторону
            <span className="field__hint">Руки или ноги по очереди: повторы — на каждую</span>
          </span>
          <Switch label="Повторы на каждую сторону" checked={perSide} onChange={setPerSide} disabled={busy} />
        </div>
      )}
      <div className="button-row">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Отмена
        </Button>
        <Button type="submit" loading={busy}>
          Сохранить
        </Button>
      </div>
    </form>
  )
}
