import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

// Таблица маршрутов. Новая страница = одна строка здесь.
//   access: 'guest'  — только для невошедших (вход, приглашение)
//           'public' — доступна всем (сброс пароля)
//           'auth'   — только после входа
//           'admin'  — только администратору (дополнительно проверяется в базе)
//   layout: 'app'  — с навигацией; 'auth' — экран входа

export type RouteAccess = 'guest' | 'public' | 'auth' | 'admin'

export interface PageProps {
  params: Record<string, string>
}

export interface AppRoute {
  path: string
  access: RouteAccess
  layout: 'app' | 'auth'
  title: string
  component: LazyExoticComponent<ComponentType<PageProps>>
}

export const ROUTES: AppRoute[] = [
  // Вход и регистрация
  { path: '/login', access: 'guest', layout: 'auth', title: 'Вход', component: lazy(() => import('@/pages/auth/LoginPage')) },
  { path: '/invite/:token', access: 'guest', layout: 'auth', title: 'Регистрация', component: lazy(() => import('@/pages/auth/InvitePage')) },
  { path: '/forgot-password', access: 'guest', layout: 'auth', title: 'Восстановление пароля', component: lazy(() => import('@/pages/auth/ForgotPasswordPage')) },
  { path: '/reset-password', access: 'public', layout: 'auth', title: 'Новый пароль', component: lazy(() => import('@/pages/auth/ResetPasswordPage')) },

  // Основные вкладки
  { path: '/', access: 'auth', layout: 'app', title: 'Главная', component: lazy(() => import('@/pages/home/HomePage')) },
  { path: '/workouts/:tab?', access: 'auth', layout: 'app', title: 'Тренировки', component: lazy(() => import('@/pages/workouts/WorkoutsPage')) },
  { path: '/workout/active', access: 'auth', layout: 'app', title: 'Тренировка идёт', component: lazy(() => import('@/pages/workouts/LiveWorkoutPage')) },
  { path: '/workout/log', access: 'auth', layout: 'app', title: 'Прошедшая тренировка', component: lazy(() => import('@/pages/workouts/WorkoutLogPage')) },
  { path: '/workout/:id/edit', access: 'auth', layout: 'app', title: 'Изменить тренировку', component: lazy(() => import('@/pages/workouts/WorkoutLogPage')) },
  { path: '/workout/:id', access: 'auth', layout: 'app', title: 'Тренировка', component: lazy(() => import('@/pages/workouts/WorkoutDetailPage')) },
  { path: '/template/new', access: 'auth', layout: 'app', title: 'Новый шаблон', component: lazy(() => import('@/pages/workouts/TemplateEditPage')) },
  { path: '/template/:id', access: 'auth', layout: 'app', title: 'Шаблон', component: lazy(() => import('@/pages/workouts/TemplateEditPage')) },
  { path: '/body/:tab?', access: 'auth', layout: 'app', title: 'Тело', component: lazy(() => import('@/pages/body/BodyPage')) },
  { path: '/analytics/:tab?', access: 'auth', layout: 'app', title: 'Аналитика', component: lazy(() => import('@/pages/analytics/AnalyticsPage')) },
  { path: '/goals/:tab?', access: 'auth', layout: 'app', title: 'Цели', component: lazy(() => import('@/pages/goals/GoalsPage')) },
  { path: '/goal/new', access: 'auth', layout: 'app', title: 'Новая цель', component: lazy(() => import('@/pages/goals/GoalFormPage')) },
  { path: '/goal/:id/edit', access: 'auth', layout: 'app', title: 'Изменить цель', component: lazy(() => import('@/pages/goals/GoalFormPage')) },
  { path: '/goal/:id', access: 'auth', layout: 'app', title: 'Цель', component: lazy(() => import('@/pages/goals/GoalDetailPage')) },

  // Профиль, настройки, админка
  { path: '/profile', access: 'auth', layout: 'app', title: 'Профиль', component: lazy(() => import('@/pages/profile/ProfilePage')) },
  { path: '/settings/:section?', access: 'auth', layout: 'app', title: 'Настройки', component: lazy(() => import('@/pages/settings/SettingsPage')) },
  { path: '/admin/:tab?', access: 'admin', layout: 'app', title: 'Администрирование', component: lazy(() => import('@/pages/admin/AdminPage')) },
]

export const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))
