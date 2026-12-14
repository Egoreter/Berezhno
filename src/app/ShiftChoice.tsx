import { useLayoutEffect, useRef } from 'react'
import { CONTENT, t } from '../content-api'
import { formatClock, Tasks, type SimState } from '../sim'
import type { Option } from '../campaign/choices'
import { useCampaign } from '../state/campaign'
import { citizenName, shortName } from '../ui/lookup'
import './shift.css'

export function choiceDetail(option: Option, sim: SimState): string {
  switch (option.kind) {
    case 'priority': {
      const task = sim.tasks.find((x) => x.id === option.input.taskId)
      if (!task) return ''
      const waited = Tasks.waitingDays(task, task.closedOnDay ?? sim.dayIndex)
      return `№ ${task.inNumber} · ${shortName(citizenName(sim, task.citizenId))} · ${waited}/${task.legalDeadlineDays} ${t('summary.units.days')}`
    }
    case 'help': return CONTENT.approverById.get(option.input.actor)?.name ?? ''
    case 'invest': {
      const node = CONTENT.kaizenById.get(option.input.nodeId)
      return node ? `${node.title} · ${node.costKP} KP · ${node.costInfluence} ${t('map.influence')}` : ''
    }
    case 'tidy': return sim.files.find((file) => file.id === option.input.fileId)?.name ?? ''
    case 'keep': return ''
  }
}

function consequence(option: Option) {
  switch (option.kind) {
    case 'invest': return CONTENT.kaizenById.get(option.input.nodeId)?.description
    case 'help': return `${CONTENT.balance.dept.relieveMinutes} ${t('summary.units.min')}. ${t('shift.helpHint')}`
    case 'priority': return t('shift.focusHint')
    case 'tidy': return t('shift.tidyHint')
    case 'keep': return t('shift.keepHint')
  }
}

export function ShiftChoice({ options, sim }: { options: Option[]; sim: SimState }): JSX.Element {
  const decide = useCampaign((s) => s.decide)
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal?.()
    return () => dialog.close?.()
  }, [])
  return (
    <dialog className="shift-choice" ref={ref} aria-labelledby="choice-title"
      onKeyDown={(e) => e.stopPropagation()} onCancel={(e) => { e.preventDefault(); decide('keep') }}>
      <div className="kicker">{t('shift.kicker')} · {formatClock(sim.tick)}</div>
      <h2 id="choice-title">{t('shift.title')}</h2>
      <p>{t('shift.timeStopped')}</p>
      <div className="decision-grid">
        {options.map((option) => (
          <button type="button" key={option.kind} data-choice={option.kind} onClick={() => decide(option.kind)}>
            <b>{t(`shift.${option.kind}`)}</b>
            <span>{choiceDetail(option, sim)}</span>
            <small>{consequence(option)}</small>
          </button>
        ))}
      </div>
    </dialog>
  )
}
