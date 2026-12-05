import { createClient } from '@supabase/supabase-js'

// Единственное место, где создаётся клиент Supabase.
// В браузер попадает только publishable-ключ: доступ к данным ограничивает RLS в базе.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

if (!url || !key) {
  throw new Error('Не заданы VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY')
}

export const supabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // implicit: ссылка из письма работает, даже если открыта в другом браузере на телефоне
    flowType: 'implicit',
    storageKey: 'ur-boga-auth',
  },
})

export const AVATAR_BUCKET = 'avatars'
