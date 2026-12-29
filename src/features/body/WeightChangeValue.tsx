import { LuArrowDown, LuArrowUp } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { useGoals } from '@/features/goals/GoalsContext'
import { formatNumber } from '@/lib/format'
import { UNIT_LABEL, weightFromKg } from '@/lib/units'
import { weightChange, weightChangeTone, type WeightChangePeriod } from '@/lib/weightChange'
import type { WeightEntry } from '@/types/models'

/** «↑ 0,4 кг» с цветом по активной цели по весу; мало данных — «—». Для карточки главной и Тело → Вес. */
export function WeightChangeValue({ entries, period }: { entries: WeightEntry[]; period: WeightChangePeriod }) {
  const { settings, profile } = useAccount()
  const { goals } = useGoals()
  const unit = settings.weight_unit
  const change = weightChange(entries, period, profile.timezone)

  if (change.status !== 'ok') {
    return (
      <span className="weight-change num" role="img" aria-label="мало данных">
        —
      </span>
    )
  }

  const targetKg = goals?.find((g) => g.status === 'active' && g.type === 'body_weight')?.target_value ?? null
  const tone = weightChangeTone(change, targetKg)
  const diff = Math.round(weightFromKg(change.diffKg, unit) * 10) / 10
  const Arrow = diff > 0 ? LuArrowUp : LuArrowDown
  return (
    <span className={`weight-change num${diff !== 0 && tone !== 'none' ? ` is-${tone}` : ''}`}>
      {diff !== 0 && <Arrow size="1.1em" role="img" aria-label={diff > 0 ? 'больше на' : 'меньше на'} />}
      {formatNumber(Math.abs(diff), 1)} {UNIT_LABEL.weight[unit]}
    </span>
  )
}
