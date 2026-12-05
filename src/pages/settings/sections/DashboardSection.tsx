import { useEffect, useMemo, useState } from 'react'
import { LuArrowDown, LuArrowUp } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { Button, IconButton, Switch, useToast } from '@/components/ui'
import { resolveDashboard, toPrefs, type ResolvedCard } from '@/features/dashboard/layout'
import { errorMessage } from '@/lib/errors'

export function DashboardSection() {
  const { settings, saveSettings } = useAccount()
  const toast = useToast()
  const saved = useMemo(() => resolveDashboard(settings.dashboard_cards), [settings.dashboard_cards])
  const [cards, setCards] = useState<ResolvedCard[]>(saved)
  const [busy, setBusy] = useState(false)

  useEffect(() => setCards(saved), [saved])

  const dirty = JSON.stringify(toPrefs(cards)) !== JSON.stringify(toPrefs(saved))

  const move = (index: number, dir: -1 | 1) => {
    setCards((list) => {
      const next = [...list]
      const target = index + dir
      if (target < 0 || target >= next.length) return list
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const toggle = (index: number, visible: boolean) => setCards((list) => list.map((c, i) => (i === index ? { ...c, visible } : c)))

  const save = async (prefs = toPrefs(cards)) => {
    setBusy(true)
    try {
      await saveSettings({ dashboard_cards: prefs })
      toast.show('Главная страница обновлена')
    } catch (err) {
      toast.show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form-stack">
      <p className="muted">Включайте нужные карточки и меняйте их порядок стрелками.</p>
      <ul className="card-order">
        {cards.map((c, i) => (
          <li key={c.def.id} className={`card-order__item${c.visible ? '' : ' is-hidden'}`}>
            <span className="card-order__icon" aria-hidden="true">
              <c.def.icon size={18} />
            </span>
            <span className="card-order__title">{c.def.title}</span>
            <span className="card-order__controls">
              <IconButton label={`Выше: ${c.def.title}`} onClick={() => move(i, -1)} disabled={i === 0}>
                <LuArrowUp size={18} />
              </IconButton>
              <IconButton label={`Ниже: ${c.def.title}`} onClick={() => move(i, 1)} disabled={i === cards.length - 1}>
                <LuArrowDown size={18} />
              </IconButton>
              <Switch label={`Показывать: ${c.def.title}`} checked={c.visible} onChange={(v) => toggle(i, v)} />
            </span>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <Button variant="ghost" onClick={() => save([])} disabled={busy}>
          По умолчанию
        </Button>
        <Button onClick={() => save()} loading={busy} disabled={!dirty}>
          Сохранить
        </Button>
      </div>
    </div>
  )
}
