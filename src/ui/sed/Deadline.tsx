import { Tasks, type Task } from '@sim/index'
import { t } from '../../content-api'

/** Один и тот же срок в ленте, очереди и карточке. Дни — календарные. */
export function Deadline({ task, day, compact = false }: { task: Task; day: number; compact?: boolean }): JSX.Element {
  const days = Tasks.waitingDays(task, day)
  const left = task.legalDeadlineDays - days
  const overdue = Tasks.isOverdue(task, day)
  const urgent = task.status !== 'closed' && left <= 1
  const label = `${t('sed.card.waits')} ${days} ${t('sed.card.of')} ${task.legalDeadlineDays} ${t('queue.waitingDays')}`
  return (
    <span className="deadline" data-urgent={urgent} data-overdue={overdue} title={label}>
      {urgent && <span aria-label={t('interruptions.urgentTask')} role="img">{overdue ? '‼' : '!'}</span>}
      {compact ? <><span className="sr-only">{t('sed.card.waits')} </span>{days}/{task.legalDeadlineDays} {t('queue.waitingDays')}</> : label}
    </span>
  )
}
