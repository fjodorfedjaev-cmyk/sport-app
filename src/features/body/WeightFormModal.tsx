import { useId, useState, type FormEvent } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { InlineAlert, Modal, TextField, useToast } from '@/components/ui'
import { toLocalInput } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatNumber, parseDecimal } from '@/lib/format'
import { UNIT_LABEL, weightFromKg, weightToKg } from '@/lib/units'
import { addWeight, deleteWeight, updateWeight } from '@/services/weight.service'
import type { WeightEntry } from '@/types/models'
import { DateTimeField, EntryFormFooter, NoteField, readMeasuredAt, readNote } from './EntryFormParts'

const MIN_KG = 20
const MAX_KG = 400

interface Props {
  open: boolean
  onClose: () => void
  /** Запись для редактирования; без неё — новое взвешивание */
  entry?: WeightEntry | null
}

export function WeightFormModal({ open, onClose, entry }: Props) {
  if (!open) return null
  return <WeightForm onClose={onClose} entry={entry ?? null} />
}

function WeightForm({ onClose, entry }: { onClose: () => void; entry: WeightEntry | null }) {
  const { settings, profile } = useAccount()
  const toast = useToast()
  const formId = useId()
  const unit = settings.weight_unit
  const tz = profile.timezone

  const [initial] = useState(() => ({
    weight: entry ? formatNumber(weightFromKg(entry.weight_kg, unit), 2) : '',
    when: toLocalInput(entry ? entry.measured_at : new Date(), tz),
    note: entry?.note ?? '',
  }))
  const [weight, setWeight] = useState(initial.weight)
  const [when, setWhen] = useState(initial.when)
  const [note, setNote] = useState(initial.note)
  const [errors, setErrors] = useState<{ weight?: string; when?: string; note?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}

    let weightKg: number | null = null
    if (entry && weight.trim() === initial.weight) {
      weightKg = entry.weight_kg // не меняли — не пересчитываем туда-обратно
    } else {
      const v = parseDecimal(weight)
      if (v === null) next.weight = 'Введите вес.'
      else if (Number.isNaN(v)) next.weight = 'Вес должен быть числом, например 82,4.'
      else {
        weightKg = weightToKg(v, unit)
        if (weightKg < MIN_KG || weightKg > MAX_KG) {
          next.weight = `Допустимо от ${formatNumber(weightFromKg(MIN_KG, unit))} до ${formatNumber(weightFromKg(MAX_KG, unit))} ${UNIT_LABEL.weight[unit]}.`
        }
      }
    }
    const at = readMeasuredAt(when, initial.when, entry?.measured_at ?? null, tz)
    if ('error' in at) next.when = at.error
    const n = readNote(note)
    if ('error' in n) next.note = n.error

    setErrors(next)
    if (Object.keys(next).length || weightKg === null || 'error' in at || 'error' in n) return

    setBusy(true)
    try {
      const input = { weight_kg: weightKg, measured_at: at.iso, note: n.note }
      if (entry) await updateWeight(entry.id, input)
      else await addWeight(input)
      toast.show(entry ? 'Взвешивание обновлено' : 'Взвешивание сохранено')
      onClose()
    } catch (err) {
      setErrors({ form: errorMessage(err) })
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!entry) return
    try {
      await deleteWeight(entry.id)
      toast.show('Взвешивание удалено')
      onClose()
    } catch (err) {
      setErrors({ form: errorMessage(err) })
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={entry ? 'Взвешивание' : 'Добавить взвешивание'}
      footer={<EntryFormFooter formId={formId} busy={busy} canDelete={!!entry} onCancel={onClose} onDelete={remove} />}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        {errors.form && <InlineAlert>{errors.form}</InlineAlert>}
        <TextField
          label="Вес"
          inputMode="decimal"
          autoComplete="off"
          placeholder={unit === 'kg' ? 'например, 82,4' : 'например, 181,6'}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          suffix={UNIT_LABEL.weight[unit]}
          error={errors.weight}
          autoFocus={!entry}
          className="input-wrap--big"
        />
        <DateTimeField value={when} onChange={setWhen} timeZone={tz} error={errors.when} />
        <NoteField value={note} onChange={setNote} />
        {errors.note && <InlineAlert>{errors.note}</InlineAlert>}
      </form>
    </Modal>
  )
}
