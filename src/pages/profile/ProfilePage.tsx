import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { LuCamera, LuTrash2 } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Avatar, Button, Card, InlineAlert, PageHeader, SelectField, TextField, useToast } from '@/components/ui'
import { invalidateAvatar, useAvatarUrl } from '@/hooks/useAvatarUrl'
import { errorMessage } from '@/lib/errors'
import { formatDate, listTimeZones } from '@/lib/format'
import { UNIT_LABEL, lengthFromCm, lengthToCm } from '@/lib/units'
import { removeAvatar, uploadAvatar } from '@/services/avatar.service'
import type { Sex } from '@/types/models'

const SEX_OPTIONS = [
  { value: '', label: 'Не указан' },
  { value: 'male', label: 'Мужской' },
  { value: 'female', label: 'Женский' },
  { value: 'other', label: 'Другой' },
]

export default function ProfilePage() {
  const { profile, settings, email, saveProfile, session } = useAccount()
  const toast = useToast()
  const unit = settings.length_unit

  const initial = useMemo(
    () => ({
      name: profile.display_name,
      birth: profile.birth_date ?? '',
      height: profile.height_cm === null ? '' : String(lengthFromCm(profile.height_cm, unit)),
      sex: profile.sex ?? '',
      tz: profile.timezone,
    }),
    // Аватар сюда не входит намеренно: его смена не должна сбрасывать несохранённые поля
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.display_name, profile.birth_date, profile.height_cm, profile.sex, profile.timezone, unit],
  )
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const zones = useMemo(() => {
    const list = listTimeZones()
    return (list.includes(profile.timezone) ? list : [profile.timezone, ...list]).map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))
  }, [profile.timezone])

  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const name = form.name.trim()
    if (!name) return setError('Имя не может быть пустым.')
    if (name.length > 40) return setError('Имя — не длиннее 40 символов.')
    if (form.birth && form.birth > new Date().toISOString().slice(0, 10)) return setError('Дата рождения не может быть в будущем.')
    let heightCm: number | null = null
    if (form.height.trim()) {
      const v = Number(form.height.replace(',', '.'))
      if (!Number.isFinite(v)) return setError('Рост должен быть числом.')
      heightCm = lengthToCm(v, unit)
      if (heightCm < 50 || heightCm > 272) return setError('Проверьте рост: допустимо от 50 до 272 см.')
    }
    setBusy(true)
    try {
      await saveProfile({
        display_name: name,
        birth_date: form.birth || null,
        height_cm: heightCm,
        sex: (form.sex || null) as Sex | null,
        timezone: form.tz,
      })
      toast.show('Профиль сохранён')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  // После сохранения значения из базы становятся новой «исходной» формой
  useEffect(() => setForm(initial), [initial])

  return (
    <div className="profile-page narrow">
      <PageHeader title="Профиль" />
      <AvatarBlock userId={session.user.id} name={profile.display_name} path={profile.avatar_path} />

      <Card as="div" className="profile-meta">
        <div>
          <span className="muted">Почта</span>
          <b>{email}</b>
        </div>
        <div>
          <span className="muted">С нами с</span>
          <b>{formatDate(profile.created_at)}</b>
        </div>
      </Card>

      <form className="form-stack" onSubmit={submit} noValidate>
        {error && <InlineAlert>{error}</InlineAlert>}
        <TextField label="Имя или псевдоним" maxLength={40} value={form.name} onChange={set('name')} autoComplete="nickname" />
        <TextField label="Дата рождения" type="date" value={form.birth} onChange={set('birth')} hint="Необязательно" max={new Date().toISOString().slice(0, 10)} />
        <div className="form-row">
          <TextField label="Рост" inputMode="decimal" value={form.height} onChange={set('height')} suffix={UNIT_LABEL.length[unit]} hint="Необязательно" />
          <SelectField label="Пол" value={form.sex} onChange={set('sex')} options={SEX_OPTIONS} hint="Необязательно" />
        </div>
        <SelectField label="Часовой пояс" value={form.tz} onChange={set('tz')} options={zones} />
        <p className="form-note muted">Вес хранится в отдельной истории взвешиваний в разделе «Тело».</p>
        <Button type="submit" loading={busy} disabled={!dirty} block>
          Сохранить
        </Button>
      </form>
    </div>
  )
}

function AvatarBlock({ userId, name, path }: { userId: string; name: string; path: string | null }) {
  const { saveProfile } = useAccount()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const url = useAvatarUrl(path, version)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const newPath = await uploadAvatar(userId, file)
      invalidateAvatar(newPath)
      await saveProfile({ avatar_path: newPath })
      setVersion((v) => v + 1)
      toast.show('Аватар обновлён')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const onRemove = async () => {
    setBusy(true)
    try {
      await removeAvatar(path)
      invalidateAvatar(path)
      await saveProfile({ avatar_path: null })
      toast.show('Аватар удалён')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="avatar-block">
      <Avatar name={name} url={url} size={80} />
      <div className="avatar-block__actions">
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button variant="secondary" size="sm" icon={<LuCamera size={16} />} loading={busy} onClick={() => inputRef.current?.click()}>
          {path ? 'Заменить' : 'Загрузить фото'}
        </Button>
        {path && (
          <Button variant="ghost" size="sm" icon={<LuTrash2 size={16} />} onClick={onRemove} disabled={busy}>
            Удалить
          </Button>
        )}
      </div>
    </div>
  )
}
