import { useState, type ReactNode } from 'react'
import { LuTrash2 } from 'react-icons/lu'
import { Button, TextField } from '@/components/ui'
import { fromLocalInput, toLocalInput } from '@/lib/dates'

// Общие части окон «взвешивание» и «замеры»: дата/время, заметка, подвал с удалением.

export const NOTE_MAX = 200
const HOUR_MS = 3_600_000
const MIN_DATE_MS = Date.UTC(1900, 0, 1)

/** Проверяет поле даты-времени и возвращает ISO или текст ошибки. */
export function readMeasuredAt(value: string, initialValue: string, initialIso: string | null, timeZone: string): { iso: string } | { error: string } {
  // Не трогали поле при редактировании — оставляем исходное время с точностью до секунд
  if (initialIso && value === initialValue) return { iso: initialIso }
  const iso = fromLocalInput(value, timeZone)
  if (!iso) return { error: 'Укажите дату и время.' }
  const ms = new Date(iso).getTime()
  if (ms > Date.now() + HOUR_MS) return { error: 'Дата и время не могут быть в будущем.' }
  if (ms < MIN_DATE_MS) return { error: 'Дата не может быть раньше 1900 года.' }
  return { iso }
}

export function readNote(value: string): { note: string | null } | { error: string } {
  const note = value.trim()
  if (note.length > NOTE_MAX) return { error: `Заметка — не длиннее ${NOTE_MAX} символов.` }
  return { note: note || null }
}

export function DateTimeField({ value, onChange, timeZone, error }: { value: string; onChange: (v: string) => void; timeZone: string; error?: string | null }) {
  return (
    <TextField
      label="Дата и время"
      type="datetime-local"
      value={value}
      max={toLocalInput(new Date(), timeZone)}
      min="1900-01-01T00:00"
      onChange={(e) => onChange(e.target.value)}
      error={error}
      hint={`Часовой пояс: ${timeZone.replace(/_/g, ' ')}`}
    />
  )
}

export function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextField
      label="Заметка"
      value={value}
      maxLength={NOTE_MAX}
      onChange={(e) => onChange(e.target.value)}
      hint={`Необязательно, до ${NOTE_MAX} символов`}
      autoComplete="off"
    />
  )
}

interface FooterProps {
  formId: string
  busy: boolean
  canDelete: boolean
  onCancel: () => void
  onDelete: () => Promise<void>
  submitLabel?: ReactNode
}

/** Подвал окна: «Удалить» с подтверждением прямо в окне, «Отмена», «Сохранить». */
export function EntryFormFooter({ formId, busy, canDelete, onCancel, onDelete, submitLabel = 'Сохранить' }: FooterProps) {
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (confirming) {
    return (
      <div className="entry-foot">
        <span className="entry-foot__question">Удалить запись? Это нельзя отменить.</span>
        <div className="entry-foot__buttons">
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={deleting}>
            Отмена
          </Button>
          <Button
            variant="danger"
            loading={deleting}
            onClick={async () => {
              setDeleting(true)
              try {
                await onDelete()
              } finally {
                setDeleting(false)
              }
            }}
          >
            Удалить
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="entry-foot">
      {canDelete && (
        <Button variant="ghost" icon={<LuTrash2 size={16} />} onClick={() => setConfirming(true)} disabled={busy} className="entry-foot__delete">
          Удалить
        </Button>
      )}
      <div className="entry-foot__buttons">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Отмена
        </Button>
        <Button type="submit" form={formId} loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
