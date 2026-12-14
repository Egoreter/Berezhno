import { useState, type ReactNode } from 'react'
import { t } from '../content-api'
import { useGame } from '@state/store'
import { Tasks } from '@sim/index'
import { citizenAge, citizenName, portraitStage, statusLabel } from './lookup'
import { Avatar } from './Avatar'
import { Deadline } from './sed/Deadline'
import { openDocument } from './sed/openDocument'

/**
 * ТЗ §11.1. Постоянно видимая правая полоса. Каждый ждущий — портрет, имя, число дней.
 * Сортировка по времени ожидания, не по сроку регламента: разница между этими двумя
 * сортировками — отдельное маленькое прозрение.
 * Никаких цифр красным. Давление создаётся лицами.
 */
export function Queue({ goals, notices }: { goals?: ReactNode; notices?: ReactNode }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const selected = useGame((s) => s.selectedTaskId)
  const [collapsed, setCollapsed] = useState(false)

  const waiting = sim.tasks
    .filter((x) => x.status !== 'closed')
    .map((x) => ({ task: x, days: Tasks.waitingDays(x, sim.dayIndex) }))
    .sort((a, b) => b.days - a.days || a.task.inNumber - b.task.inNumber)

  return (
    <aside className="queue" data-collapsed={collapsed} aria-label={t('queue.title')}>
      {!collapsed && goals}
      <header>
        {!collapsed && <span>{t('queue.title')}</span>}
        {!collapsed && <span className="mono">{waiting.length}</span>}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('queue.expand') : t('queue.collapse')}
        >
          {collapsed ? '‹' : '›'}
        </button>
      </header>
      {notices}
      {!collapsed && (
        waiting.length === 0 ? (
          <p className="empty">{t('queue.empty')}</p>
        ) : (
          <ul>
            {waiting.map(({ task, days }) => {
              const name = citizenName(sim, task.citizenId)
              const age = citizenAge(sim, task.citizenId)
              const mood = portraitStage(days)
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    title={`${name} — ${task.subject}`}
                    aria-current={selected === task.id ? 'true' : undefined}
                    onClick={() => openDocument(task.id)}
                  >
                    <span className="portrait" data-stage={mood} aria-hidden="true">
                      <Avatar id={task.citizenId} name={name} age={age} mood={mood} size={44} />
                    </span>
                    <span className="who">
                      <span className="name">{name}</span>
                      <span className="subject">{task.subject}</span>
                      <span className="days">
                        <Deadline task={task} day={sim.dayIndex} compact />
                        {task.status !== 'new' && ` · ${statusLabel(task.status)}`}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )
      )}
    </aside>
  )
}
