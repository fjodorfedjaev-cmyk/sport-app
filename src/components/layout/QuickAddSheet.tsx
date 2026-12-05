import { LuBandage, LuDumbbell, LuRuler, LuScale, LuTarget } from 'react-icons/lu'
import { Modal, SoonBadge } from '@/components/ui'

// Глобальное быстрое добавление. Пункты появятся по мере реализации следующих этапов.
// Пока они показаны как неактивные (не кнопки), с меткой «Скоро».
const ITEMS = [
  { id: 'workout', label: 'Тренировка', icon: LuDumbbell },
  { id: 'weight', label: 'Вес', icon: LuScale },
  { id: 'measurements', label: 'Замеры тела', icon: LuRuler },
  { id: 'pain', label: 'Боль или дискомфорт', icon: LuBandage },
  { id: 'goal', label: 'Цель', icon: LuTarget },
]

export function QuickAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Добавить запись">
      <ul className="quick-add">
        {ITEMS.map((item) => (
          <li key={item.id} className="quick-add__item" aria-disabled="true">
            <span className="quick-add__icon" aria-hidden="true">
              <item.icon size={20} />
            </span>
            <span className="quick-add__label">{item.label}</span>
            <SoonBadge />
          </li>
        ))}
      </ul>
      <p className="quick-add__note muted">Запись данных появится на следующем этапе.</p>
    </Modal>
  )
}
