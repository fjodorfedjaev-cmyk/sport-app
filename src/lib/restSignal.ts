// Сигнал «отдых закончился»: короткий звук (Web Audio, без файлов) и вибрация.
// Браузер разрешает звук только после нажатия пользователя, поэтому
// unlockAudio() вызывается из обработчиков нажатий.

let ctx: AudioContext | null = null

export function unlockAudio() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined)
  } catch {
    /* браузер без Web Audio — останемся без звука */
  }
}

/** Два коротких гудка. Если звук ещё не разрешён — тихо ничего не делаем. */
export function beep() {
  if (!ctx || ctx.state !== 'running') return
  try {
    for (const at of [0, 0.28]) {
      const start = ctx.currentTime + at
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.4, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.22)
    }
  } catch {
    /* ничего */
  }
}

export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator

export function vibrate() {
  try {
    if (canVibrate()) navigator.vibrate([250, 120, 250])
  } catch {
    /* ничего */
  }
}
