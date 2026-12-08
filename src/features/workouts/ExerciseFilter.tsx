import type { Exercise, MuscleGroup } from '@/types/models'
import { MUSCLE_GROUPS, normalizeSearch } from './meta'

export type FilterValue = 'all' | 'strength' | 'cardio' | MuscleGroup

const OPTIONS: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'strength', label: 'Силовые' },
  { value: 'cardio', label: 'Кардио' },
  ...MUSCLE_GROUPS,
]

export function filterExercises(list: Exercise[], query: string, filter: FilterValue): Exercise[] {
  const q = normalizeSearch(query)
  return list.filter((e) => {
    if (filter === 'strength' && e.kind !== 'strength') return false
    if (filter === 'cardio' && e.kind !== 'cardio') return false
    if (filter !== 'all' && filter !== 'strength' && filter !== 'cardio' && e.muscle_group !== filter) return false
    return !q || normalizeSearch(e.name).includes(q)
  })
}

/** Фильтр: Все / Силовые / Кардио и группы мышц — горизонтальная лента. */
export function ExerciseFilter({ value, onChange }: { value: FilterValue; onChange: (v: FilterValue) => void }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Фильтр упражнений">
      {OPTIONS.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={`chip${value === o.value ? ' is-active' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
