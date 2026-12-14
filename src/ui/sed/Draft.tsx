import { useGame } from '@state/store'
import { Tasks, dateOf, type DraftField, type Task } from '@sim/index'
import { CONTENT, t, type RegulationDef } from '../../content-api'
import { play } from '../../audio/foley'
import { citizenName, formatDate, shortName } from '../lookup'
import { DraftReview } from './DraftReview'

export function Draft({ task, reg }: { task: Task; reg?: RegulationDef }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const locked = task.status === 'waiting' || task.status === 'closed'
  const name = citizenName(sim, task.citizenId)
  const regDay = Math.max(0, task.registeredDay)
  const sentences = Tasks.sentencesOf(task.body)
  const chosenClause = task.basisRef?.split('#')[1]

  // Как выглядит описка: чужая фамилия, дата входящего вместо сегодняшней, пустое приложение.
  const g = CONTENT.generator
  const wrongName = `${g.surnames[task.inNumber % g.surnames.length]} ${g.namesF[task.inNumber % g.namesF.length]![0]}. ${g.patronymicsM[task.inNumber % g.patronymicsM.length]![0]}.`
  const wrongDate = formatDate(dateOf(regDay === sim.dayIndex ? sim.dayIndex + 1 : regDay))
  const slip = (field: DraftField, right: string, wrong: string): JSX.Element => {
    const k = Tasks.DRAFT_SLIPS[field]
    const fixed = task.fixedSlips.includes(k)
    const isWrong = task.errors.some((e) => e.kind === k)
    const automatic = !isWrong && sim.devices?.includes(Tasks.DRAFT_DEVICES[field])
    return (
      <button
        type="button"
        className="slip"
        disabled={locked || fixed || automatic}
        title={t(automatic ? 'shift.auto' : 'sed.card.draftFixHint')}
        onClick={() => { dispatch({ t: 'fixDraft', taskId: task.id, field }); play('clickPen') }}
      >
        {fixed ? <><s>{wrong}</s> <span className="fix">{right}</span></> : isWrong ? wrong : right}
      </button>
    )
  }

  return (
    <article className="sheet draft" data-step="check" tabIndex={-1} aria-label={t('sed.card.draft')}>
      {task.propsChecked && <div className="stamp ok">{t('sed.card.draftChecked')}</div>}
      <div className="section-title">{t('sed.card.draft')}</div>
      {!locked && <DraftReview task={task} />}
      {!locked && <p className="hint">{t('sed.card.draftFixHint')}</p>}
      <dl className="req">
        <dt>{t('sed.card.draftTo')}</dt>
        <dd>{slip('addressee', shortName(name), wrongName)}</dd>
        <dt>{t('sed.card.draftDate')}</dt>
        <dd className="mono">{slip('date', formatDate(dateOf(sim.dayIndex)), wrongDate)}</dd>
        <dt>{t('sed.card.draftQuestion')}</dt>
        <dd>{task.answerSentence !== null ? `«${sentences[task.answerSentence] ?? ''}»` : t('sed.card.notMarked')}</dd>
        <dt>{t('sed.card.draftBasis')}</dt>
        <dd>{chosenClause && reg ? `п. ${chosenClause} · ${reg.shortTitle}` : t('sed.card.basisEmpty')}</dd>
        {Tasks.slipFields(task).includes('attachment') && (
          <>
            <dt>{t('sed.card.draftAttachment')}</dt>
            <dd>{slip('attachment', t('sed.card.draftAttachmentValue'), t('sed.card.draftNone'))}</dd>
          </>
        )}
      </dl>
    </article>
  )
}
