// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { DeptBoard, KanbanBoard } from '../../src/app/Panels'
import { WorkDay } from '../../src/app/WorkDay'
import { Debrief } from '../../src/app/Debrief'
import { endDay, startNextDay } from '../../src/sim'
import { useGame } from '../../src/state/store'
import { useCampaign } from '../../src/state/campaign'
import { CONTENT } from '../../src/content-api'
import { evaluateGoal } from '../../src/campaign/goals'

it('разгрузка с доски учитывает выбор, сокращённое ожидание и затраченные минуты', () => {
  const sim = useGame.getState().sim
  const task = sim.tasks[0]!
  useGame.setState({ sim: { ...sim, tasks: [{ ...task, status: 'waiting', waitUntilMinute: 240, routeStages: [{ actor: 'arkhiv', until: 240 }] }] } })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<DeptBoard />))
    const buttons = host.querySelectorAll<HTMLButtonElement>('tbody button:enabled')
    expect(buttons.length).toBe(1)
    act(() => buttons[0]!.click())
    const { progress } = useCampaign.getState()
    expect(progress.intervention).toMatchObject({ actor: 'arkhiv', correct: true, spent: CONTENT.balance.dept.relieveMinutes })
    expect(progress.intervention?.saved).toBeGreaterThan(0)
    expect(evaluateGoal(CONTENT.days[8]!.goals[0]!, { ...progress, sim: useGame.getState().sim, final: false }).done).toBe(true)
  } finally { act(() => root.unmount()) }
})

it('на канбане можно провести опыт с более строгим лимитом и увидеть его при возврате', () => {
  useCampaign.getState().newCampaign()
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<KanbanBoard />))
    const limit = host.querySelector<HTMLSelectElement>('select')
    expect(limit?.value).toBe('3')
    act(() => { limit!.value = '1'; limit!.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(host.querySelector('[data-col="doing"] header')?.textContent).toContain('/1')
    const take = host.querySelector<HTMLButtonElement>('.kb-take')!
    act(() => take.click())
    expect(host.querySelector<HTMLButtonElement>('.kb-take')?.disabled).toBe(true)
    expect(useCampaign.getState().snapshot().progress.trialLimit).toBe(1)
  } finally { act(() => root.unmount()) }
})

it('доска остаётся после урока: чтение стоит времени, а СЭД предупреждает до превышения лимита', () => {
  const g = useGame.getState
  useCampaign.getState().newCampaign()
  g().dispatch({ t: 'grant', nodeId: 'a8_kanban' })
  g().setSpeed(0)
  const host = document.createElement('div')
  const root = createRoot(host)
  const click = (sel: string) => act(() => host.querySelector<HTMLButtonElement>(sel)!.click())
  try {
    act(() => root.render(<WorkDay day={CONTENT.days[0]!} />))
    expect(host.querySelector('[data-tour="shortcut-kanban"]')).not.toBeNull()
    click('[data-tour="shortcut-kanban"]')
    act(() => useCampaign.getState().setTrialLimit(1))
    click('.kb-take')
    click('[data-col="doing"] .kb-open')
    expect(g().log.at(-1)?.input.t).toBe('openTask')
    expect(g().sim.tick).toBeGreaterThan(0)
    expect(host.querySelector('.wip-notice')).toBeNull()
    click('.document-card .actions button:last-child')
    expect(host.querySelector('[data-col="doing"] .kb-open')?.textContent).toContain('отложено')
    click('[data-tour="shortcut-kanban"]')
    click('[data-col="todo"] .kb-open')
    expect(host.querySelector('.wip-notice')?.textContent).toContain('1/1')
    click('.wip-notice button')
    expect(host.querySelector('[data-tour="kanban"]')?.getAttribute('aria-hidden')).toBe('false')
    const time = g().sim.tick
    click('[data-col="todo"] .kb-open')
    expect(g().sim.tick).toBe(time)
    click('[data-step="compose"]')
    expect(g().sim.maxWipToday).toBe(2)
    expect(host.querySelector('[data-col="doing"]')?.getAttribute('data-overlimit')).toBe('true')
  } finally { act(() => root.unmount()) }
})

it('в повторе канбана сравнивает выбранный лимит, фактический пик и длительность смены', () => {
  const g = useGame.getState
  const c = useCampaign.getState
  c().newCampaign()
  let sim = g().sim
  const day = CONTENT.days[6]!
  while (sim.dayIndex < day.number - 1) sim = startNextDay(endDay(sim))
  g().load(sim)
  c().startDay()
  c().advance('briefing')
  c().advance('lesson')
  c().setTrialLimit(1)
  g().dispatch({ t: 'takeToWork', taskId: sim.tasks[0]!.id })
  g().dispatch({ t: 'wait', minutes: 25 })
  g().finishDay()
  c().advance('work')
  c().restartDay()
  g().dispatch({ t: 'wait', minutes: 12 })
  g().finishDay()
  c().advance('work')
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<Debrief day={day} />))
    const row = (label: string) => [...host.querySelectorAll('tbody tr')].find((r) => r.querySelector('th')?.textContent?.includes(label))
    const numbers = (label: string) => Array.from(row(label)?.querySelectorAll('td') ?? [], (el) => el.textContent)
    expect(numbers('Лимит')).toEqual(['1', '3'])
    expect(numbers('Пик')).toEqual(['1', '0'])
    expect(numbers('Длительность')).toEqual(['25', '12'])
  } finally { act(() => root.unmount()) }
})
