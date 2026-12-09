import { useState, type ReactNode } from 'react'
import { t } from '../content-api'
import { useGame } from '@state/store'
import { Tasks } from '@sim/index'
import { citizenAge, citizenName, portraitStage, statusLabel } from './lookup'
import { play } from '../audio/foley'
import { Avatar } from './Avatar'

/**
 * ТЗ §11.1. Постоянно видимая правая полоса. Каждый ждущий — портрет, имя, число дней.
 * Сортировка по времени ожидания, не по сроку регламента: разница между этими двумя
 * сортировками — отдельное маленькое прозрение.
 * Никаких цифр красным. Давление создаётся лицами.
 */
export function Queue({ goals }: { goals?: ReactNode }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const selectTask = useGame((s) => s.selectTask)
  const openWindow = useGame((s) => s.openWindow)
  const [collapsed, setCollapsed] = useState(false)

  const waiting = sim.tasks
    .filter((x) => x.status !== 'closed')
    .map((x) => ({ task: x, days: Tasks.waitingDays(x, sim.dayIndex) }))
    .sort((a, b) => b.days - a.days)
    .slice(0, 60)

  return (
    <aside className="queue" data-collapsed={collapsed} aria-label={t('queue.title')}>
      {!collapsed && goals}
      <header>
        {!collapsed && <span>{t('queue.title')}</span>}
        {!collapsed && <span className="mono">{waiting.length}</span>}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? t('queue.expand') : t('queue.collapse')}
        >
          {collapsed ? '‹' : '›'}
        </button>
      </header>
      {!collapsed && (
        waiting.length === 0 ? (
          <p className="empty">{t('queue.empty')}</p>
        ) : (
          <ul>
            {waiting.map(({ task, days }) => (
              <li
                key={task.id}
                tabIndex={0}
                title={`${citizenName(sim, task.citizenId)} — ${task.subject}`}
                onClick={() => { selectTask(task.id); openWindow('doc'); play('paperTake') }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    selectTask(task.id)
                    openWindow('doc')
                  }
                }}
              >
                <span className="portrait" data-stage={portraitStage(days)} aria-hidden="true">
                  <Avatar id={task.citizenId} name={citizenName(sim, task.citizenId)} age={citizenAge(sim, task.citizenId)} mood={portraitStage(days)} size={44} />
                </span>
                <span className="who">
                  <span className="name">{citizenName(sim, task.citizenId)}</span>
                  <span className="days">
                    {citizenAge(sim, task.citizenId) > 0 ? `${citizenAge(sim, task.citizenId)} · ` : ''}
                    {days} {t('queue.waitingDays')}
                    {task.status === 'waiting' && ` · ${statusLabel('waiting')}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )
      )}
    </aside>
  )
}
