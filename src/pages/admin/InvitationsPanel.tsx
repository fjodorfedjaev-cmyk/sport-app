import { useState, type FormEvent } from 'react'
import { LuCheck, LuCopy, LuPlus, LuShare2, LuTicket } from 'react-icons/lu'
import { appUrl } from '@/app/router'
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, InlineAlert, Modal, SelectField, Skeleton, TextField, useToast } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { createInvitation, listInvitations, revokeInvitation } from '@/services/admin.service'
import { isValidEmail } from '@/services/auth.service'
import type { InvitationRow, InvitationStatus } from '@/types/models'

const STATUS: Record<InvitationStatus, { label: string; tone: 'accent' | 'neutral' | 'danger' | 'warning' }> = {
  active: { label: 'Активно', tone: 'accent' },
  used: { label: 'Использовано', tone: 'neutral' },
  expired: { label: 'Истекло', tone: 'warning' },
  revoked: { label: 'Отозвано', tone: 'danger' },
}

const DAYS = [
  { value: '1', label: '1 день' },
  { value: '3', label: '3 дня' },
  { value: '7', label: '7 дней' },
  { value: '14', label: '14 дней' },
  { value: '30', label: '30 дней' },
]

export function InvitationsPanel() {
  const { data, error, loading, reload } = useAsync(listInvitations)
  const [createOpen, setCreateOpen] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [toRevoke, setToRevoke] = useState<InvitationRow | null>(null)
  const toast = useToast()

  return (
    <div className="form-stack">
      <div className="panel-head">
        <p className="muted">Одноразовые ссылки для регистрации друзей.</p>
        <Button icon={<LuPlus size={18} />} onClick={() => setCreateOpen(true)}>
          Создать
        </Button>
      </div>

      {loading && !data ? (
        <div className="form-stack">
          <Skeleton height={64} radius={14} />
          <Skeleton height={64} radius={14} />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState icon={<LuTicket size={24} />} title="Приглашений пока нет" text="Создайте ссылку и отправьте её другу." />
      ) : (
        <ul className="rows">
          {data.map((inv) => (
            <li key={inv.id} className="row-card">
              <div className="row-card__main">
                <div className="row-card__title">{inv.note || inv.email || 'Без пометки'}</div>
                <div className="row-card__sub muted">
                  {inv.status === 'used'
                    ? `Использовал(а): ${inv.used_by_name ?? '—'}, ${formatDate(inv.used_at, { day: 'numeric', month: 'short' })}`
                    : `Создано ${formatDate(inv.created_at, { day: 'numeric', month: 'short' })} · до ${formatDate(inv.expires_at, { day: 'numeric', month: 'short' })}`}
                  {inv.email && inv.note ? ` · ${inv.email}` : ''}
                </div>
              </div>
              <div className="row-card__side">
                <Badge tone={STATUS[inv.status].tone}>{STATUS[inv.status].label}</Badge>
                {inv.status === 'active' && (
                  <Button variant="ghost" size="sm" onClick={() => setToRevoke(inv)}>
                    Отозвать
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <CreateInvitationModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(token) => {
          setCreateOpen(false)
          setLink(appUrl(`/invite/${token}`))
          void reload()
        }}
      />
      <InviteLinkModal link={link} onClose={() => setLink(null)} />
      <ConfirmDialog
        open={Boolean(toRevoke)}
        title="Отозвать приглашение?"
        text="Ссылка перестанет работать. Это действие нельзя отменить."
        confirmLabel="Отозвать"
        danger
        onClose={() => setToRevoke(null)}
        onConfirm={async () => {
          if (!toRevoke) return
          try {
            await revokeInvitation(toRevoke.id)
            toast.show('Приглашение отозвано')
            void reload()
          } catch (e) {
            toast.show(errorMessage(e), 'error')
          }
        }}
      />
    </div>
  )
}

function CreateInvitationModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (token: string) => void }) {
  const [note, setNote] = useState('')
  const [email, setEmail] = useState('')
  const [days, setDays] = useState('7')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (email.trim() && !isValidEmail(email)) return setError('Проверьте почту или оставьте поле пустым.')
    setBusy(true)
    try {
      const res = await createInvitation({ note, email, days: Number(days) })
      setNote('')
      setEmail('')
      onCreated(res.token)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Новое приглашение">
      <form className="form-stack" onSubmit={submit} noValidate>
        {error && <InlineAlert>{error}</InlineAlert>}
        <TextField label="Для кого" placeholder="Например: Артём" maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} hint="Видно только вам" />
        <TextField label="Почта (необязательно)" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} hint="Если указать, зарегистрироваться можно только с этой почтой" />
        <SelectField label="Срок действия" value={days} onChange={(e) => setDays(e.target.value)} options={DAYS} />
        <Button type="submit" block loading={busy}>
          Создать ссылку
        </Button>
      </form>
    </Modal>
  )
}

function InviteLinkModal({ link, onClose }: { link: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* буфер обмена недоступен — пользователь скопирует вручную */
    }
  }

  return (
    <Modal open={Boolean(link)} onClose={onClose} title="Ссылка готова">
      <div className="form-stack">
        <InlineAlert tone="warning">Ссылка показывается один раз. Скопируйте её и отправьте другу.</InlineAlert>
        <Card as="div" className="invite-link">
          <code>{link}</code>
        </Card>
        <div className="button-row">
          <Button variant="secondary" icon={copied ? <LuCheck size={16} /> : <LuCopy size={16} />} onClick={copy}>
            {copied ? 'Скопировано' : 'Копировать'}
          </Button>
          {canShare && link && (
            <Button icon={<LuShare2 size={16} />} onClick={() => void navigator.share({ title: 'Приглашение в «Ур. Бога»', url: link }).catch(() => undefined)}>
              Поделиться
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
