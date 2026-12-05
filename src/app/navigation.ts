import type { IconType } from 'react-icons'
import { LuChartLine, LuDumbbell, LuHouse, LuScale, LuTarget } from 'react-icons/lu'

// Пять основных вкладок. Чтобы добавить вкладку — добавьте пункт сюда и маршрут в routes.tsx.
export interface NavItem {
  path: string
  label: string
  icon: IconType
}

export const MAIN_NAV: NavItem[] = [
  { path: '/', label: 'Главная', icon: LuHouse },
  { path: '/workouts', label: 'Тренировки', icon: LuDumbbell },
  { path: '/body', label: 'Тело', icon: LuScale },
  { path: '/analytics', label: 'Аналитика', icon: LuChartLine },
  { path: '/goals', label: 'Цели', icon: LuTarget },
]
