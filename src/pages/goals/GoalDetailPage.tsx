import { useState } from 'react'
import { LuArrowLeft, LuCircleCheck, LuPencil, LuRotateCcw, LuTrash2 } from 'react-icons/lu'
import type { PageProps } from '@/app/routes'
import { Link, navigate } from '@/app/router'
import { Badge, Button, ButtonLink, ConfirmDialog, ErrorState, PageHeader, PageSkeleton, useToast } from '@/components/ui'
import { GoalProgressBar, deadlineText, goalDurationText, progressNote } from '@/features/goals/GoalCard'
import { useGoals, useGoalUnits } from '@/features/goals/GoalsContext'
import { GOAL_TYPE_META, describeTarget, formatGoalValue, goalTitle } from '@/features/goals/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { dayKey, formatDayLabel } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { completeGoal, deleteGoal, reopenGoal } from '@/services/goals.service'

export default function GoalDetailPage({ params }: PageProps) {
  const { goals, progress, error, reload } = useGoals()
  const units = useGoalUnits()
  const { timeZone } = useWorkoutPrefs()
  const toast = useToast()
  const [confirm, setConfirm] = useState<'complete' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)

  if (!goals && error) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!goals) return <PageSkeleton />
  const goal = goals.find((g) => g.id === params.id)
  if (!goal) {
    return (
      <div className="goal-form">
        <Link to="/goals/active" className="back-link">
          <LuArrowLeft size={16} /> Цели
        </Link>
        <ErrorState message="Цель не найдена. Возможно, она уже удалена." />
      </div>
    )
  }

  const active = goal.status === 'active'
  const p = progress.get(goal.id)
  const meta = GOAL_TYPE_META[goal.type]
  const deadline = deadlineText(goal.deadline, timeZone)
  const note = active ? progressNote(goal, p, units) : null
  const dayLabel = (iso: string) => formatDayLabel(dayKey(iso, timeZone), timeZone)
  const back = active ? '/goals/active' : '/goals/completed'

  const run = async (fn: () => Promise<void>, done: string, after?: () => void) => {
    setBusy(true)
    try {
      await fn()
      toast.show(done)
      setConfirm(null)
      after?.()
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="detail-page goal-detail">
      <Link to={back} className="back-link">
        <LuArrowLeft size={16} /> {active ? 'Активные цели' : 'Завершённые цели'}
      </Link>
      <PageHeader title={goalTitle(goal, units)} subtitle={`${meta.label} · ${describeTarget(goal, units)}${goal.exercise?.is_archived ? ' · упражнение в архиве' : ''}`} />

      {(goal.reached_at || !active || deadline?.passed) && (
        <div className="goal-card__badges">
          {!active && <Badge tone="accent">Завершена</Badge>}
          {active && goal.reached_at && <Badge tone="accent">Достигнута</Badge>}
          {active && deadline?.passed && <Badge tone="warning">Срок прошёл</Badge>}
        </div>
      )}

      {active && (
        <div className="goal-detail__progress">
          <GoalProgressBar pct={p?.pct ?? null} label={`Прогресс цели «${goalTitle(goal, units)}»`} />
          <div className="goal-card__row">
            <span className="muted">{note ?? (p?.pct === null || p?.pct === undefined ? 'Процент появится, когда будет стартовое значение' : 'Прогресс')}</span>
            <span className="goal-card__pct num">{p?.pct === null || p?.pct === undefined ? '' : `${p.pct}%`}</span>
          </div>
        </div>
      )}

      <div className="detail-stats">
        {active ? (
          <>
            <Stat label="Старт" value={formatGoalValue(goal, goal.type === 'frequency' ? 0 : (p?.start ?? goal.start_value), units)} />
            <Stat label="Сейчас" value={formatGoalValue(goal, p?.current ?? null, units)} />
            <Stat label="Цель" value={p ? formatGoalValue(goal, p.target, units) : '—'} />
            <Stat label="Последняя запись" value={p?.lastAt ? dayLabel(p.lastAt) : '—'} />
            <Stat label="Срок" value={goal.deadline ? `${formatDayLabel(goal.deadline, timeZone)}${deadline ? ` · ${deadline.text}` : ''}` : 'Без срока'} />
            <Stat label="Создана" value={dayLabel(goal.created_at)} />
          </>
        ) : (
          <>
            <Stat label="Итог" value={formatGoalValue(goal, goal.final_value, units)} />
            <Stat label="Старт" value={formatGoalValue(goal, goal.type === 'frequency' ? 0 : goal.start_value, units)} />
            <Stat label="Завершена" value={goal.completed_at ? dayLabel(goal.completed_at) : '—'} />
            <Stat label="Заняло" value={goalDurationText(goal, timeZone) ?? '—'} />
          </>
        )}
      </div>

      <div className="button-row button-row--start button-row--wrap">
        {active ? (
          <>
            <Button icon={<LuCircleCheck size={16} />} onClick={() => setConfirm('complete')}>
              Завершить
            </Button>
            <ButtonLink to={`/goal/${goal.id}/edit`} icon={<LuPencil size={16} />}>
              Изменить
            </ButtonLink>
          </>
        ) : (
          <Button variant="secondary" icon={<LuRotateCcw size={16} />} loading={busy} onClick={() => void run(() => reopenGoal(goal.id), 'Цель снова активна', () => navigate(`/goal/${goal.id}`, { replace: true }))}>
            Вернуть в активные
          </Button>
        )}
        <Button variant="ghost" icon={<LuTrash2 size={16} />} onClick={() => setConfirm('delete')}>
          Удалить
        </Button>
      </div>

      <ConfirmDialog
        open={confirm === 'complete'}
        title="Завершить цель?"
        text={`Цель перейдёт в завершённые${p?.current !== null && p?.current !== undefined ? ` с итогом ${formatGoalValue(goal, p.current, units)}` : ''}. Её можно будет вернуть в активные.`}
        confirmLabel="Завершить"
        onConfirm={() => run(() => completeGoal(goal.id, p?.current ?? null), 'Цель завершена')}
        onClose={() => !busy && setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title="Удалить цель?"
        text="Цель будет удалена. Это нельзя отменить. Тренировки, вес и замеры останутся."
        confirmLabel="Удалить"
        danger
        onConfirm={() => run(() => deleteGoal(goal.id), 'Цель удалена', () => navigate(back, { replace: true }))}
        onClose={() => !busy && setConfirm(null)}
      />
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
