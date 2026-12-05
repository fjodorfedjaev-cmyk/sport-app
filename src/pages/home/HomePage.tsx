import { LuLayoutGrid, LuSlidersHorizontal } from 'react-icons/lu'
import { useAccount } from '@/app/providers/AuthProvider'
import { ButtonLink, EmptyState } from '@/components/ui'
import { resolveDashboard } from '@/features/dashboard/layout'
import { formatToday, greeting } from '@/lib/format'

export default function HomePage() {
  const { profile, settings } = useAccount()
  const cards = resolveDashboard(settings.dashboard_cards).filter((c) => c.visible)
  const firstName = profile.display_name.split(/\s+/)[0]

  return (
    <div className="home">
      <div className="home__hello">
        <div>
          <p className="home__date muted">{formatToday()}</p>
          <h1>
            {greeting()}, {firstName}
          </h1>
        </div>
        <ButtonLink to="/settings/dashboard" variant="ghost" size="sm" icon={<LuSlidersHorizontal size={18} />} className="home__customize">
          <span className="sr-only">Настроить главную</span>
        </ButtonLink>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          icon={<LuLayoutGrid size={24} />}
          title="Все карточки скрыты"
          text="Включите нужные карточки в настройках главной страницы."
          action={
            <ButtonLink to="/settings/dashboard" variant="secondary" size="sm">
              Настроить
            </ButtonLink>
          }
        />
      ) : (
        <div className="dashboard">
          {cards.map(({ def }) => (
            <div key={def.id} className={`dashboard__item dashboard__item--${def.size}`}>
              <def.component />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
