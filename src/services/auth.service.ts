import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import { browserTimeZone } from '@/lib/format'
import { appUrl } from '@/app/router'

// Вход, регистрация по приглашению, восстановление пароля, выход.

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw toAppError(error)
}

/** Возвращает true, если сразу появилась сессия (подтверждение почты выключено). */
export async function signUpWithInvite(params: { token: string; email: string; password: string; displayName: string }) {
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      emailRedirectTo: appUrl('/'),
      data: {
        invite_token: params.token,
        display_name: params.displayName.trim(),
        timezone: browserTimeZone(),
      },
    },
  })
  if (error) throw toAppError(error)
  // Если почта уже зарегистрирована, Supabase возвращает «пустого» пользователя без identities
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw toAppError({ code: 'user_already_exists' })
  }
  return Boolean(data.session)
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: appUrl('/reset-password'),
  })
  // Не раскрываем, существует ли аккаунт: игнорируем «пользователь не найден»
  if (error && !/not found/i.test(error.message)) throw toAppError(error)
}

export async function updatePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw toAppError(error)
}

/** Проверяет текущий пароль повторным входом, затем меняет его. */
export async function changePassword(email: string, currentPassword: string, newPassword: string) {
  const { error: checkError } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
  if (checkError) {
    throw toAppError(/invalid login/i.test(checkError.message) ? { message: 'CURRENT_PASSWORD_WRONG' } : checkError)
  }
  await updatePassword(newPassword)
}

export async function changeEmail(newEmail: string) {
  const { error } = await supabase.auth.updateUser({ email: newEmail.trim() }, { emailRedirectTo: appUrl('/settings/account') })
  if (error) throw toAppError(error)
}

export async function signOut(scope: 'local' | 'global' = 'local') {
  const { error } = await supabase.auth.signOut({ scope })
  // Если сессия уже недействительна — локально всё равно выходим
  if (error && scope === 'global') throw toAppError(error)
}

export const PASSWORD_MIN = 8

export function validatePassword(pw: string, repeat?: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Минимум ${PASSWORD_MIN} символов.`
  if (pw.length > 72) return 'Максимум 72 символа.'
  if (repeat !== undefined && pw !== repeat) return 'Пароли не совпадают.'
  return null
}

export function isValidEmail(email: string) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
}
