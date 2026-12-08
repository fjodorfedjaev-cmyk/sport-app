import { useMemo, useState } from 'react'
import { LuChevronRight, LuPlus, LuSearch } from 'react-icons/lu'
import { Badge, Button, ErrorState, Modal, Skeleton } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { getRecentExerciseIds, listExercises } from '@/services/exercises.service'
import type { Exercise } from '@/types/models'
import { ExerciseForm } from './ExerciseForm'
import { ExerciseFilter, filterExercises, type FilterValue } from './ExerciseFilter'
import { FavoriteStar, useFavorites } from './favorites'
import { exerciseSubtitle } from './meta'

interface Props {
  open: boolean
  onClose: () => void
  onPick: (exercise: Exercise) => void
  title?: string
  /** Показывать только подходящие упражнения (например, для цели). Создание своего тогда скрыто. */
  accept?: (exercise: Exercise) => boolean
}

export function ExercisePicker({ open, onClose, onPick, title = 'Добавить упражнение', accept }: Props) {
  if (!open) return null
  return <Picker onClose={onClose} onPick={onPick} title={title} accept={accept} />
}

function Picker({ onClose, onPick, title, accept }: Omit<Props, 'open'> & { title: string }) {
  const { data, error, loading, reload } = useAsync(async () => {
    const [all, recent] = await Promise.all([listExercises(), getRecentExerciseIds().catch(() => [] as string[])])
    return { all: all.filter((e) => !e.is_archived && (!accept || accept(e))), recent }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterValue>('all')
  const [creating, setCreating] = useState(false)
  const fav = useFavorites()

  const pick = (e: Exercise) => {
    onPick(e)
    onClose()
  }

  // Сверху избранные, затем недавние, затем остальные (архивные в окно не попадают вовсе).
  // Состав блоков фиксируется при открытии окна, чтобы строка не прыгала при нажатии на звёздочку.
  const [favAtOpen, setFavAtOpen] = useState<Set<string> | null>(null)
  if (favAtOpen === null && fav.loaded) setFavAtOpen(new Set(fav.ids))
  const { favorites, recent, rest } = useMemo(() => {
    const empty = [] as Exercise[]
    if (!data) return { favorites: empty, recent: empty, rest: empty }
    const list = filterExercises(data.all, query, filter)
    const favIds = favAtOpen ?? new Set<string>()
    const favList = list.filter((e) => favIds.has(e.id))
    const byId = new Map(list.filter((e) => !favIds.has(e.id)).map((e) => [e.id, e]))
    const recentList = data.recent.map((id) => byId.get(id)).filter((e): e is Exercise => !!e).slice(0, 8)
    const taken = new Set([...favList, ...recentList].map((e) => e.id))
    return { favorites: favList, recent: recentList, rest: list.filter((e) => !taken.has(e.id)) }
  }, [data, query, filter, favAtOpen])
  const star = { ids: fav.ids, toggle: fav.toggle }

  return (
    <Modal open onClose={onClose} title={creating ? 'Своё упражнение' : title}>
      {creating ? (
        <ExerciseForm onCancel={() => setCreating(false)} onDone={pick} />
      ) : (
        <div className="picker">
          <div className="input-wrap picker__search">
            <LuSearch size={18} aria-hidden="true" className="picker__search-icon" />
            <input className="input" type="search" placeholder="Поиск упражнения" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Поиск упражнения" />
          </div>
          <ExerciseFilter value={filter} onChange={setFilter} />
          {loading && !data && (
            <div className="form-stack" aria-busy="true">
              <Skeleton height={52} radius={12} />
              <Skeleton height={52} radius={12} />
              <Skeleton height={52} radius={12} />
            </div>
          )}
          {error && !data && <ErrorState message={error} onRetry={() => void reload()} />}
          {data && (
            <>
              {favorites.length > 0 && <PickList title="Избранные" items={favorites} onPick={pick} star={star} />}
              {recent.length > 0 && <PickList title="Недавние" items={recent} onPick={pick} star={star} />}
              <PickList title={recent.length || favorites.length ? 'Все упражнения' : undefined} items={rest} onPick={pick} star={star} />
              {favorites.length + recent.length + rest.length === 0 && <p className="muted picker__empty">Ничего не найдено.</p>}
              {!accept && (
                <Button variant="secondary" block icon={<LuPlus size={18} />} onClick={() => setCreating(true)}>
                  Создать своё упражнение
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

function PickList({ title, items, onPick, star }: { title?: string; items: Exercise[]; onPick: (e: Exercise) => void; star: { ids: Set<string>; toggle: (id: string) => Promise<void> } }) {
  if (!items.length) return null
  return (
    <section className="picker__section">
      {title && <h3 className="picker__title">{title}</h3>}
      <ul className="ex-list">
        {items.map((e) => (
          <li key={e.id} className="ex-item">
            <button type="button" className="ex-row" onClick={() => onPick(e)}>
              <span className="ex-row__main">
                <span className="ex-row__name">
                  {e.name} {e.user_id && <Badge>своё</Badge>}
                </span>
                <span className="ex-row__sub">{exerciseSubtitle(e)}</span>
              </span>
              <LuChevronRight size={18} aria-hidden="true" className="ex-row__chev" />
            </button>
            <FavoriteStar name={e.name} active={star.ids.has(e.id)} onToggle={() => void star.toggle(e.id)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
