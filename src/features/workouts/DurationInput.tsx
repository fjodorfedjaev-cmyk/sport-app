import type { InputHTMLAttributes } from 'react'

// Поле времени «чч:мм:сс» в стиле таймера: цифры набираются справа налево
// (1 → 00:00:01, 130 → 00:01:30, 13000 → 01:30:00). Работает с цифровой клавиатурой.

const MAX_DIGITS = 6

export function digitsToClock(digits: string): string {
  if (!digits) return ''
  const p = digits.padStart(MAX_DIGITS, '0').slice(-MAX_DIGITS)
  return `${p.slice(0, 2)}:${p.slice(2, 4)}:${p.slice(4)}`
}

export function digitsToSeconds(digits: string): number | null {
  if (!digits) return null
  const p = digits.padStart(MAX_DIGITS, '0').slice(-MAX_DIGITS)
  const sec = Number(p.slice(0, 2)) * 3600 + Number(p.slice(2, 4)) * 60 + Number(p.slice(4))
  return sec > 0 ? sec : null
}

export function secondsToDigits(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return ''
  const s = Math.round(sec)
  const h = Math.min(99, Math.floor(s / 3600))
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}${String(r).padStart(2, '0')}`.replace(/^0+/, '')
}

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Только цифры, без двоеточий */
  digits: string
  onDigits: (digits: string) => void
}

export function DurationInput({ digits, onDigits, placeholder = 'чч:мм:сс', ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={digitsToClock(digits)}
      onChange={(e) => {
        const next = e.target.value.replace(/\D/g, '').replace(/^0+/, '')
        if (next.length > MAX_DIGITS) return
        onDigits(next)
        const el = e.target
        requestAnimationFrame(() => {
          const end = el.value.length
          el.setSelectionRange(end, end)
        })
      }}
    />
  )
}
