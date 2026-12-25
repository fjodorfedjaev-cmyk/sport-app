import type { ComponentType } from 'react'
import type { IconType } from 'react-icons'
import { LuChevronLeft, LuDatabase, LuDumbbell, LuKeyRound, LuLayoutGrid, LuLogOut, LuRuler, LuScanLine, LuUser, LuUserCog } from 'react-icons/lu'
import { Link } from '@/app/router'
import type { PageProps } from '@/app/routes'
import { useAuth } from '@/app/providers/AuthProvider'
import { List, ListRow, PageHeader } from '@/components/ui'
import { UnitsSection } from './sections/UnitsSection'
import { WorkoutSection } from './sections/WorkoutSection'
import { DashboardSection } from './sections/DashboardSection'
import { MeasurementsSection } from './sections/MeasurementsSection'
import { AccountSection } from './sections/AccountSection'
import { SecuritySection } from './sections/SecuritySection'
import { DataSection } from './sections/DataSection'

// Разделы настроек. Новый раздел = компонент + строка в SECTIONS.
interface SettingsSection {
  id: string
  title: string
  subtitle: string
  icon: IconType
  component?: ComponentType
  to?: string
}

const SECTIONS: SettingsSection[] = [
  { id: 'profile', title: 'Профиль', subtitle: 'Имя, фото, рост, часовой пояс', icon: LuUser, to: '/profile' },
  { id: 'units', title: 'Единицы измерения', subtitle: 'Вес, длина, расстояние, время', icon: LuRuler, component: UnitsSection },
  { id: 'workout', title: 'Тренировка', subtitle: 'Время отдыха, вибрация, экран, ИИ-разбор', icon: LuDumbbell, component: WorkoutSection },
  { id: 'measurements', title: 'Замеры тела', subtitle: 'Какие замеры показывать в форме', icon: LuScanLine, component: MeasurementsSection },
  { id: 'dashboard', title: 'Главная страница', subtitle: 'Какие карточки показывать и в каком порядке', icon: LuLayoutGrid, component: DashboardSection },
  { id: 'account', title: 'Аккаунт', subtitle: 'Почта, выход из аккаунта', icon: LuUserCog, component: AccountSection },
  { id: 'security', title: 'Безопасность', subtitle: 'Пароль и сеансы', icon: LuKeyRound, component: SecuritySection },
  { id: 'data', title: 'Личные данные', subtitle: 'Скачать или удалить данные', icon: LuDatabase, component: DataSection },
]

export default function SettingsPage({ params }: PageProps) {
  const { signOut } = useAuth()
  const active = SECTIONS.find((s) => s.id === params.section && s.component)
  const Content = active?.component

  return (
    <div className={`settings${active ? ' has-section' : ''}`}>
      <div className="settings__nav">
        <PageHeader title="Настройки" />
        <List>
          {SECTIONS.map((s) => (
            <div key={s.id} className={active?.id === s.id ? 'is-current' : undefined}>
              <ListRow icon={<s.icon size={18} />} title={s.title} subtitle={s.subtitle} to={s.to ?? `/settings/${s.id}`} />
            </div>
          ))}
        </List>
        <List>
          <button type="button" className="list-row list-row--button" onClick={() => void signOut()}>
            <span className="list-row__icon is-danger" aria-hidden="true">
              <LuLogOut size={18} />
            </span>
            <span className="list-row__text">
              <span className="list-row__title is-danger">Выйти из аккаунта</span>
            </span>
          </button>
        </List>
        <p className="settings__version muted">Ур. Бога · версия {__APP_VERSION__}</p>
      </div>

      <div className="settings__content">
        {active && Content ? (
          <section aria-labelledby="settings-title">
            <Link to="/settings" className="back-link">
              <LuChevronLeft size={18} /> Настройки
            </Link>
            <h1 id="settings-title" className="settings__title">
              {active.title}
            </h1>
            <Content key={active.id} />
          </section>
        ) : (
          <div className="settings__placeholder muted">Выберите раздел слева</div>
        )}
      </div>
    </div>
  )
}
