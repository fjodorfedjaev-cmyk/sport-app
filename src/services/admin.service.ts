import { supabase } from '@/lib/supabase'
import { toAppError } from '@/lib/errors'
import type { AdminUserRow, AppRole, CreatedInvitation, InvitationCheck, InvitationRow } from '@/types/models'

// Все функции администратора выполняются в базе и сами проверяют роль.
// Скрытие кнопок в интерфейсе — только удобство, а не защита.

export async function checkInvitation(token: string): Promise<InvitationCheck> {
  const { data, error } = await supabase.rpc('check_invitation', { p_token: token })
  if (error) throw toAppError(error)
  return data as InvitationCheck
}

export async function createInvitation(params: { email?: string; note?: string; days: number }): Promise<CreatedInvitation> {
  const { data, error } = await supabase.rpc('create_invitation', {
    p_email: params.email?.trim() || null,
    p_note: params.note?.trim() || null,
    p_days: params.days,
  })
  if (error) throw toAppError(error)
  return data as CreatedInvitation
}

export async function revokeInvitation(id: string) {
  const { error } = await supabase.rpc('revoke_invitation', { p_id: id })
  if (error) throw toAppError(error)
}

export async function listInvitations(): Promise<InvitationRow[]> {
  const { data, error } = await supabase.rpc('admin_list_invitations')
  if (error) throw toAppError(error)
  return (data ?? []) as InvitationRow[]
}

export async function listUsers(): Promise<AdminUserRow[]> {
  const { data, error } = await supabase.rpc('admin_list_users')
  if (error) throw toAppError(error)
  return (data ?? []) as AdminUserRow[]
}

export async function setUserBlocked(userId: string, blocked: boolean) {
  const { error } = await supabase.rpc('admin_set_user_blocked', { p_user_id: userId, p_blocked: blocked })
  if (error) throw toAppError(error)
}

export async function setUserRole(userId: string, role: AppRole) {
  const { error } = await supabase.rpc('admin_set_user_role', { p_user_id: userId, p_role: role })
  if (error) throw toAppError(error)
}
