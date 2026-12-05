import { LuCompass } from 'react-icons/lu'
import { ButtonLink, EmptyState } from '@/components/ui'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <EmptyState
        icon={<LuCompass size={26} />}
        title="Страница не найдена"
        text="Такой страницы нет или у вас нет к ней доступа."
        action={
          <ButtonLink to="/" variant="secondary" size="sm">
            На главную
          </ButtonLink>
        }
      />
    </div>
  )
}
