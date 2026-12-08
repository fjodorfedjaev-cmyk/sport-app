import { useEffect, useState } from 'react'
import type { IconType } from 'react-icons'
import { LuBandage, LuChevronRight, LuDumbbell, LuRuler, LuScale, LuTarget } from 'react-icons/lu'
import { navigate } from '@/app/router'
import { Modal, SoonBadge } from '@/components/ui'
import { MeasurementFormModal } from '@/features/body/MeasurementFormModal'
import { WeightFormModal } from '@/features/body/WeightFormModal'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'

// Глобальное быстрое добавление. Готовые пункты открывают те же окна, что и в разделах;
// остальные показаны неактивными, с меткой «Скоро».

type Action = 'workout' | 'weight' | 'measurements' | 'goal'

const ITEMS: { id: string; label: string; icon: IconType; action?: Action }[] = [
  { id: 'workout', label: 'Тренировка', icon: LuDumbbell, action: 'workout' },
  { id: 'weight', label: 'Вес', icon: LuScale, action: 'weight' },
  { id: 'measurements', label: 'Замеры тела', icon: LuRuler, action: 'measurements' },
  { id: 'pain', label: 'Боль или дискомфорт', icon: LuBandage },
  { id: 'goal', label: 'Цель', icon: LuTarget, action: 'goal' },
]

export function QuickAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'menu' | Action>('menu')
  const { openStart } = useActiveWorkout()

  useEffect(() => {
    if (!open) setMode('menu')
  }, [open])

  if (mode === 'weight') return <WeightFormModal open={open} onClose={onClose} />
  if (mode === 'measurements') return <MeasurementFormModal open={open} onClose={onClose} />

  return (
    <Modal open={open} onClose={onClose} title="Добавить запись">
      <ul className="quick-add">
        {ITEMS.map((item) =>
          item.action ? (
            <li key={item.id}>
              <button type="button" className="quick-add__item is-ready" onClick={() => {
                  if (item.action === 'workout') {
                    onClose()
                    openStart()
                  } else if (item.action === 'goal') {
                    onClose()
                    navigate('/goal/new')
                  } else setMode(item.action as Action)
                }}>
                <span className="quick-add__icon" aria-hidden="true">
                  <item.icon size={20} />
                </span>
                <span className="quick-add__label">{item.label}</span>
                <LuChevronRight size={18} aria-hidden="true" className="quick-add__chev" />
              </button>
            </li>
          ) : (
            <li key={item.id} className="quick-add__item" aria-disabled="true">
              <span className="quick-add__icon" aria-hidden="true">
                <item.icon size={20} />
              </span>
              <span className="quick-add__label">{item.label}</span>
              <SoonBadge />
            </li>
          ),
        )}
      </ul>
    </Modal>
  )
}
