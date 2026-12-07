import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { LuEye, LuEyeOff } from 'react-icons/lu'

interface FieldProps {
  label: string
  hint?: string
  error?: string | null
  children: (id: string, describedBy: string | undefined) => ReactNode
}

/** Обёртка поля: подпись, подсказка, ошибка, связка aria. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id, describedBy)}
      {hint && !error && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={errId} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string
  hint?: string
  error?: string | null
  suffix?: string
}

export function TextField({ label, hint, error, suffix, className, ...rest }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <div className={['input-wrap', suffix && 'input-wrap--suffix', className].filter(Boolean).join(' ')}>
          <input id={id} className="input" aria-invalid={!!error || undefined} aria-describedby={describedBy} {...rest} />
          {suffix && <span className="input-suffix">{suffix}</span>}
        </div>
      )}
    </Field>
  )
}

export function PasswordField({ label, hint, error, ...rest }: Omit<TextFieldProps, 'type' | 'suffix'>) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <div className="input-wrap input-wrap--action">
          <input id={id} type={shown ? 'text' : 'password'} className="input" aria-invalid={!!error || undefined} aria-describedby={describedBy} {...rest} />
          <button type="button" className="input-action" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}>
            {shown ? <LuEyeOff size={18} /> : <LuEye size={18} />}
          </button>
        </div>
      )}
    </Field>
  )
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string
  hint?: string
  error?: string | null
  options: { value: string; label: string }[]
}

export function SelectField({ label, hint, error, options, ...rest }: SelectFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <div className="input-wrap input-wrap--select">
          <select id={id} className="input" aria-invalid={!!error || undefined} aria-describedby={describedBy} {...rest}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </Field>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
  /** Подпись только для экранных чтецов (например, переключатель периода графика) */
  hideLabel?: boolean
}

/** Переключатель из 2–4 вариантов (единицы измерения и т.п.). */
export function Segmented<T extends string>({ label, value, options, onChange, disabled, hideLabel }: SegmentedProps<T>) {
  return (
    <div className={`segmented-field${hideLabel ? ' segmented-field--bare' : ''}`}>
      <span className={hideLabel ? 'sr-only' : 'field__label'}>{label}</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className={`segmented__item${value === o.value ? ' is-active' : ''}`}
            onClick={() => value !== o.value && onChange(o.value)}
            disabled={disabled}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch${checked ? ' is-on' : ''}`} onClick={() => onChange(!checked)} disabled={disabled}>
      <span className="switch__thumb" />
    </button>
  )
}
