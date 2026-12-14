// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { WorkDay } from '../../src/app/WorkDay'
import { Debrief } from '../../src/app/Debrief'
import { useGame } from '../../src/state/store'
import { useCampaign } from '../../src/state/campaign'
import { CONTENT } from '../../src/content-api'
import { endDay, tick, startNextDay } from '../../src/sim'
import { freeChallenge } from '../../src/campaign/goals'

it('полоса начинается с нуля, показывает долю именно смены и не растёт в переработку', () => {
  useCampaign.getState().newCampaign()
  const sim = useGame.getState().sim
  const { normalEndMinute, dayStartMinute } = CONTENT.balance.time
  const length = normalEndMinute - dayStartMinute
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<WorkDay day={CONTENT.days[0]!} />))
    for (const [minute, percent] of [[0, 0], [length / 2, 50], [length, 100], [length + 30, 100]] as const) {
      act(() => useGame.setState({ sim: { ...sim, tick: minute }, speed: 0 }))
      const strip = host.querySelector<HTMLElement>('.sun-strip')!
      expect(strip.style.width).toBe(`${percent}%`)
      expect(strip.getAttribute('aria-valuenow')).toBe(String(percent))
    }
  } finally { act(() => root.unmount()) }
})

it('рабочий выбор приостанавливает смену, помнит паузу, попадает в разбор вместе с делом', () => {
  const g = useGame.getState
  const c = useCampaign.getState
  c().newCampaign()
  let sim = g().sim
  for (let i = 0; i < 2; i++) sim = startNextDay(endDay(sim))
  g().load(sim)
  c().startDay()
  c().advance('briefing')
  c().recordLesson(0.5)
  c().recordLesson(1)
  c().advance('lesson')
  const day = CONTENT.days[2]!
  day.events.forEach((ev) => c().markEvent(ev.id))
  useGame.setState({ sim: tick(g().sim, { t: 'wait', minutes: 245 }), speed: 0 })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    act(() => root.render(<WorkDay day={day} />))
    const choose = host.querySelector<HTMLButtonElement>('[data-choice="priority"]')
    expect(choose).not.toBeNull()
    expect(choose!.textContent).toContain('Открыть дело с ближайшим сроком')
    act(() => choose!.click())
    expect(g().speed).toBe(0)
    expect(host.querySelector('[data-choice]')).toBeNull()
    act(() => g().finishDay())
    c().advance('evening')
    act(() => root.render(<Debrief day={day} />))
    expect(host.querySelector('.shift-review')?.textContent).toContain('50 %')
    expect(host.querySelector('.shift-review')?.textContent).toContain('№')
    expect(host.querySelector('.shift-review')?.textContent).toContain('245')
    expect(host.querySelector('.shift-review')?.textContent).not.toContain('shift.')
  } finally { act(() => root.unmount()); host.remove() }
})

it('испытание свободной смены видно до и после выбора, часы и клавиши ждут решения', () => {
  const g = useGame.getState
  const c = useCampaign.getState
  c().newCampaign()
  let sim = g().sim
  for (const _day of CONTENT.days) sim = startNextDay(endDay(sim))
  g().load(sim)
  c().startDay()
  const challenge = freeChallenge(sim.dayIndex)
  const minute = CONTENT.progression.decisionMinute
  useGame.setState({ sim: tick(g().sim, { t: 'wait', minutes: minute }), speed: 4 })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  vi.useFakeTimers()
  try {
    act(() => root.render(<WorkDay day={null} />))
    expect(host.querySelector('.day-goals')?.textContent).toContain(challenge.text)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))
      vi.advanceTimersByTime(2000)
    })
    expect(g().windows.files.open).toBe(false)
    expect(g().sim.tick).toBe(minute)
    act(() => host.querySelector<HTMLButtonElement>('[data-choice="keep"]')!.click())
    expect(g().speed).toBe(4)
    act(() => vi.advanceTimersByTime(2000))
    expect(g().sim.tick).toBeGreaterThan(minute)
    act(() => g().finishDay())
    act(() => root.render(<Debrief day={null} />))
    expect(host.querySelector('.shift-review')?.textContent).toContain(challenge.text)
  } finally { act(() => root.unmount()); host.remove(); vi.useRealTimers() }
})
