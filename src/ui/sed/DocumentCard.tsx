import { useLayoutEffect, useRef } from 'react'
import { useGame } from '@state/store'
import { Tasks, modifiersOf, type Task } from '@sim/index'
import { CONTENT, t } from '../../content-api'
import { citizenAge, citizenName, portraitStage, statusLabel, yearsLabel } from '../lookup'
import { Avatar } from '../Avatar'
import { Deadline } from './Deadline'
import { DocumentActions } from './DocumentActions'
import { Draft } from './Draft'
import { Letter } from './Letter'
import { RouteSheet } from './RouteSheet'

export type Step = 'mark' | 'basis' | 'compose' | 'check' | 'route' | 'send'

export function DocumentCard(): JSX.Element {
  const task = useGame((s) => s.sim.tasks.find((x) => x.id === s.selectedTaskId))
  // При смене дела начинаем с письма, не с места прокрутки предыдущего маршрута.
  return task ? <Document key={task.id} task={task} /> : <p className="empty">{t('sed.nothingFound')}</p>
}

function Document({ task }: { task: Task }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const card = useRef<HTMLDivElement>(null)
  const kind = CONTENT.docKindById.get(task.docKindId)
  const reg = kind?.legalBasis ? CONTENT.regulationById.get(kind.legalBasis) : undefined
  const name = citizenName(sim, task.citizenId)
  const age = citizenAge(sim, task.citizenId)
  const channel = CONTENT.citizenById.get(task.citizenId)?.channel
    ?? sim.generatedCitizens.find((c) => c.id === task.citizenId)?.channel
  const waited = Tasks.waitingDays(task, sim.dayIndex)
  const locked = task.status === 'waiting' || task.status === 'closed'
  const route = Tasks.routeOf(task, modifiersOf(sim))
  const marks = Tasks.routeMarksOf(sim, task)
  const routeReady = route.every((st) => marks[st.actor] !== undefined)
  const devices = CONTENT.minigames.pokayoke.devices.filter((d) => sim.devices?.includes(d.id)
    && (d.id !== 'd_attach' || Tasks.slipFields(task).includes('attachment'))
    && (d.id !== 'd_basis' || reg) && (d.id !== 'd_route' || route.length))
  const needsBasis = !!reg && !!kind?.requiredProps.includes('basis')

  // Шаги ведут к разделам, а не принимают решения за игрока.
  const steps: { id: Step; done: boolean; target: Step; disabled?: boolean }[] = [
    { id: 'mark', done: task.answerSentence !== null, target: 'mark' },
    { id: 'basis', done: !!task.basisRef || !needsBasis, target: 'basis', disabled: !reg },
    { id: 'compose', done: task.composed, target: task.composed ? 'check' : 'compose' },
    { id: 'check', done: task.propsChecked, target: 'check', disabled: !task.composed },
    { id: 'route', done: routeReady || locked, target: 'route', disabled: !route.length },
    { id: 'send', done: locked, target: 'send', disabled: !task.composed },
  ]
  const current = locked ? null : steps.find((step) => !step.done && !step.disabled && !(step.id === 'mark' && task.composed))?.id ?? null
  const previous = useRef({ step: current, composed: task.composed })

  function goTo(step: Step): void {
    const section = card.current?.querySelector<HTMLElement>(`[data-step="${step}"]`)
    section?.focus({ preventScroll: true })
    section?.scrollIntoView?.({ block: section.tagName === 'BUTTON' ? 'nearest' : 'start' })
  }

  useLayoutEffect(() => {
    const created = task.composed && !previous.current.composed
    const changed = current !== previous.current.step
    previous.current = { step: current, composed: task.composed }
    if (!created && !changed) return
    if (card.current?.closest('[aria-hidden="true"]') || useGame.getState().tourStep !== null) return
    // Сначала показываем результат ввода. Пропущенный шаг остаётся подсвечен вверху.
    goTo(created ? 'check' : current ?? 'send')
  }, [current, task.composed])

  return (
    <div className="document-card" ref={card}>
      <ol className="steps" aria-label={t('sed.card.title')}>
        {steps.map((step, i) => (
          <li key={step.id} data-done={step.done} data-current={step.id === current}>
            <button type="button" disabled={step.disabled} aria-current={step.id === current ? 'step' : undefined}
              onClick={() => goTo(step.target)}>
              <span className="dot" aria-hidden="true">{step.done ? '✓' : i + 1}</span>{t(`sed.steps.${step.id}`)}
            </button>
          </li>
        ))}
      </ol>
      <div className="doc-scroll">
        <header className="doc-head">
          <Avatar id={task.citizenId} name={name} age={age} mood={portraitStage(waited)} size={56} />
          <div className="who">
            <div className="name">{name}{age > 0 && <span className="muted">, {yearsLabel(age)}</span>}</div>
            <div className="subject">{task.subject}</div>
            <div className="meta">
              {channel && `${channel} · `}{statusLabel(task.status)} · <Deadline task={task} day={sim.dayIndex} />
            </div>
          </div>
        </header>
        {!locked && devices.length > 0 && <aside className="form-guards">
          <b>{t('shift.form')}: </b>{devices.map((d) => d.label).join(' · ')}
        </aside>}
        <Letter task={task} locked={locked} reg={reg} />
        {task.composed && <Draft task={task} reg={reg} />}
        <RouteSheet task={task} />
      </div>
      <DocumentActions task={task} current={current} />
    </div>
  )
}
