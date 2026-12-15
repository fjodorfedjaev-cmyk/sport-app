export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator

/** Сигнал «отдых закончился». Где вибрации нет (iPhone) — тихо ничего не делаем. */
export function vibrate() {
  try {
    if (canVibrate()) navigator.vibrate([250, 120, 250])
  } catch {
    /* ничего */
  }
}
