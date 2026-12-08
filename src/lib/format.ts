// Форматирование дат и чисел для интерфейса (ru-RU).

export function formatDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat('ru-RU', opts).format(d)
}

export function formatDateTime(iso: string | null | undefined, hour12 = false) {
  if (!iso) return '—'
  return formatDate(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12 })
}

/** Число по-русски: 82,4 (без лишних нулей). */
export function formatNumber(value: number, maxDigits = 1) {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: maxDigits, minimumFractionDigits: 0 }).format(value)
}

/** Изменение со знаком: +0,4 / −1,2 / 0. */
export function formatSigned(value: number, maxDigits = 1) {
  const rounded = Math.round(value * 10 ** maxDigits) / 10 ** maxDigits
  if (rounded === 0) return '0'
  return (rounded > 0 ? '+' : '−') + formatNumber(Math.abs(rounded), maxDigits)
}

/**
 * Разбор числа из поля ввода: допускает запятую и пробелы.
 * Пустая строка → null, мусор → NaN.
 */
export function parseDecimal(input: string): number | null {
  const s = input.replace(/\s/g, '').replace(',', '.')
  if (!s) return null
  if (!/^-?\d+(\.\d*)?$|^-?\.\d+$/.test(s)) return Number.NaN
  return Number(s)
}

export function formatToday() {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
}

export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 5) return 'Доброй ночи'
  if (h < 12) return 'Доброе утро'
  if (h < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function initials(name: string | null | undefined) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase()
}

export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Tallinn'
  } catch {
    return 'Europe/Tallinn'
  }
}

export function listTimeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] }
  try {
    const list = intl.supportedValuesOf?.('timeZone')
    if (list && list.length) return list
  } catch {
    /* старые браузеры */
  }
  return ['Europe/Tallinn', 'Europe/Helsinki', 'Europe/Riga', 'Europe/Moscow', 'Europe/Berlin', 'Europe/London', 'UTC']
}

/** Длительность в секундах → «чч:мм:сс» (часы без ведущего нуля: 0:25:00, 1:05:30). */
export function formatClock(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined || !Number.isFinite(totalSec)) return ''
  const s = Math.max(0, Math.round(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/** Секундомер для экрана тренировки: 42:07 или 1:02:07. */
export function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Короткая длительность: «45 мин», «1 ч 20 мин». */
export function formatMinutes(min: number | null | undefined): string {
  if (!min) return '—'
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} мин`
  return m ? `${h} ч ${m} мин` : `${h} ч`
}

/** Склонение: plural(3, 'подход', 'подхода', 'подходов'). */
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}

/** Короткая длительность для подписей графиков и темпа: «1:40», «12:05», «1:02:07». */
export function formatMinSec(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
