import { useState } from 'react'
import { createPortal } from 'react-dom'
import { LuPencil, LuTimer } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { formatMinSec } from '@/lib/format'
import { RestTimeModal } from './RestTimeForm'
import { REST_STEP_MS, useRestClock, useRestTimer, type Rest } from './RestTimerContext'

interface Props {
  workoutId: string
  /** Время отдыха ещё не выбрано, а подход отмечен — спросить */
  asking: boolean
  onAskingChange: (asking: boolean) => void
}

/** Отдых внизу экрана тренировки: кнопка «Отдых», а пока он идёт — панель с отсчётом. */
export function RestPanel({ workoutId, asking, onAskingChange }: Props) {
  const { settings } = useAccount()
  const { rest, start, shift } = useRestTimer()
  const [editing, setEditing] = useState(false)
  const seconds = settings.rest_seconds
  const running = rest?.workoutId === workoutId ? rest : null

  const saved = (next: number) => {
    if (asking) start(workoutId, next)
    // Отдых уже идёт — сдвигаем конец на разницу; после нуля не трогаем
    else if (running && seconds !== null && running.endsAt > Date.now()) shift((next - seconds) * 1000)
    onAskingChange(false)
    setEditing(false)
  }

  return (
    <>
      {/* В body: у страницы есть анимация появления, внутри неё position: fixed не работает */}
      {createPortal(
        running ? (
          <Running rest={running} onEdit={() => setEditing(true)} />
        ) : (
          <div className="rest-idle">
            {seconds !== null && (
              <button type="button" className="rest-edit" aria-label="Изменить время отдыха" onClick={() => setEditing(true)}>
                <LuPencil size={18} />
              </button>
            )}
            <button type="button" className="rest-start" onClick={() => (seconds === null ? onAskingChange(true) : start(workoutId, seconds))}>
              <LuTimer size={20} aria-hidden="true" />
              <span>Отдых {seconds !== null && <span className="num">{formatMinSec(seconds)}</span>}</span>
            </button>
          </div>
        ),
        document.body,
      )}
      <RestTimeModal
        open={asking || editing}
        submitLabel={asking ? 'Начать отдых' : 'Сохранить'}
        onClose={() => {
          onAskingChange(false)
          setEditing(false)
        }}
        onSaved={saved}
      />
    </>
  )
}

function Running({ rest, onEdit }: { rest: Rest; onEdit: () => void }) {
  const { shift, clear } = useRestTimer()
  const { over, text } = useRestClock(rest)
  return (
    <section className={`rest-panel${over ? ' is-over' : ''}`} aria-label="Отдых между подходами">
      <button type="button" className="rest-panel__clock" onClick={onEdit} aria-label="Изменить время отдыха">
        <span className="rest-panel__label">
          {over ? 'Сверх нормы' : 'Отдых'} <LuPencil size={11} aria-hidden="true" />
        </span>
        <span className="rest-panel__time num" role="timer">
          {text}
        </span>
      </button>
      {!over && (
        <button type="button" className="rest-panel__btn" onClick={() => shift(-REST_STEP_MS)} aria-label="Убавить 15 секунд">
          −15 с
        </button>
      )}
      <button type="button" className="rest-panel__btn" onClick={() => shift(REST_STEP_MS)} aria-label="Добавить 15 секунд">
        +15 с
      </button>
      <button type="button" className="rest-panel__btn" onClick={clear}>
        Пропустить
      </button>
    </section>
  )
}
