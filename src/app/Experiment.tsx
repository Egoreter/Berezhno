import { useState } from 'react'
import { t } from '../content-api'
import { caseState, leadingActivity, type experimentResult, type Experiment, type Loss } from '../campaign/reflection'
import { Metrics, type DayMetrics, type SimState } from '../sim'
import { categoryLabel, citizenName, detailLabel, shortName, statusLabel } from '../ui/lookup'
import { openDocument } from '../ui/sed/openDocument'
import './experiment.css'

function target(plan: Experiment): string {
  return `${t('shift.trial.less')} ${plan.before} ${t('summary.units.min')}`
}

const minutes = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })

/** В свободной смене доступен разбор, но нет отката к её началу. */
export function ExperimentPlan({ day, plans, suggested, onRepeat }: {
  day: DayMetrics; plans: Experiment[]; suggested?: Loss; onRepeat?: (loss: Loss) => void
}): JSX.Element | null {
  const [picked, setPicked] = useState<Loss | undefined>(suggested)
  const plan = plans.find((x) => x.category === picked) ?? plans[0]
  if (!plan) return null
  const cause = leadingActivity(day, plan.category)
  const tipKey = cause ? `shift.tryAction.${cause.detail}` : `shift.advice.${plan.category}`
  const tip = t(tipKey)
  const unit = t('summary.units.min')
  const advice = <>
    {cause && <p>{t('shift.trial.cause')}: <b>{detailLabel(cause.detail)} · {cause.minutes} {unit}</b></p>}
    <p>{tip === tipKey ? t(`shift.advice.${plan.category}`) : tip}</p>
  </>
  if (!onRepeat) return <>
    <p>{t('shift.fact')}: <b>{categoryLabel(plan.category)} · {plan.before} {unit}</b></p>
    {advice}
  </>
  return <div className="experiment-plan">
    <fieldset>
      <legend>{t(plan.previousClosed ? 'shift.trial.pick' : 'shift.trial.measure')}</legend>
      {plans.map(({ category, before }) => <label key={category}>
        <input type="radio" name="loss" value={category} checked={category === plan.category} onChange={() => setPicked(category)} />
        <span>{categoryLabel(category)}</span><b className="mono">{before} {unit}</b>
      </label>)}
    </fieldset>
    <div aria-live="polite">
      {advice}
      {plan.caseNumber != null && <p><b>{t('shift.trial.same')} № {plan.caseNumber}.</b></p>}
      {plan.previousClosed ? <p>
        {t('shift.trial.goal')}: <b>{target(plan)}</b> {t('shift.trial.totalGoal')}.
        {' '}{t('shift.trial.required')}: {plan.previousClosed}. {t('shift.trial.clean')}
      </p> : <p>{t('shift.trial.firstGoal')}</p>}
    </div>
    <button type="button" onClick={() => onRepeat(plan.category)}>{t('shift.trial.start')}</button>
  </div>
}

export function ExperimentLive({ plan, sim }: { plan: Experiment; sim: SimState }): JSX.Element {
  const current = Metrics.tally(sim.minutes)[plan.category]
  const task = sim.tasks.find((item) => item.inNumber === plan.caseNumber)
  const comparison = plan.previousClosed ? `${t('shift.trial.goal')}: ${target(plan)}`
    : `${t('shift.trial.was')} ${plan.before} ${t('summary.units.min')}`
  return <div className="experiment-live" data-reached={plan.previousClosed > 0 && current >= plan.before}>
    <b>{t(plan.previousClosed ? 'shift.trial.title' : 'shift.trial.first')} · {categoryLabel(plan.category)}</b>
    <div>{current} {t('summary.units.min')} · {comparison}</div>
    <div>{t('debrief.closed')}: {sim.closedToday}/{Math.max(1, plan.previousClosed)}. {t('shift.trial.clean')}</div>
    {task && (task.status === 'waiting' || task.status === 'closed' || task.status === 'sent'
      ? <div>№ {task.inNumber} · {statusLabel(task.status)}</div>
      : <button type="button" onClick={() => openDocument(task.id)}>{t('shift.trial.open')} № {task.inNumber}</button>)}
  </div>
}

export function ExperimentResult({ plan, sim, result }: {
  plan: Experiment; sim: SimState; result: ReturnType<typeof experimentResult>
}): JSX.Element {
  const { after, outcome, balance } = result
  const task = sim.tasks.find((item) => item.inNumber === plan.caseNumber)
  const growth = balance?.growth
  const unit = t('summary.units.min')
  return <section className="experiment-result" data-outcome={outcome}>
    <div className="kicker">{t('shift.trial.check')} · {categoryLabel(plan.category)}</div>
    <div className="experiment-numbers">
      <b className="mono">{plan.before} → {after} {unit} · {t('debrief.closed')}: {sim.closedToday}/{Math.max(1, plan.previousClosed)}</b>
      {balance && <span>{t('shift.trial.total')}: <b>{minutes.format(balance.before)} → {minutes.format(balance.after)} {unit}</b></span>}
      {growth && <span>{t('shift.trial.growth')} · {categoryLabel(growth.category)}: <b>{minutes.format(growth.before)} → {minutes.format(growth.after)} {unit}</b></span>}
    </div>
    <p>{task && <><b>№ {task.inNumber} · {shortName(citizenName(sim, task.citizenId))}</b> · {t(`shift.case.${caseState(sim, task)}`)} </>}
      {t(`shift.trial.${outcome}`)}</p>
  </section>
}
