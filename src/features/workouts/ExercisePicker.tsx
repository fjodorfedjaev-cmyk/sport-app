import { useMemo, useState } from 'react'
import { LuChevronRight, LuPlus, LuSearch } from 'react-icons/lu'
import { Badge, Button, ErrorState, Modal, Skeleton } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { getRecentExerciseIds, listExercises } from '@/services/exercises.service'
import type { Exercise } from '@/types/models'
import { ExerciseForm } from './ExerciseForm'
import { ExerciseFilter, filterExercises, type FilterValue } from './ExerciseFilter'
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

  const pick = (e: Exercise) => {
    onPick(e)
    onClose()
  }

  const { recent, rest } = useMemo(() => {
    if (!data) return { recent: [] as Exercise[], rest: [] as Exercise[] }
    const list = filterExercises(data.all, query, filter)
    const byId = new Map(list.map((e) => [e.id, e]))
    const recentList = data.recent.map((id) => byId.get(id)).filter((e): e is Exercise => !!e).slice(0, 8)
    const recentIds = new Set(recentList.map((e) => e.id))
    return { recent: recentList, rest: list.filter((e) => !recentIds.has(e.id)) }
  }, [data, query, filter])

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
              {recent.length > 0 && <PickList title="Недавние" items={recent} onPick={pick} />}
              <PickList title={recent.length ? 'Все упражнения' : undefined} items={rest} onPick={pick} />
              {recent.length + rest.length === 0 && <p className="muted picker__empty">Ничего не найдено.</p>}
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

function PickList({ title, items, onPick }: { title?: string; items: Exercise[]; onPick: (e: Exercise) => void }) {
  if (!items.length) return null
  return (
    <section className="picker__section">
      {title && <h3 className="picker__title">{title}</h3>}
      <ul className="ex-list">
        {items.map((e) => (
          <li key={e.id}>
            <button type="button" className="ex-row" onClick={() => onPick(e)}>
              <span className="ex-row__main">
                <span className="ex-row__name">
                  {e.name} {e.user_id && <Badge>своё</Badge>}
                </span>
                <span className="ex-row__sub">{exerciseSubtitle(e)}</span>
              </span>
              <LuChevronRight size={18} aria-hidden="true" className="ex-row__chev" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
