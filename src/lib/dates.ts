// Даты с учётом часового пояса из профиля (а не часового пояса браузера).
// «День» записи — календарный день в поясе пользователя, ключ вида 2026-12-07.

const DAY_MS = 86_400_000

const partsCache = new Map<string, Intl.DateTimeFormat>()

function partsFormatter(timeZone: string) {
  let f = partsCache.get(timeZone)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      })
    } catch {
      // Неизвестный пояс — считаем по UTC, чтобы интерфейс не падал
      f = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    }
    partsCache.set(timeZone, f)
  }
  return f
}

interface WallTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

/** Настенное время в заданном поясе. */
function wallTime(date: Date, timeZone: string): WallTime {
  const out: Record<string, number> = {}
  for (const p of partsFormatter(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute, second: out.second }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Ключ дня (YYYY-MM-DD) в поясе пользователя. */
export function dayKey(iso: string | Date, timeZone: string): string {
  const w = wallTime(typeof iso === 'string' ? new Date(iso) : iso, timeZone)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`
}

/** Номер дня от 1970-01-01 — удобно считать разницу в днях. */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

/** Место момента на шкале дней: номер дня + доля суток (в поясе пользователя). */
export function dayPosition(iso: string, timeZone: string): number {
  const w = wallTime(new Date(iso), timeZone)
  return dayNumber(`${w.year}-${pad(w.month)}-${pad(w.day)}`) + (w.hour * 60 + w.minute) / 1440
}

export function dayKeyFromNumber(n: number): string {
  const d = new Date(n * DAY_MS)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function todayKey(timeZone: string): string {
  return dayKey(new Date(), timeZone)
}

/** «Сегодня», «Вчера» или «5 декабря» (с годом, если не текущий). */
export function formatDayLabel(key: string, timeZone: string): string {
  const today = dayNumber(todayKey(timeZone))
  const n = dayNumber(key)
  if (n === today) return 'Сегодня'
  if (n === today - 1) return 'Вчера'
  const sameYear = key.slice(0, 4) === todayKey(timeZone).slice(0, 4)
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' }).format(new Date(n * DAY_MS))
}

/** Короткая подпись дня для осей графика: «5 дек» или с годом «05.12.25». */
export function formatDayShort(key: string, withYear = false): string {
  const date = new Date(dayNumber(key) * DAY_MS)
  if (withYear) return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: '2-digit' }).format(date)
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(date).replace('.', '')
}

/** Время записи в поясе пользователя, 24 или 12 часов. */
export function formatTime(iso: string, timeZone: string, hour12: boolean): string {
  try {
    return new Intl.DateTimeFormat(hour12 ? 'en-US' : 'ru-RU', { timeZone, hour: hour12 ? 'numeric' : '2-digit', minute: '2-digit', hour12 }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  }
}

/** «Сегодня, 08:12» / «5 декабря, 08:12». */
export function formatDayTime(iso: string, timeZone: string, hour12: boolean): string {
  return `${formatDayLabel(dayKey(iso, timeZone), timeZone)}, ${formatTime(iso, timeZone, hour12)}`
}

/** Значение для <input type="datetime-local"> в поясе пользователя. */
export function toLocalInput(iso: string | Date, timeZone: string): string {
  const w = wallTime(typeof iso === 'string' ? new Date(iso) : iso, timeZone)
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`
}

/** Смещение пояса относительно UTC (мс) в указанный момент. */
function zoneOffset(ms: number, timeZone: string): number {
  const w = wallTime(new Date(ms), timeZone)
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second)
  return asUtc - (ms - (ms % 1000))
}

/** Обратное преобразование: «2026-12-07T08:30» в поясе пользователя → ISO (UTC). */
export function fromLocalInput(value: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return null
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  let ms = guess - zoneOffset(guess, timeZone)
  // Второй проход — на случай перехода на летнее/зимнее время между guess и результатом
  ms = guess - zoneOffset(ms, timeZone)
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** День недели ключа: 0 — воскресенье … 6 — суббота. */
export function weekdayOf(key: string): number {
  return new Date(dayNumber(key) * DAY_MS).getUTCDay()
}

/** Первый день недели, в которую входит key (неделя с понедельника или воскресенья). */
export function startOfWeekKey(key: string, weekStartsOn: 0 | 1): string {
  return dayKeyFromNumber(dayNumber(key) - ((weekdayOf(key) - weekStartsOn + 7) % 7))
}

/** Начало дня key в поясе пользователя → ISO (UTC). */
export function dayStartIso(key: string, timeZone: string): string {
  return fromLocalInput(`${key}T00:00`, timeZone) ?? `${key}T00:00:00.000Z`
}

/** «Пн, 8 дек» */
export function formatWeekdayShort(key: string): string {
  const d = new Date(dayNumber(key) * DAY_MS)
  const wd = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short' }).format(d)
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${formatDayShort(key)}`
}
