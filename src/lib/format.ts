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
