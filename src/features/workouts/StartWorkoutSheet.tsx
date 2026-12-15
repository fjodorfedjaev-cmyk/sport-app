import { useState } from 'react'
import { LuChevronRight, LuDumbbell, LuHistory, LuLayoutTemplate, LuPlay } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { Button, ErrorState, InlineAlert, Modal, Skeleton } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage, toAppError } from '@/lib/errors'
import { plural } from '@/lib/format'
import { getTemplate, listTemplates } from '@/services/templates.service'
import { startWorkout } from '@/services/workouts.service'
import type { WorkoutContentItem, WorkoutTemplate } from '@/types/models'
import { useActiveWorkout, type StartPreset } from './ActiveWorkoutContext'
import { workoutTitle } from './meta'
import { useElapsed } from './useElapsed'

interface Props {
  open: boolean
  preset: StartPreset | null
  onClose: () => void
}

export function StartWorkoutSheet({ open, preset, onClose }: Props) {
  if (!open) return null
  return <Sheet preset={preset} onClose={onClose} />
}

/** Подходы по целям шаблона (пустые цели база не сохранит — экран подставит прошлый раз). */
export function templateContent(t: WorkoutTemplate): WorkoutContentItem[] {
  return t.exercises.map((te) => ({
    exercise_id: te.exercise_id,
    note: null,
    sets: Array.from({ length: te.target_sets }, () => ({
      reps: te.target_reps,
      weight_kg: te.target_weight_kg,
      duration_sec: te.target_duration_sec,
      distance_m: te.target_distance_m,
      incline_pct: null,
      is_done: false,
    })),
  }))
}

function Sheet({ preset, onClose }: { preset: StartPreset | null; onClose: () => void }) {
  const { active, checking, refresh } = useActiveWorkout()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async (p: StartPreset | null) => {
    setBusy(true)
    setError(null)
    try {
      let title: string | null = null
      let templateId: string | null = null
      let content: WorkoutContentItem[] = []
      let plannedId: string | null = null
      if (p?.kind === 'template') {
        title = p.template.name
        templateId = p.template.id
        content = templateContent(p.template)
      } else if (p?.kind === 'repeat') {
        title = p.workout.title
        content = p.workout.exercises.map((we) => ({ exercise_id: we.exercise_id, note: null, sets: we.sets.map((s) => ({ ...s, is_done: false })) }))
      } else if (p?.kind === 'planned') {
        plannedId = p.workout.id
        title = p.workout.title
        if (p.workout.template_id) {
          const t = await getTemplate(p.workout.template_id).catch(() => null)
          if (t) {
            templateId = t.id
            title = title ?? t.name
            content = templateContent(t)
          }
        }
      }
      await startWorkout({ title, template_id: templateId, planned_id: plannedId, content })
      await refresh()
      onClose()
      navigate('/workout/active')
    } catch (err) {
      if (toAppError(err).code === 'WORKOUT_ALREADY_ACTIVE') await refresh()
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  if (checking) {
    return (
      <Modal open onClose={onClose} title="Начать тренировку">
        <Skeleton height={56} radius={12} />
      </Modal>
    )
  }

  if (active) return <Conflict onClose={onClose} />

  if (preset) {
    const name =
      preset.kind === 'template' ? preset.template.name : workoutTitle(preset.workout.title)
    const what = preset.kind === 'template' ? 'по шаблону' : preset.kind === 'repeat' ? 'повтор' : 'из плана'
    return (
      <Modal
        open
        onClose={busy ? () => undefined : onClose}
        title="Начать тренировку?"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Отмена
            </Button>
            <Button icon={<LuPlay size={16} />} onClick={() => void start(preset)} loading={busy}>
              Начать
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {error && <InlineAlert>{error}</InlineAlert>}
          <p>
            <b>{name}</b> <span className="muted">· {what}</span>
          </p>
          <p className="muted">
            Таймер запустится сразу.{' '}
            {preset.kind === 'template' || (preset.kind === 'planned' && preset.workout.template_id)
              ? 'Подходы заполнятся по целям шаблона — их можно менять.'
              : preset.kind === 'repeat'
                ? 'Подходы заполнятся по прошлой тренировке — их можно менять.'
                : 'Упражнения добавите по ходу тренировки.'}
          </p>
        </div>
      </Modal>
    )
  }

  return <Menu busy={busy} error={error} onStart={(p) => void start(p)} onClose={onClose} />
}

function Menu({ busy, error, onStart, onClose }: { busy: boolean; error: string | null; onStart: (p: StartPreset | null) => void; onClose: () => void }) {
  const templates = useAsync(listTemplates, [])
  return (
    <Modal open onClose={busy ? () => undefined : onClose} title="Тренировка">
      <div className="form-stack">
        {error && <InlineAlert>{error}</InlineAlert>}
        <ul className="quick-add">
          <li>
            <button type="button" className="quick-add__item is-ready" onClick={() => onStart(null)} disabled={busy}>
              <span className="quick-add__icon" aria-hidden="true">
                <LuPlay size={20} />
              </span>
              <span className="quick-add__label">Начать пустую тренировку</span>
              <LuChevronRight size={18} aria-hidden="true" className="quick-add__chev" />
            </button>
          </li>
          <li>
            <button
              type="button"
              className="quick-add__item is-ready"
              onClick={() => {
                onClose()
                navigate('/workout/log')
              }}
              disabled={busy}
            >
              <span className="quick-add__icon" aria-hidden="true">
                <LuHistory size={20} />
              </span>
              <span className="quick-add__label">Записать прошедшую</span>
              <LuChevronRight size={18} aria-hidden="true" className="quick-add__chev" />
            </button>
          </li>
        </ul>

        <section>
          <h3 className="picker__title">Начать по шаблону</h3>
          {templates.loading && !templates.data && <Skeleton height={52} radius={12} />}
          {templates.error && !templates.data && <ErrorState message={templates.error} onRetry={() => void templates.reload()} />}
          {templates.data && templates.data.length === 0 && (
            <p className="muted">
              Шаблонов пока нет. Сохраните тренировку как шаблон или создайте его во вкладке «Шаблоны».
            </p>
          )}
          {templates.data && templates.data.length > 0 && (
            <ul className="quick-add">
              {templates.data.map((t) => (
                <li key={t.id}>
                  <button type="button" className="quick-add__item is-ready" onClick={() => onStart({ kind: 'template', template: t })} disabled={busy}>
                    <span className="quick-add__icon" aria-hidden="true">
                      <LuLayoutTemplate size={20} />
                    </span>
                    <span className="quick-add__label">
                      {t.name}
                      <span className="quick-add__sub">
                        {t.exercises.length} {plural(t.exercises.length, 'упражнение', 'упражнения', 'упражнений')}
                      </span>
                    </span>
                    <LuChevronRight size={18} aria-hidden="true" className="quick-add__chev" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {busy && (
          <p className="muted" role="status">
            <LuDumbbell size={14} /> Запускаем тренировку…
          </p>
        )}
      </div>
    </Modal>
  )
}

function Conflict({ onClose }: { onClose: () => void }) {
  const { active } = useActiveWorkout()
  const elapsed = useElapsed(active?.started_at ?? null)
  return (
    <Modal
      open
      onClose={onClose}
      title="Тренировка уже идёт"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
          <Button
            onClick={() => {
              onClose()
              navigate('/workout/active')
            }}
          >
            Продолжить
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <p>
          <b>{workoutTitle(active?.title)}</b> <span className="muted num">· идёт {elapsed}</span>
        </p>
        <p className="muted">Новую тренировку можно начать, когда текущая будет завершена или отменена. Откройте её, чтобы продолжить или завершить.</p>
      </div>
    </Modal>
  )
}
