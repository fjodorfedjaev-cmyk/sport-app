import { createPortal } from 'react-dom'
import { LuTimer } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { formatMinSec } from '@/lib/format'
import { REST_STEP_MS, useRestClock, useRestTimer, type Rest } from './RestTimerContext'

/** Отдых внизу экрана тренировки: кнопка «Отдых», а пока он идёт — панель с отсчётом. */
export function RestPanel({ workoutId }: { workoutId: string }) {
  const { settings } = useAccount()
  const { rest, start } = useRestTimer()
  // В body: у страницы есть анимация появления, внутри неё position: fixed не работает
  return createPortal(
    rest?.workoutId === workoutId ? (
      <Running rest={rest} />
    ) : (
      <button type="button" className="rest-start" onClick={() => start(workoutId)}>
        <LuTimer size={20} aria-hidden="true" />
        <span>
          Отдых <span className="num">{formatMinSec(settings.rest_seconds)}</span>
        </span>
      </button>
    ),
    document.body,
  )
}

function Running({ rest }: { rest: Rest }) {
  const { shift, clear } = useRestTimer()
  const { over, text } = useRestClock(rest)
  return (
    <section className={`rest-panel${over ? ' is-over' : ''}`} aria-label="Отдых между подходами">
      <div className="rest-panel__clock">
        <span className="rest-panel__label">{over ? 'Сверх нормы' : 'Отдых'}</span>
        <span className="rest-panel__time num" role="timer">
          {text}
        </span>
      </div>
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
