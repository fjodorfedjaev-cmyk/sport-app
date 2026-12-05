import { useState } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { Card, Segmented, useToast } from '@/components/ui'
import { errorMessage } from '@/lib/errors'
import type { SettingsUpdate } from '@/types/models'

export function UnitsSection() {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const [saving, setSaving] = useState(false)

  const save = async (patch: SettingsUpdate) => {
    setSaving(true)
    try {
      await saveSettings(patch)
      toast.show('Сохранено')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="form-stack">
      <Segmented label="Вес" value={settings.weight_unit} disabled={saving} onChange={(v) => save({ weight_unit: v })} options={[{ value: 'kg', label: 'Килограммы' }, { value: 'lb', label: 'Фунты' }]} />
      <Segmented label="Длина и замеры" value={settings.length_unit} disabled={saving} onChange={(v) => save({ length_unit: v })} options={[{ value: 'cm', label: 'Сантиметры' }, { value: 'in', label: 'Дюймы' }]} />
      <Segmented label="Расстояние" value={settings.distance_unit} disabled={saving} onChange={(v) => save({ distance_unit: v })} options={[{ value: 'km', label: 'Километры' }, { value: 'mi', label: 'Мили' }]} />
      <Segmented label="Формат времени" value={settings.time_format} disabled={saving} onChange={(v) => save({ time_format: v })} options={[{ value: '24h', label: '24 часа' }, { value: '12h', label: '12 часов' }]} />
      <Segmented
        label="Начало недели"
        value={String(settings.week_starts_on) as '0' | '1'}
        disabled={saving}
        onChange={(v) => save({ week_starts_on: Number(v) as 0 | 1 })}
        options={[{ value: '1', label: 'Понедельник' }, { value: '0', label: 'Воскресенье' }]}
      />
    </Card>
  )
}
