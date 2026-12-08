import { LuStar } from 'react-icons/lu'
import type { Exercise, MuscleGroup } from '@/types/models'
import { MUSCLE_GROUPS, normalizeSearch } from './meta'

export type FilterValue = 'all' | 'strength' | 'cardio' | MuscleGroup

const OPTIONS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'strength', label: 'Силовые' },
  { value: 'cardio', label: 'Кардио' },
  ...MUSCLE_GROUPS,
]

/** Поиск, вид/группа мышц и (если передан набор) только избранные — всё вместе. */
export function filterExercises(list: Exercise[], query: string, filter: FilterValue, onlyIds?: Set<string> | null): Exercise[] {
  const q = normalizeSearch(query)
  return list.filter((e) => {
    if (onlyIds && !onlyIds.has(e.id)) return false
    if (filter === 'strength' && e.kind !== 'strength') return false
    if (filter === 'cardio' && e.kind !== 'cardio') return false
    if (filter !== 'all' && filter !== 'strength' && filter !== 'cardio' && e.muscle_group !== filter) return false
    return !q || normalizeSearch(e.name).includes(q)
  })
}

interface Props {
  value: FilterValue
  onChange: (v: FilterValue) => void
  /** Переключатель «Избранные» — сочетается с остальным фильтром и поиском. */
  favorites?: { on: boolean; onChange: (on: boolean) => void }
}

/** Фильтр: «Избранные», Все / Силовые / Кардио и группы мышц — горизонтальная лента. */
export function ExerciseFilter({ value, onChange, favorites }: Props) {
  return (
    <div className="chips">
      {favorites && (
        <button type="button" aria-pressed={favorites.on} className={`chip chip--fav${favorites.on ? ' is-active' : ''}`} onClick={() => favorites.onChange(!favorites.on)}>
          <LuStar size={14} aria-hidden="true" /> Избранные
        </button>
      )}
      <div className="chips__group" role="radiogroup" aria-label="Фильтр упражнений">
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={`chip${value === o.value ? ' is-active' : ''}`} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
