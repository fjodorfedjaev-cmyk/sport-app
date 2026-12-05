import { supabase, AVATAR_BUCKET } from '@/lib/supabase'
import { toAppError, AppError } from '@/lib/errors'

// Аватары хранятся в приватном бакете: <user_id>/avatar.webp
// Показываем их по временной подписанной ссылке.

const MAX_INPUT_BYTES = 10 * 1024 * 1024
const SIZE = 320

export function avatarPath(userId: string) {
  return `${userId}/avatar.webp`
}

export async function getAvatarUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(path, 60 * 60)
  if (error) return null
  return data.signedUrl
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new AppError('bad_file', 'Нужен файл изображения.')
  if (file.size > MAX_INPUT_BYTES) throw new AppError('bad_file', 'Файл больше 10 МБ.')

  const blob = await resizeToWebp(file)
  const path = avatarPath(userId)
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '60',
  })
  if (error) throw toAppError(error)
  return path
}

export async function removeAvatar(path: string | null) {
  if (!path) return
  const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([path])
  if (error) throw toAppError(error)
}

/** Квадратная обрезка по центру и сжатие до 320×320 WebP прямо в браузере. */
async function resizeToWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new AppError('bad_file', 'Не удалось прочитать изображение.')
  })
  const side = Math.min(bitmap.width, bitmap.height)
  const sx = (bitmap.width - side) / 2
  const sy = (bitmap.height - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AppError('bad_file', 'Браузер не поддерживает обработку изображений.')
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE)
  bitmap.close?.()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  if (!blob) throw new AppError('bad_file', 'Не удалось сжать изображение.')
  return blob
}
