import { useState } from 'react'
import { LuDownload, LuTrash2 } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, Card, InlineAlert, Modal, TextField, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import { deleteMyAccount } from '@/services/account.service'
import { removeAvatar } from '@/services/avatar.service'
import { listMeasurements } from '@/services/measurements.service'
import { listWeights } from '@/services/weight.service'
import { listExercises } from '@/services/exercises.service'
import { listFavorites } from '@/services/favorites.service'
import { listTemplates } from '@/services/templates.service'
import { listCompletedWorkouts, listPlannedWorkouts } from '@/services/workouts.service'
import { listGoals } from '@/services/goals.service'
import { goalTitle } from '@/features/goals/meta'

const CONFIRM_WORD = 'УДАЛИТЬ'

export function DataSection() {
  const { email, profile, settings, access, signOut } = useAccount()
  const units = { weight: settings.weight_unit, distance: settings.distance_unit, length: settings.length_unit }
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [exporting, setExporting] = useState(false)

  const exportData = async () => {
    setExporting(true)
    let weights, measurements, workouts, planned, templates, exercises, goals, favorites
    try {
      ;[weights, measurements, workouts, planned, templates, exercises, goals, favorites] = await Promise.all([
        listWeights(),
        listMeasurements(),
        listCompletedWorkouts(),
        listPlannedWorkouts(),
        listTemplates(),
        listExercises(),
        listGoals(),
        listFavorites(),
      ])
    } catch (err) {
      toast.show(errorMessage(err), 'error')
      setExporting(false)
      return
    }
    setExporting(false)
    const payload = {
      exported_at: new Date().toISOString(),
      app: 'Ур. Бога',
      units_note: 'Вес — в килограммах, замеры — в сантиметрах, жир — в процентах, дистанция — в метрах, длительность подходов — в секундах, наклон (incline_pct) — в процентах, длительность тренировки — в минутах, время — в UTC. Цели: target_value в единицах вида (кг, повторы, метры, тренировок в неделю, см или %), для кардио со временем start_value и final_value — секунды, для регулярности — недели подряд.',
      account: { email, role: access?.role },
      profile: { ...profile, avatar_path: undefined },
      settings,
      weight_entries: weights,
      body_measurements: measurements,
      workouts: workouts.map((w) => ({
        ...w,
        exercises: w.exercises.map((we) => ({ exercise: we.exercise.name, exercise_id: we.exercise_id, note: we.note, sets: we.sets })),
      })),
      planned_workouts: planned.map(({ id, title, planned_date, template_id, note }) => ({ id, title, planned_date, template_id, note })),
      workout_templates: templates.map((t) => ({
        ...t,
        exercises: t.exercises.map(({ exercise, ...rest }) => ({ ...rest, exercise: exercise.name })),
      })),
      favorite_exercises: favorites.map((f) => ({ exercise_id: f.exercise_id, exercise: exercises.find((e) => e.id === f.exercise_id)?.name ?? null, added_at: f.created_at })),
      own_exercises: exercises.filter((e) => e.user_id !== null).map(({ user_id: _u, ...e }) => e),
      goals: goals.map((g) => {
        const { exercise, ...rest } = g
        // title — как видно в приложении; own_title — своё название (null — собирается автоматически)
        return { ...rest, title: goalTitle(g, units), own_title: g.title, exercise: exercise?.name ?? null }
      }),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ur-boga-data-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast.show('Файл с данными скачан')
  }

  const remove = async () => {
    setError(null)
    setBusy(true)
    try {
      await removeAvatar(profile.avatar_path).catch(() => undefined)
      await deleteMyAccount()
      await signOut('local').catch(() => undefined)
      navigate('/login', { replace: true })
      toast.show('Аккаунт и все данные удалены')
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="form-stack">
      <Card title="Скачать мои данные" icon={<LuDownload size={16} />}>
        <p className="muted card-text">Файл JSON с профилем, настройками, взвешиваниями, замерами тела, тренировками (с подходами), планом, шаблонами, своими и избранными упражнениями и целями.</p>
        <Button variant="secondary" onClick={() => void exportData()} loading={exporting} icon={<LuDownload size={16} />}>
          Скачать
        </Button>
      </Card>

      <Card title="Удалить аккаунт" icon={<LuTrash2 size={16} />} className="danger-zone">
        <p className="muted card-text">Аккаунт и все связанные данные будут удалены без возможности восстановления.</p>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Удалить аккаунт
        </Button>
      </Card>

      <Modal
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="Удалить аккаунт?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Отмена
            </Button>
            <Button variant="danger" onClick={remove} loading={busy} disabled={word !== CONFIRM_WORD}>
              Удалить навсегда
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <p className="muted">Это действие нельзя отменить. Чтобы подтвердить, введите слово {CONFIRM_WORD}.</p>
          {error && <InlineAlert>{error}</InlineAlert>}
          <TextField label="Подтверждение" value={word} onChange={(e) => setWord(e.target.value.toUpperCase())} autoComplete="off" />
        </div>
      </Modal>
    </div>
  )
}
