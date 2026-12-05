import type { DashboardCardPref } from '@/types/models'
import { DASHBOARD_CARDS, type DashboardCardDef } from './cards'

export interface ResolvedCard {
  def: DashboardCardDef
  visible: boolean
}

/**
 * Объединяет сохранённые предпочтения с реестром карточек:
 * - сохранённый порядок и видимость применяются,
 * - неизвестные (удалённые из кода) карточки отбрасываются,
 * - новые карточки из кода добавляются в конец видимыми.
 */
export function resolveDashboard(prefs: DashboardCardPref[]): ResolvedCard[] {
  const byId = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]))
  const result: ResolvedCard[] = []
  const seen = new Set<string>()
  for (const p of prefs) {
    const def = byId.get(p.id)
    if (def && !seen.has(p.id)) {
      result.push({ def, visible: p.visible })
      seen.add(p.id)
    }
  }
  for (const def of DASHBOARD_CARDS) {
    if (!seen.has(def.id)) result.push({ def, visible: true })
  }
  return result
}

export function toPrefs(cards: ResolvedCard[]): DashboardCardPref[] {
  return cards.map((c) => ({ id: c.def.id, visible: c.visible }))
}
