import { useId, useState, type FormEvent } from 'react'
import { useAccount } from '@/app/providers/AuthProvider'
import { InlineAlert, Modal, TextField, useToast } from '@/components/ui'
import { toLocalInput } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { formatNumber, parseDecimal } from '@/lib/format'
import { UNIT_LABEL, lengthFromCm, lengthToCm } from '@/lib/units'
import { addMeasurement, deleteMeasurement, updateMeasurement } from '@/services/measurements.service'
import type { BodyMeasurement, LengthUnit, MeasurementField } from '@/types/models'
import { DateTimeField, EntryFormFooter, NoteField, readMeasuredAt, readNote } from './EntryFormParts'
import { MEASUREMENT_FIELDS, emptyMeasurementValues, type MeasurementFieldDef } from './measurementFields'

interface Props {
  open: boolean
  onClose: () => void
  entry?: BodyMeasurement | null
}

export function MeasurementFormModal({ open, onClose, entry }: Props) {
  if (!open) return null
  return <MeasurementForm onClose={onClose} entry={entry ?? null} />
}

/** Значение замера в единицах пользователя (обхваты) или в процентах (жир). */
export function measurementToDisplay(def: MeasurementFieldDef, value: number, unit: LengthUnit) {
  return def.kind === 'percent' ? value : lengthFromCm(value, unit)
}

export function measurementSuffix(def: MeasurementFieldDef, unit: LengthUnit) {
  return def.kind === 'percent' ? '%' : UNIT_LABEL.length[unit]
}

function MeasurementForm({ onClose, entry }: { onClose: () => void; entry: BodyMeasurement | null }) {
  const { settings, profile } = useAccount()
  const toast = useToast()
  const formId = useId()
  const unit = settings.length_unit
  const tz = profile.timezone

  // В форме — поля из настроек плюс все, что уже заполнены в редактируемой записи
  const [fields] = useState(() =>
    MEASUREMENT_FIELDS.filter((f) => settings.measurement_fields.includes(f.key) || (entry && entry[f.key] !== null)),
  )
  const [initial] = useState(() => ({
    values: Object.fromEntries(
      MEASUREMENT_FIELDS.map((f) => [f.key, entry && entry[f.key] !== null ? formatNumber(measurementToDisplay(f, entry[f.key] as number, unit), 1) : '']),
    ) as Record<MeasurementField, string>,
    when: toLocalInput(entry ? entry.measured_at : new Date(), tz),
    note: entry?.note ?? '',
  }))
  const [values, setValues] = useState(initial.values)
  const [when, setWhen] = useState(initial.when)
  const [note, setNote] = useState(initial.note)
  const [errors, setErrors] = useState<Partial<Record<MeasurementField | 'when' | 'note' | 'form', string>>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    const out = emptyMeasurementValues()
    let filled = 0

    for (const f of MEASUREMENT_FIELDS) {
      const raw = values[f.key].trim()
      if (entry && raw === initial.values[f.key]) {
        out[f.key] = entry[f.key] // не меняли — оставляем точное значение из базы
        if (out[f.key] !== null) filled++
        continue
      }
      const v = parseDecimal(raw)
      if (v === null) continue
      if (Number.isNaN(v)) {
        next[f.key] = 'Должно быть числом.'
        continue
      }
      const metric = f.kind === 'percent' ? Math.round(v * 10) / 10 : lengthToCm(v, unit)
      if (metric < f.min || metric > f.max) {
        const lo = measurementToDisplay(f, f.min, unit)
        const hi = measurementToDisplay(f, f.max, unit)
        next[f.key] = `От ${formatNumber(lo)} до ${formatNumber(hi)} ${measurementSuffix(f, unit)}.`
        continue
      }
      out[f.key] = metric
      filled++
    }
    if (!filled && !Object.keys(next).length) next.form = 'Заполните хотя бы один замер.'

    const at = readMeasuredAt(when, initial.when, entry?.measured_at ?? null, tz)
    if ('error' in at) next.when = at.error
    const n = readNote(note)
    if ('error' in n) next.note = n.error

    setErrors(next)
    if (Object.keys(next).length || 'error' in at || 'error' in n) return

    setBusy(true)
    try {
      const input = { ...out, measured_at: at.iso, note: n.note }
      if (entry) await updateMeasurement(entry.id, input)
      else await addMeasurement(input)
      toast.show(entry ? 'Замеры обновлены' : 'Замеры сохранены')
      onClose()
    } catch (err) {
      setErrors({ form: errorMessage(err) })
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!entry) return
    try {
      await deleteMeasurement(entry.id)
      toast.show('Замеры удалены')
      onClose()
    } catch (err) {
      setErrors({ form: errorMessage(err) })
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={entry ? 'Замеры' : 'Добавить замеры'}
      footer={<EntryFormFooter formId={formId} busy={busy} canDelete={!!entry} onCancel={onClose} onDelete={remove} />}
    >
      <form id={formId} className="form-stack" onSubmit={submit} noValidate>
        <p className="muted form-note">Все поля необязательные — заполните те, что измерили.</p>
        {errors.form && <InlineAlert>{errors.form}</InlineAlert>}
        <div className="measure-grid">
          {fields.map((f) => (
            <TextField
              key={f.key}
              label={f.label}
              inputMode="decimal"
              autoComplete="off"
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              suffix={measurementSuffix(f, unit)}
              error={errors[f.key]}
            />
          ))}
        </div>
        <DateTimeField value={when} onChange={setWhen} timeZone={tz} error={errors.when} />
        <NoteField value={note} onChange={setNote} />
        {errors.note && <InlineAlert>{errors.note}</InlineAlert>}
      </form>
    </Modal>
  )
}
