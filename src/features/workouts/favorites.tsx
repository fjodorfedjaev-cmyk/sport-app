import { useMemo, useRef, type MouseEvent } from 'react'
import { LuStar } from 'react-icons/lu'
import { useToast } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { errorMessage } from '@/lib/errors'
import { addFavorite, listFavorites, removeFavorite } from '@/services/favorites.service'

/** Избранные упражнения: набор id и переключение сразу на экране (без перезагрузки списка). */
export function useFavorites() {
  const toast = useToast()
  const { data, setData, error, reload } = useAsync(async () => (await listFavorites()).map((f) => f.exercise_id), [])
  useDataChange('favorites', () => void reload())
  const ids = useMemo(() => new Set(data ?? []), [data])
  const pending = useRef(new Set<string>())

  const toggle = async (exerciseId: string) => {
    if (pending.current.has(exerciseId)) return
    pending.current.add(exerciseId)
    const was = ids.has(exerciseId)
    const apply = (on: boolean) => setData((prev) => (on ? [...(prev ?? []).filter((x) => x !== exerciseId), exerciseId] : (prev ?? []).filter((x) => x !== exerciseId)))
    apply(!was)
    try {
      if (was) await removeFavorite(exerciseId)
      else await addFavorite(exerciseId)
    } catch (err) {
      apply(was)
      toast.show(errorMessage(err), 'error')
    } finally {
      pending.current.delete(exerciseId)
    }
  }

  return { ids, loaded: data !== null, error, toggle }
}

/** Звёздочка: пустая — не в избранном, заполненная акцентная — в избранном. Область нажатия 44 px. */
export function FavoriteStar({ name, active, onToggle }: { name: string; active: boolean; onToggle: () => void }) {
  const click = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onToggle()
  }
  return (
    <button
      type="button"
      className={`fav-star${active ? ' is-active' : ''}`}
      aria-pressed={active}
      aria-label={active ? `Убрать из избранного: ${name}` : `Добавить в избранное: ${name}`}
      title={active ? 'Убрать из избранного' : 'В избранное'}
      onClick={click}
    >
      <LuStar size={20} aria-hidden="true" />
    </button>
  )
}
