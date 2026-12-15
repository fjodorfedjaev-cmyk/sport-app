// Единая обработка ошибок: любые ошибки Supabase/сети превращаются в AppError
// с понятным русским текстом для интерфейса.

export class AppError extends Error {
  readonly code: string
  readonly isAuth: boolean

  constructor(code: string, message: string, isAuth = false) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.isAuth = isAuth
  }
}

const MESSAGES: Record<string, string> = {
  // Приглашения и регистрация
  INVITE_REQUIRED: 'Регистрация возможна только по приглашению.',
  INVITE_INVALID: 'Приглашение недействительно или уже использовано.',
  INVITE_EMAIL_MISMATCH: 'Это приглашение выдано на другую почту.',
  INVITE_NOT_REVOCABLE: 'Это приглашение уже нельзя отозвать.',
  EMAIL_TAKEN: 'Аккаунт с такой почтой уже есть.',
  TOO_MANY_ACTIVE_INVITES: 'Слишком много активных приглашений. Отзовите ненужные.',
  INVALID_DAYS: 'Срок действия — от 1 до 30 дней.',
  // Права
  FORBIDDEN: 'Недостаточно прав для этого действия.',
  CANNOT_CHANGE_SELF: 'Нельзя менять собственную роль или доступ.',
  LAST_ADMIN: 'Нельзя оставить приложение без администратора.',
  USER_NOT_FOUND: 'Пользователь не найден.',
  // Профиль
  BIRTH_DATE_IN_FUTURE: 'Дата рождения не может быть в будущем.',
  INVALID_TIMEZONE: 'Неизвестный часовой пояс.',
  // Вес и замеры
  MEASURED_AT_IN_FUTURE: 'Дата и время не могут быть в будущем.',
  MEASURED_AT_TOO_OLD: 'Дата не может быть раньше 1900 года.',
  NOT_FOUND: 'Запись не найдена. Возможно, она уже удалена.',
  // Тренировки
  STARTED_AT_IN_FUTURE: 'Начало тренировки не может быть в будущем.',
  STARTED_AT_TOO_OLD: 'Дата не может быть раньше 1900 года.',
  EXERCISE_NOT_AVAILABLE: 'Это упражнение недоступно. Обновите страницу.',
  EXERCISE_TRACKING_LOCKED: 'Тип упражнения нельзя изменить: оно уже есть в тренировках, шаблонах или целях.',
  EXERCISE_IN_USE: 'Упражнение уже есть в тренировках, шаблонах или целях — его можно только отправить в архив.',
  EXERCISE_NAME_TAKEN: 'Упражнение с таким названием у вас уже есть.',
  WORKOUT_ALREADY_ACTIVE: 'Уже идёт другая тренировка. Продолжите или завершите её.',
  INCLINE_ONLY_CARDIO: 'Наклон можно указать только у кардио-упражнений.',
  INVALID_PAYLOAD: 'Некорректные данные тренировки.',
  // Цели
  GOAL_LIMIT: 'Активных целей не может быть больше 30. Завершите или удалите ненужные.',
  GOAL_EXERCISE_MISMATCH: 'Это упражнение не подходит для такой цели.',
  '23514': 'Значение вне допустимого диапазона. Проверьте введённые данные.',
  // Auth
  CURRENT_PASSWORD_WRONG: 'Текущий пароль указан неверно.',
  invalid_credentials: 'Неверная почта или пароль.',
  email_not_confirmed: 'Почта ещё не подтверждена. Проверьте письмо.',
  user_banned: 'Доступ к аккаунту приостановлен.',
  weak_password: 'Пароль слишком простой. Минимум 8 символов.',
  same_password: 'Новый пароль совпадает со старым.',
  over_request_rate_limit: 'Слишком много попыток. Подождите немного.',
  over_email_send_rate_limit: 'Письма отправляются слишком часто. Попробуйте позже.',
  email_address_invalid: 'Некорректный адрес почты.',
  user_already_exists: 'Аккаунт с такой почтой уже есть.',
  email_exists: 'Аккаунт с такой почтой уже есть.',
  session_expired: 'Сессия истекла. Войдите снова.',
  session_not_found: 'Сессия истекла. Войдите снова.',
  refresh_token_not_found: 'Сессия истекла. Войдите снова.',
  reauthentication_needed: 'Для этого действия войдите заново.',
  network: 'Нет соединения с сервером. Проверьте интернет.',
  unknown: 'Что-то пошло не так. Попробуйте ещё раз.',
}

const AUTH_CODES = new Set(['session_expired', 'session_not_found', 'refresh_token_not_found', 'PGRST301', 'PGRST303'])

interface RawError {
  code?: string
  message?: string
  status?: number
  name?: string
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err

  const e = (err ?? {}) as RawError
  const message = typeof e.message === 'string' ? e.message : ''
  const code = typeof e.code === 'string' ? e.code : ''

  // Наши коды из базы приходят в message (raise exception 'INVITE_INVALID')
  const ownCode = Object.keys(MESSAGES).find((k) => k === message || message.startsWith(k))
  if (ownCode) return new AppError(ownCode, MESSAGES[ownCode], AUTH_CODES.has(ownCode))

  if (code && MESSAGES[code]) return new AppError(code, MESSAGES[code], AUTH_CODES.has(code))

  // Ошибка триггера регистрации Supabase Auth отдаёт обобщённо
  if (/database error saving new user/i.test(message)) {
    return new AppError('INVITE_INVALID', MESSAGES.INVITE_INVALID)
  }
  if (/invalid login credentials/i.test(message)) return new AppError('invalid_credentials', MESSAGES.invalid_credentials)
  if (/email not confirmed/i.test(message)) return new AppError('email_not_confirmed', MESSAGES.email_not_confirmed)
  if (/banned/i.test(message)) return new AppError('user_banned', MESSAGES.user_banned)
  if (/jwt expired|invalid jwt|refresh token/i.test(message) || code === 'PGRST301' || code === 'PGRST303') {
    return new AppError('session_expired', MESSAGES.session_expired, true)
  }
  if (/rate limit/i.test(message)) return new AppError('over_request_rate_limit', MESSAGES.over_request_rate_limit)
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(message) || e.name === 'AuthRetryableFetchError') {
    return new AppError('network', MESSAGES.network)
  }
  if (code === '42501' || /permission denied/i.test(message)) return new AppError('FORBIDDEN', MESSAGES.FORBIDDEN)

  if (import.meta.env.DEV) console.warn('[unmapped error]', err)
  return new AppError(code || 'unknown', MESSAGES.unknown)
}

export function errorMessage(err: unknown): string {
  return toAppError(err).message
}
