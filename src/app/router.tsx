import { createContext, useContext, useEffect, useMemo, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react'

// Небольшой собственный роутер на History API.
// Пути в коде пишутся без базового префикса ('/settings'), префикс '/sport-app' добавляется автоматически.

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')

export function toAppPath(pathname: string) {
  let p = BASE && pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname
  if (!p.startsWith('/')) p = '/' + p
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}

export function toHref(path: string) {
  return BASE + (path.startsWith('/') ? path : '/' + path)
}

/** Абсолютный адрес страницы приложения (для писем и ссылок-приглашений). */
export function appUrl(path: string) {
  return window.location.origin + toHref(path)
}

export interface AppLocation {
  path: string
  search: URLSearchParams
}

function readLocation(): AppLocation {
  return { path: toAppPath(window.location.pathname), search: new URLSearchParams(window.location.search) }
}

const listeners = new Set<() => void>()

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const url = toHref(to)
  if (url === window.location.pathname + window.location.search) return
  if (opts.replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
  listeners.forEach((l) => l())
  window.scrollTo({ top: 0 })
}

const RouterContext = createContext<AppLocation>(readLocation())

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState<AppLocation>(readLocation)

  useEffect(() => {
    const update = () => setLoc(readLocation())
    listeners.add(update)
    window.addEventListener('popstate', update)
    return () => {
      listeners.delete(update)
      window.removeEventListener('popstate', update)
    }
  }, [])

  return <RouterContext.Provider value={loc}>{children}</RouterContext.Provider>
}

export function useLocation() {
  return useContext(RouterContext)
}

/** Сопоставление пути с шаблоном вида '/workouts/:tab?'. Возвращает параметры или null. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const keys: string[] = []
  const source = pattern
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      if (seg.startsWith(':')) {
        const optional = seg.endsWith('?')
        keys.push(seg.replace(/^:|\?$/g, ''))
        return optional ? '(?:/([^/]+))?' : '/([^/]+)'
      }
      return '/' + seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  const re = new RegExp('^' + (source || '/') + '/?$')
  const m = re.exec(path)
  if (!m) return null
  const params: Record<string, string> = {}
  keys.forEach((k, i) => {
    if (m[i + 1] !== undefined) params[k] = decodeURIComponent(m[i + 1])
  })
  return params
}

export function isActivePath(current: string, target: string) {
  if (target === '/') return current === '/'
  return current === target || current.startsWith(target + '/')
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  replace?: boolean
}

export function Link({ to, replace, onClick, children, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(to, { replace })
  }
  return (
    <a href={toHref(to)} onClick={handle} {...rest}>
      {children}
    </a>
  )
}

export function Redirect({ to }: { to: string }) {
  useEffect(() => {
    navigate(to, { replace: true })
  }, [to])
  return null
}

export function useSearchParam(name: string) {
  const { search } = useLocation()
  return useMemo(() => search.get(name), [search, name])
}
