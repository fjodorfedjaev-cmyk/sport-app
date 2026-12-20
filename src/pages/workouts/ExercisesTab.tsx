import { useMemo, useState } from 'react'
import { LuArchive, LuArchiveRestore, LuBookOpen, LuChevronRight, LuPencil, LuPlus, LuSearch, LuStar, LuTrash2 } from 'react-icons/lu'
import { Badge, Button, EmptyState, ErrorState, InlineAlert, Modal, Skeleton, useToast } from '@/components/ui'
import { ExerciseFilter, filterExercises, type FilterValue } from '@/features/workouts/ExerciseFilter'
import { ExerciseForm } from '@/features/workouts/ExerciseForm'
import { FavoriteStar, useFavorites } from '@/features/workouts/favorites'
import { exerciseSubtitle, summarizeSets } from '@/features/workouts/meta'
import { useWorkoutPrefs } from '@/features/workouts/useUnits'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { dayKey, formatDayLabel } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { deleteExercise, getExerciseHistory, listExercises, setExerciseArchived } from '@/services/exercises.service'
import { Link } from '@/app/router'
import type { Exercise } from '@/types/models'

export default function ExercisesTab() {
  const { data, error, loading, reload } = useAsync(listExercises, [])
  useDataChange('exercises', () => void reload())
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterValue>('all')
  const [onlyFav, setOnlyFav] = useState(false)
  const fav = useFavorites()
  const [showArchive, setShowArchive] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const { active, archived, hasFavorites } = useMemo(() => {
    const list = filterExercises(data ?? [], query, filter, onlyFav ? fav.ids : null)
    // Упражнения в архиве среди избранных не показываются
    return {
      active: list.filter((e) => !e.is_archived),
      archived: onlyFav ? [] : list.filter((e) => e.is_archived),
      hasFavorites: (data ?? []).some((e) => !e.is_archived && fav.ids.has(e.id)),
    }
  }, [data, query, filter, onlyFav, fav.ids])

  const opened = data?.find((e) => e.id === openId) ?? null

  if (loading && !data) {
    return (
      <div className="form-stack" aria-busy="true" aria-label="Загрузка">
        <Skeleton height={48} radius={12} />
        <Skeleton height={36} radius={18} />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} height={56} radius={12} />
        ))}
      </div>
    )
  }
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />

  return (
    <div className="workouts-tab">
      <div className="tab-toolbar">
        <div className="input-wrap picker__search">
          <LuSearch size={18} aria-hidden="true" className="picker__search-icon" />
          <input className="input" type="search" placeholder="Поиск упражнения" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Поиск упражнения" />
        </div>
        <Button icon={<LuPlus size={18} />} onClick={() => setCreating(true)}>
          Своё упражнение
        </Button>
      </div>
      <ExerciseFilter value={filter} onChange={setFilter} favorites={{ on: onlyFav, onChange: setOnlyFav }} />

      {active.length === 0 ? (
        onlyFav && !hasFavorites ? (
          <EmptyState compact icon={<LuStar size={24} />} title="Избранных пока нет" text="Нажмите ☆ у упражнения, чтобы добавить его в избранное" />
        ) : (
          <EmptyState compact icon={<LuBookOpen size={24} />} title="Ничего не найдено" text="Измените поиск или фильтр — или добавьте своё упражнение." />
        )
      ) : (
        <ExerciseList items={active} onOpen={setOpenId} favorites={fav.ids} onToggleFavorite={fav.toggle} />
      )}

      {archived.length > 0 && (
        <section className="picker__section">
          <button type="button" className="text-btn" onClick={() => setShowArchive((v) => !v)} aria-expanded={showArchive}>
            {showArchive ? 'Скрыть архив' : `Архив (${archived.length})`}
          </button>
          {showArchive && <ExerciseList items={archived} onOpen={setOpenId} />}
        </section>
      )}

      {creating && (
        <Modal open onClose={() => setCreating(false)} title="Своё упражнение">
          <ExerciseForm onCancel={() => setCreating(false)} onDone={() => setCreating(false)} />
        </Modal>
      )}
      {opened && <ExerciseDetails exercise={opened} onClose={() => setOpenId(null)} />}
    </div>
  )
}

function ExerciseList({ items, onOpen, favorites, onToggleFavorite }: { items: Exercise[]; onOpen: (id: string) => void; favorites?: Set<string>; onToggleFavorite?: (id: string) => void }) {
  return (
    <ul className="ex-list">
      {items.map((e) => {
        const star = favorites && onToggleFavorite && !e.is_archived
        return (
        <li key={e.id} className={star ? 'ex-item' : undefined}>
          <button type="button" className="ex-row" onClick={() => onOpen(e.id)}>
            <span className="ex-row__main">
              <span className="ex-row__name">
                {e.name} {e.user_id && <Badge tone="accent">своё</Badge>} {e.is_archived && <Badge>в архиве</Badge>}
              </span>
              <span className="ex-row__sub">{exerciseSubtitle(e)}</span>
            </span>
            <LuChevronRight size={18} aria-hidden="true" className="ex-row__chev" />
          </button>
          {star && <FavoriteStar name={e.name} active={favorites.has(e.id)} onToggle={() => void onToggleFavorite(e.id)} />}
        </li>
        )
      })}
    </ul>
  )
}

function ExerciseDetails({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { units, timeZone } = useWorkoutPrefs()
  const toast = useToast()
  const history = useAsync(() => getExerciseHistory([exercise.id], 10), [exercise.id])
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const own = exercise.user_id !== null

  const archive = async (value: boolean) => {
    setBusy(true)
    setError(null)
    try {
      await setExerciseArchived(exercise.id, value)
      toast.show(value ? 'Упражнение в архиве' : 'Упражнение возвращено из архива')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteExercise(exercise.id)
      toast.show('Упражнение удалено')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setConfirmDelete(false)
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <Modal open onClose={() => setEditing(false)} title="Изменить упражнение">
        <ExerciseForm exercise={exercise} onCancel={() => setEditing(false)} onDone={() => setEditing(false)} />
      </Modal>
    )
  }

  return (
    <Modal open onClose={busy ? () => undefined : onClose} title={exercise.name}>
      <div className="form-stack">
        <p className="muted">
          {exerciseSubtitle(exercise)}
          {own ? ' · своё упражнение' : ' · из каталога'}
        </p>
        {error && <InlineAlert>{error}</InlineAlert>}

        <section>
          <h3 className="picker__title">Последние выполнения</h3>
          {history.loading && !history.data && <Skeleton height={48} radius={12} />}
          {history.error && !history.data && <ErrorState message={history.error} onRetry={() => void history.reload()} />}
          {history.data && history.data.length === 0 && <p className="muted">Ещё не выполнялось.</p>}
          {history.data && history.data.length > 0 && (
            <ul className="perf-list">
              {history.data.map((p, i) => (
                <li key={`${p.workout_id}-${i}`}>
                  <Link to={`/workout/${p.workout_id}`} className="perf-row" onClick={onClose}>
                    <span className="perf-row__date">{formatDayLabel(dayKey(p.started_at, timeZone), timeZone)}</span>
                    <span className="perf-row__sets num">{summarizeSets(p.sets, units, exercise)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {own &&
          (confirmDelete ? (
            <div className="entry-foot">
              <span className="entry-foot__question">Удалить упражнение? Если оно уже есть в тренировках, удалить не получится — только в архив.</span>
              <div className="entry-foot__buttons">
                <Button variant="secondary" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Отмена
                </Button>
                <Button variant="danger" onClick={() => void remove()} loading={busy}>
                  Удалить
                </Button>
              </div>
            </div>
          ) : (
            <div className="button-row button-row--wrap">
              <Button variant="secondary" icon={<LuPencil size={16} />} onClick={() => setEditing(true)} disabled={busy}>
                Изменить
              </Button>
              {exercise.is_archived ? (
                <Button variant="secondary" icon={<LuArchiveRestore size={16} />} onClick={() => void archive(false)} loading={busy}>
                  Вернуть из архива
                </Button>
              ) : (
                <Button variant="secondary" icon={<LuArchive size={16} />} onClick={() => void archive(true)} loading={busy}>
                  В архив
                </Button>
              )}
              <Button variant="ghost" icon={<LuTrash2 size={16} />} onClick={() => setConfirmDelete(true)} disabled={busy}>
                Удалить
              </Button>
            </div>
          ))}
      </div>
    </Modal>
  )
}
