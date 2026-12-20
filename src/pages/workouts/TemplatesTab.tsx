import { LuLayoutTemplate, LuPlay, LuPlus } from 'react-icons/lu'
import { Link, navigate } from '@/app/router'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useActiveWorkout } from '@/features/workouts/ActiveWorkoutContext'
import { useAsync } from '@/hooks/useAsync'
import { useDataChange } from '@/lib/dataEvents'
import { plural } from '@/lib/format'
import { listTemplates } from '@/services/templates.service'

export default function TemplatesTab() {
  const { openStart } = useActiveWorkout()
  const { data, error, loading, reload } = useAsync(listTemplates, [])
  useDataChange('templates', () => void reload())

  const create = (
    <Button icon={<LuPlus size={18} />} onClick={() => navigate('/template/new')}>
      Новый шаблон
    </Button>
  )

  if (loading && !data) {
    return (
      <div className="form-stack" aria-busy="true" aria-label="Загрузка">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} height={96} radius={14} />
        ))}
      </div>
    )
  }
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />
  if (!data?.length) {
    return (
      <EmptyState
        icon={<LuLayoutTemplate size={26} />}
        title="Шаблонов нет"
        text="Создайте шаблон с упражнениями и подходами или сохраните готовую тренировку как шаблон — потом её можно начать в одно касание."
        action={create}
      />
    )
  }

  return (
    <div className="workouts-tab">
      <div className="tab-actions">{create}</div>
      <ul className="tpl-list">
        {data.map((t) => (
          <li key={t.id} className="tpl-card">
            <Link to={`/template/${t.id}`} className="tpl-card__main">
              <span className="tpl-card__name">{t.name}</span>
              <span className="tpl-card__meta">
                {t.exercises.length} {plural(t.exercises.length, 'упражнение', 'упражнения', 'упражнений')}
                {t.exercises.length > 0 && ': ' + t.exercises.map((e) => e.exercise.name).join(', ')}
              </span>
            </Link>
            <Button size="sm" icon={<LuPlay size={16} />} onClick={() => openStart({ kind: 'template', template: t })} disabled={!t.exercises.length}>
              Начать
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
