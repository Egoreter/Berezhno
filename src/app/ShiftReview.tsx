import { CONTENT, t, type Line } from '../content-api'
import { casesToFollow, caseState, breakdown, experimentResult, type Loss } from '../campaign/reflection'
import { evaluateGoal, freeChallenge } from '../campaign/goals'
import { BOARD_LIMIT, hasKanban } from '../campaign/kanban'
import { Tasks, type SimState, type Task } from '../sim'
import type { Progress } from '../campaign/progress'
import { citizenName, errorLabel, shortName } from '../ui/lookup'
import { ExperimentPlan, ExperimentResult } from './Experiment'
import { choiceDetail } from './ShiftChoice'
import './shift.css'

function caseReport(sim: SimState, task: Task): string {
  const waited = Tasks.waitingDays(task, task.closedOnDay ?? sim.dayIndex)
  const state = t(`shift.case.${caseState(sim, task)}`)
  const detail = task.status === 'returned' ? task.returnReasons.map(errorLabel).join(', ') : ''
  return `№ ${task.inNumber} · ${waited}/${task.legalDeadlineDays} ${t('summary.units.days')} · ${state} ${detail}`.trim()
}

export function handoff(sim: SimState, progress: Progress): Line[] {
  if (!sim.dayIndex) return []
  const previous = progress.results[String(sim.dayIndex)]?.decision
  const linkedId = previous?.kind === 'priority' ? previous.input.taskId : null
  // Утренний повтор или жалоба не должны подменить вчерашний номер дела.
  const open = casesToFollow(sim, sim.dayIndex - 1).filter((task) => task.status !== 'closed' || task.closedOnDay === sim.dayIndex - 1)
  const selected = sim.tasks.find((task) => task.id === linkedId) ?? (open.length ? open[(sim.dayIndex - 1) % open.length] : null)
  if (!selected) return []
  return [{ speaker: 'none', stage: t('shift.morning'), text: `${citizenName(sim, selected.citizenId)} · ${selected.subject}. ${caseReport(sim, selected)}` }]
}

export function ShiftReview({ sim, progress, onRepeat }: {
  sim: SimState; progress: Progress; onRepeat?: (loss: Loss) => void
}): JSX.Element | null {
  const day = sim.history.at(-1)
  if (!day || day.day !== sim.dayIndex) return null
  const prev = sim.history.at(-2)
  const previous = progress.previousAttempt
  const limit = hasKanban(sim) ? progress.trialLimit ?? BOARD_LIMIT : null
  const { plans, search } = breakdown(day, sim.tasks)
  const trial = progress.experiment && experimentResult(progress.experiment, sim)
  const suggested = trial?.outcome === 'tradeoff' ? trial.balance?.growth?.category : undefined
  const beforeSearch = prev && breakdown(prev).search
  const { decision, intervention, lessonFirst, lessonAttempts, lessonScore } = progress
  const cases = casesToFollow(sim)
  const unit = t('summary.units.min')
  const challenge = sim.dayIndex >= CONTENT.days.length ? evaluateGoal(freeChallenge(sim.dayIndex), { ...progress, final: true, sim }) : null
  return (
    <section className="shift-review" aria-label={t('shift.review')}>
      {challenge && <h3>{challenge.done ? '✓' : '–'} {challenge.text} · {challenge.progress}</h3>}
      {progress.experiment && trial && <ExperimentResult plan={progress.experiment} sim={sim} result={trial} />}
      <div className="review-grid">
        <section>
          <div className="kicker">{t('shift.practice')}</div>
          {lessonFirst != null && lessonScore != null && <p>
            {t('debrief.lesson')}: <b>{Math.round(lessonScore * 100)} %</b>
            {lessonAttempts != null && lessonAttempts > 1 && <>
              {' · '}{t('shift.learn')}: {Math.round(lessonFirst * 100)} % · {t('shift.attempts')}: {lessonAttempts}
            </>}
          </p>}
          {decision && <p><b>{t('shift.choice')}:</b> {t(`shift.${decision.kind}`)} · {choiceDetail(decision, sim)} {decision.spent > 0 && `· ${decision.spent} ${unit}`}
            {decision.saved != null && <><br />{t('panels.dept.saved')}: {decision.saved} {unit}</>}
          </p>}
          {intervention && <p>{CONTENT.approverById.get(intervention.actor)?.name} · {t('panels.dept.spent')}: {intervention.spent} {unit} · {t('panels.dept.saved')}: {intervention.saved} {unit}</p>}
          {search != null && <p>{t('shift.search')}: <b>{search} {unit}</b>{beforeSearch != null && <> · {t('shift.yesterday')}: {beforeSearch} {unit}</>}</p>}
          {day.closed === 0 && day.valueMinutes > 0 && <p>{t('shift.noDelivery')}</p>}
          {limit !== null && !previous && <p>{t('panels.kanban.limitEnd')}: <b>{limit}</b> · {t('panels.kanban.peak')}: <b>{sim.maxWipToday}</b></p>}
          {previous && <table className="replay-table">
            <thead><tr><th>{t('shift.result')}</th><th>{t('shift.replay')}</th><th>{t('shift.now')}</th></tr></thead>
            <tbody>
              <tr><th>{t('panels.kanban.duration')} · {unit}</th><td>{previous.minutes ?? '—'}</td><td>{day.totalMinutes}</td></tr>
              {limit !== null && <tr><th>{t('panels.kanban.limitEnd')}</th><td>{previous.trialLimit ?? '—'}</td><td>{limit}</td></tr>}
              <tr><th>{t('summary.metrics.closed')}</th><td>{previous.closed}</td><td>{day.closed}</td></tr>
              {(day.route.sent > 0 || !!previous.routePlan?.sent) && <>
                <tr><th>{t('summary.route.sent')}</th><td>{previous.routePlan?.sent ?? '—'}</td><td>{day.route.sent}</td></tr>
                <tr><th>{t('shift.routePlan')} · {unit}</th><td>{previous.routePlan?.sent ? previous.routePlan.waitMinutes : '—'}</td><td>{day.route.sent ? day.route.waitMinutes : '—'}</td></tr>
              </>}
              <tr><th>{t('summary.metrics.va')}</th><td>{Math.round(previous.va * 100)} %</td><td>{Math.round(day.va * 100)} %</td></tr>
              <tr><th>{t('panels.kanban.peak')}</th><td>{previous.peakWip ?? '—'}</td><td>{sim.maxWipToday}</td></tr>
              <tr><th>{t('summary.metrics.leadTime')} · {t('summary.units.days')}</th><td>{previous.closed ? previous.leadDays?.toFixed(1) : '—'}</td><td>{day.closed ? day.leadTimeAvgDays.toFixed(1) : '—'}</td></tr>
            </tbody>
          </table>}
        </section>
        <section>
          <div className="kicker">{t('shift.test')}</div>
          {!plans.length && <p>{t(day.totalMinutes ? 'shift.noLoss' : 'shift.noTime')}</p>}
          <ExperimentPlan day={day} plans={plans} suggested={suggested} onRepeat={onRepeat} />
        </section>
      </div>
      {cases.length > 0 && <details className="case-tracker" open={sim.dayIndex === 0}>
        <summary>{t('shift.cases')} · {cases.length}</summary>
        {cases.map((task) => <p key={task.id}><b>{shortName(citizenName(sim, task.citizenId))}</b> · {task.subject}<br />{caseReport(sim, task)}</p>)}
      </details>}
    </section>
  )
}
