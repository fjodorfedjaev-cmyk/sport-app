import { useEffect, useState } from 'react'
import { getAvatarUrl } from '@/services/avatar.service'

// Кэш подписанных ссылок на аватар, чтобы не запрашивать новую при каждом рендере.
const cache = new Map<string, { url: string; expires: number }>()
const TTL = 50 * 60 * 1000

export function useAvatarUrl(path: string | null | undefined, version = 0) {
  const cached = path ? cache.get(path) : undefined
  const [url, setUrl] = useState<string | null>(cached && cached.expires > Date.now() ? cached.url : null)

  useEffect(() => {
    let alive = true
    if (!path) {
      setUrl(null)
      return
    }
    const hit = cache.get(path)
    if (hit && hit.expires > Date.now() && version === 0) {
      setUrl(hit.url)
      return
    }
    getAvatarUrl(path).then((signed) => {
      if (!alive) return
      if (signed) cache.set(path, { url: signed, expires: Date.now() + TTL })
      setUrl(signed)
    })
    return () => {
      alive = false
    }
  }, [path, version])

  return url
}

export function invalidateAvatar(path: string | null | undefined) {
  if (path) cache.delete(path)
}
