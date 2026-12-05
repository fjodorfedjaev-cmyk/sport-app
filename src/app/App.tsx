import { Suspense, useEffect } from 'react'
import { RouterProvider, Redirect, matchPath, useLocation } from './router'
import { ROUTES, NotFoundPage, type AppRoute } from './routes'
import { AuthProvider, useAuth } from './providers/AuthProvider'
import { ToastProvider, PageSkeleton } from '@/components/ui'
import { AppShell } from '@/components/layout/AppShell'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { SplashScreen, BlockedScreen, FatalScreen } from '@/components/layout/StatusScreens'

export function App() {
  return (
    <ToastProvider>
      <RouterProvider>
        <AuthProvider>
          <RouteRenderer />
        </AuthProvider>
      </RouterProvider>
    </ToastProvider>
  )
}

function findRoute(path: string): { route: AppRoute; params: Record<string, string> } | null {
  for (const route of ROUTES) {
    const params = matchPath(route.path, path)
    if (params) return { route, params }
  }
  return null
}

/** Разрешаем возвращаться только на внутренние пути (защита от открытого редиректа). */
function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
}

function RouteRenderer() {
  const { path, search } = useLocation()
  const auth = useAuth()
  const match = findRoute(path)

  useEffect(() => {
    document.title = match ? `${match.route.title} · Ур. Бога` : 'Ур. Бога'
  }, [match])

  if (!match) {
    return (
      <Suspense fallback={<SplashScreen />}>
        <NotFoundPage />
      </Suspense>
    )
  }

  const { route, params } = match
  const signedIn = Boolean(auth.session)

  // Пришли по ссылке восстановления пароля — сначала задаём новый пароль
  if (auth.recovery && path !== '/reset-password') return <Redirect to="/reset-password" />

  if (route.access === 'guest' && signedIn) return <Redirect to={safeNext(search.get('next'))} />

  if (route.access === 'auth' || route.access === 'admin') {
    if (auth.status === 'loading') return <SplashScreen />
    if (!signedIn) {
      const next = path === '/' ? '' : `?next=${encodeURIComponent(path)}`
      return <Redirect to={`/login${next}`} />
    }
    if (auth.status === 'blocked') return <BlockedScreen />
    if (auth.status === 'error') return <FatalScreen message={auth.error ?? 'Ошибка загрузки'} onRetry={auth.reload} />
    if (auth.status !== 'ready') return <SplashScreen />
    if (route.access === 'admin' && !auth.isAdmin) {
      return (
        <AppShell>
          <Suspense fallback={<PageSkeleton />}>
            <NotFoundPage />
          </Suspense>
        </AppShell>
      )
    }
  }

  const Page = route.component
  const content = (
    <Suspense fallback={route.layout === 'app' ? <PageSkeleton /> : <SplashScreen />}>
      <div className="page-enter" key={route.path}>
        <Page params={params} />
      </div>
    </Suspense>
  )

  return route.layout === 'app' ? <AppShell>{content}</AppShell> : <AuthLayout>{content}</AuthLayout>
}
