import { LuDumbbell } from 'react-icons/lu'
import { Link, useLocation } from '@/app/router'
import { useActiveWorkout } from './ActiveWorkoutContext'
import { useElapsed } from './useElapsed'

/** Плашка «Тренировка идёт · 00:42»: над нижней навигацией (телефон) или в боковой панели. */
export function ActiveWorkoutBar({ variant }: { variant: 'floating' | 'sidebar' }) {
  const { active } = useActiveWorkout()
  const { path } = useLocation()
  const elapsed = useElapsed(active?.started_at ?? null)
  if (!active || path === '/workout/active') return null
  return (
    <Link to="/workout/active" className={`workout-bar workout-bar--${variant}`} aria-label={`Тренировка идёт, ${elapsed}. Вернуться к тренировке`}>
      <span className="workout-bar__dot" aria-hidden="true" />
      <LuDumbbell size={18} aria-hidden="true" className="workout-bar__icon" />
      <span className="workout-bar__text">Тренировка идёт</span>
      <span className="workout-bar__time num">{elapsed}</span>
    </Link>
  )
}
