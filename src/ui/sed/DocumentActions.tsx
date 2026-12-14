import { useGame } from '@state/store'
import { useCampaign } from '@state/campaign'
import { boardLoad, hasKanban } from '../../campaign/kanban'
import { availableTemplates, modifiersOf, Tasks, type Task } from '@sim/index'
import { CONTENT, t } from '../../content-api'
import { play } from '../../audio/foley'
import type { Step } from './DocumentCard'

export function DocumentActions({ task, current }: { task: Task; current: Step | null }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const pulse = useGame((s) => s.pulse)
  const openWindow = useGame((s) => s.openWindow)
  const trial = useCampaign((s) => s.progress.trialLimit)
  const templates = availableTemplates(sim, task.docKindId).filter((id) => id !== 'tpl_blank')
  // Старый бланк остаётся на столе, но никогда не становится рекомендацией.
  const preferred = templates.find((id) => !CONTENT.templateById.get(id)?.stale) ?? null
  const block = task.composed && Tasks.sendBlock(sim, task, modifiersOf(sim), true)
  const compose = (templateId: string | null): void => {
    dispatch({ t: 'compose', taskId: task.id, templateId })
    play(templateId ? 'paperTake' : 'keyTap')
  }
  const send = (direct: boolean): void => {
    dispatch({ t: direct ? 'signAndSend' : 'sendToVisa', taskId: task.id })
    play('stamp')
    pulse('stamp')
  }

  if (task.status === 'closed' || task.status === 'waiting') {
    return (
      <div className="actions">
        <span role="status">{t(`sed.status.${task.status}`)}</span>
        <button type="button" className="primary" data-step="send" onClick={() => openWindow('sed')}>← {t('panels.kanban.todo')}</button>
      </div>
    )
  }

  const load = hasKanban(sim) && !Tasks.inMyWork(task) ? boardLoad(sim, trial) : null
  return (
    <div className="actions">
      {load?.full && <div className="wip-notice">
        <span role="status"><b>{load.departmentFull
          ? `${t('panels.kanban.department')}: ${load.department}/${load.departmentLimit}`
          : `${t('panels.kanban.doing')}: ${load.personal}/${load.limit}`}</b> · {t('panels.kanban.exception')}</span>
        <button type="button" onClick={() => openWindow('kanban')}>{t('panels.kanban.back')}</button>
      </div>}
      {!task.composed && [null, ...templates].map((id) => (
        <button
          key={id ?? 'blank'} type="button" data-step={preferred === id ? 'compose' : undefined}
          className={preferred === id && current === 'compose' ? 'primary' : undefined}
          onClick={() => compose(id)}
        >{id ? CONTENT.templateById.get(id)?.title : t('sed.actions.compose')}</button>
      ))}
      {task.composed && (
        <>
          <button type="button" className={current === 'check' ? 'primary' : undefined} disabled={task.propsChecked}
            onClick={() => { dispatch({ t: 'checkProps', taskId: task.id }); play('clickPen') }}>
            {t('sed.actions.checkProps')}
          </button>
          <button type="button" data-step="send" disabled={block === 'attachment'} className={current === 'send' ? 'primary' : undefined} onClick={() => send(false)}>
            {t('sed.actions.sendToVisa')}
          </button>
          <button type="button" className="quiet" disabled={!!block} title={t('sed.route.direct')} onClick={() => send(true)}>
            {t('sed.actions.sign')}
          </button>
          {block && <span className="form-block" role="status">{t(`shift.block.${block}`)}</span>}
        </>
      )}
      {task.status !== 'inWork' && task.status !== 'returned' && (
        <button type="button" className="quiet" onClick={() => { dispatch({ t: 'takeToWork', taskId: task.id }); play('drawer') }}>
          {t(Tasks.inMyWork(task) ? 'panels.kanban.resume' : 'sed.actions.takeToWork')}
        </button>
      )}
      <button type="button" className="quiet" disabled={task.status === 'deferred'} onClick={() => { dispatch({ t: 'defer', taskId: task.id }); play('paperDrop') }}>
        {t('sed.actions.defer')}
      </button>
    </div>
  )
}
