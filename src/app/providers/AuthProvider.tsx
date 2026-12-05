import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { AppError, toAppError } from '@/lib/errors'
import { useToast } from '@/components/ui'
import * as accountService from '@/services/account.service'
import * as authService from '@/services/auth.service'
import type { AccountAccess, Profile, ProfileUpdate, SettingsUpdate, UserSettings } from '@/types/models'

// Состояние входа и данные текущего аккаунта (роль, профиль, настройки).

export type AuthStatus = 'loading' | 'signedOut' | 'ready' | 'blocked' | 'error'

interface AuthContextValue {
  status: AuthStatus
  session: Session | null
  email: string | null
  access: AccountAccess | null
  profile: Profile | null
  settings: UserSettings | null
  isAdmin: boolean
  /** Пользователь пришёл по ссылке восстановления пароля */
  recovery: boolean
  error: string | null
  reload: () => Promise<void>
  saveProfile: (patch: ProfileUpdate) => Promise<Profile>
  saveSettings: (patch: SettingsUpdate) => Promise<UserSettings>
  finishRecovery: () => void
  signOut: (scope?: 'local' | 'global') => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [session, setSession] = useState<Session | null>(null)
  const [access, setAccess] = useState<AccountAccess | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [recovery, setRecovery] = useState(false)

  const loadedFor = useRef<string | null>(null)
  const intentionalSignOut = useRef(false)

  const loadAccount = useCallback(async (userId: string) => {
    setStatus('loading')
    setError(null)
    try {
      const acc = await accountService.fetchAccess(userId)
      if (!acc) throw new AppError('no_account', 'Аккаунт не найден. Обратитесь к администратору.')
      setAccess(acc)
      if (acc.is_blocked) {
        setStatus('blocked')
        return
      }
      const [p, s] = await Promise.all([accountService.fetchProfile(userId), accountService.fetchSettings(userId)])
      if (!p || !s) throw new AppError('no_profile', 'Профиль не найден. Обратитесь к администратору.')
      setProfile(p)
      setSettings(s)
      setStatus('ready')
    } catch (e) {
      const err = toAppError(e)
      if (err.isAuth) {
        await supabase.auth.signOut({ scope: 'local' })
        return
      }
      setError(err.message)
      setStatus('error')
    }
  }, [])

  const handleSession = useCallback(
    (next: Session | null) => {
      setSession(next)
      if (!next) {
        loadedFor.current = null
        setAccess(null)
        setProfile(null)
        setSettings(null)
        setStatus('signedOut')
        return
      }
      if (loadedFor.current !== next.user.id) {
        loadedFor.current = next.user.id
        void loadAccount(next.user.id)
      }
    },
    [loadAccount],
  )

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, next: Session | null) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') {
        if (!intentionalSignOut.current && loadedFor.current) {
          toast.show('Сессия завершена. Войдите снова.', 'error')
        }
        intentionalSignOut.current = false
      }
      // Вызовы Supabase внутри этого колбэка нужно откладывать (рекомендация supabase-js)
      window.setTimeout(() => handleSession(next), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [handleSession, toast])

  const reload = useCallback(async () => {
    if (session) await loadAccount(session.user.id)
  }, [session, loadAccount])

  const saveProfile = useCallback(
    async (patch: ProfileUpdate) => {
      if (!session) throw new AppError('session_expired', 'Сессия истекла. Войдите снова.', true)
      const updated = await accountService.updateProfile(session.user.id, patch)
      setProfile(updated)
      return updated
    },
    [session],
  )

  const saveSettings = useCallback(
    async (patch: SettingsUpdate) => {
      if (!session) throw new AppError('session_expired', 'Сессия истекла. Войдите снова.', true)
      const updated = await accountService.updateSettings(session.user.id, patch)
      setSettings(updated)
      return updated
    },
    [session],
  )

  const signOut = useCallback(async (scope: 'local' | 'global' = 'local') => {
    intentionalSignOut.current = true
    try {
      await authService.signOut(scope)
    } catch (e) {
      intentionalSignOut.current = false
      throw e
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      email: session?.user.email ?? null,
      access,
      profile,
      settings,
      isAdmin: access?.role === 'admin' && !access.is_blocked,
      recovery,
      error,
      reload,
      saveProfile,
      saveSettings,
      finishRecovery: () => setRecovery(false),
      signOut,
    }),
    [status, session, access, profile, settings, recovery, error, reload, saveProfile, saveSettings, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth вне AuthProvider')
  return ctx
}

/** Для страниц внутри защищённой зоны: профиль и настройки гарантированно загружены. */
export function useAccount() {
  const auth = useAuth()
  if (!auth.session || !auth.profile || !auth.settings) throw new Error('useAccount до загрузки аккаунта')
  return { ...auth, session: auth.session, profile: auth.profile, settings: auth.settings }
}
