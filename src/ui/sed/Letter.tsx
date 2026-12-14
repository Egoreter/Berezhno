import { useGame } from '@state/store'
import { Tasks, dateOf, type Task } from '@sim/index'
import { CONTENT, t, type RegulationDef } from '../../content-api'
import { play } from '../../audio/foley'
import { errorLabel, formatDate } from '../lookup'

export function Letter({ task, locked, reg }: { task: Task; locked: boolean; reg?: RegulationDef }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const markable = Tasks.canMarkRequest(sim, task)
  const first = sim.dayIndex === 0 && !sim.tasks.some((x) => x.id !== task.id && x.answerSentence !== null)
  const kind = CONTENT.docKindById.get(task.docKindId)

  return (
    <>
      {task.status === 'returned' && task.returnReasons.length > 0 && (
        <div className="return-note">
          <b>{t('sed.card.returnedBecause')}:</b> {task.returnReasons.map(errorLabel).join('; ')}
          {task.returnReasons.includes('missingApproval') && (
            <div>
              {t('sed.route.missed')}:{' '}
              {task.routeSkipped
                .filter((a) => Tasks.stepOf(task, a)?.value !== 'waste')
                .map((a) => CONTENT.approverById.get(a)?.name ?? a)
                .join(', ')}
            </div>
          )}
        </div>
      )}
      <article className="sheet" data-step="mark" tabIndex={-1} aria-label={t('sed.card.body')}>
        {task.status === 'returned' && <div className="stamp">{t('errors.returnedTitle')}</div>}
        {task.status === 'closed' && <div className="stamp">{t('sed.status.closed')}</div>}
        <dl className="req">
          <dt>{t('sed.card.incoming')}</dt>
          <dd className="mono">{task.inNumber} от {formatDate(dateOf(Math.max(0, task.registeredDay)))}</dd>
          <dt>{t('sed.colKind')}</dt>
          <dd>{kind?.title ?? task.docKindId}</dd>
        </dl>
        {markable && task.answerSentence === null && (
          <p className="mark-hint">{first ? t('sed.card.markHint') : t('sed.card.marked')}</p>
        )}
        <div className="body" data-markable={markable}>
          {Tasks.sentencesOf(task.body).map((text, i) => {
            const marked = task.answerSentence === i
            return markable ? (
              <button
                key={i} type="button" className="phrase" data-marked={marked} aria-pressed={marked}
                onClick={() => {
                  if (marked) return
                  dispatch({ t: 'markRequest', taskId: task.id, sentence: i })
                  play('clickPen')
                }}
              >{text}</button>
            ) : <span key={i} className="phrase" data-marked={marked}>{text} </span>
          })}
        </div>
        <div className="fold" />
      </article>
      {reg && (
        <section className="basis" data-step="basis" tabIndex={-1} aria-label={t('sed.card.basis')}>
          <div className="section-title">{t('sed.card.basis')} · {reg.shortTitle}</div>
          {!locked && <p className="hint">{t('sed.card.basisHint')}</p>}
          {reg.clauses.map((c) => {
            const chosen = task.basisRef === `${reg.id}#${c.num}`
            return (
              <button
                key={c.num} type="button" className="clause" aria-pressed={chosen} disabled={locked || !Tasks.allowsBasis(sim, task, reg.id, c.num)}
                onClick={() => {
                  if (chosen) return
                  dispatch({ t: 'findBasis', taskId: task.id, regulationId: reg.id, clause: c.num })
                  play('pageTurn')
                }}
              >
                <span className="num">п. {c.num}</span>
                <span>{c.text}</span>
              </button>
            )
          })}
        </section>
      )}
    </>
  )
}
