import { useEffect, useRef } from 'react'

// Простое оповещение «данные изменились»: сервисы сообщают после записи,
// экраны и карточки главной сами перезагружают свои данные.

export type DataTopic = 'weight' | 'measurements' | 'workouts' | 'exercises' | 'templates' | 'goals' | 'favorites' | 'reviews'

const listeners = new Map<DataTopic, Set<() => void>>()

export function emitDataChange(topic: DataTopic) {
  listeners.get(topic)?.forEach((fn) => {
    try {
      fn()
    } catch {
      /* ошибка одного подписчика не должна ломать остальных */
    }
  })
}

export function onDataChange(topic: DataTopic, fn: () => void): () => void {
  let set = listeners.get(topic)
  if (!set) {
    set = new Set()
    listeners.set(topic, set)
  }
  set.add(fn)
  return () => {
    set.delete(fn)
  }
}

/** Вызывает fn каждый раз, когда данные темы меняются. */
export function useDataChange(topic: DataTopic, fn: () => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => onDataChange(topic, () => ref.current()), [topic])
}
