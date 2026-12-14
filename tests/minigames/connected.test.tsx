// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { CONTENT, t, type MinigameId } from '../../src/content-api'
import { MinigameHost } from '../../src/minigames/Screens'
import { DefenseScreen } from '../../src/minigames/DefenseScreen'
import { packSave, unpackSave } from '../../src/net/save'
import { endDay, modifiersOf, Tasks, tick } from '../../src/sim'
import { useCampaign } from '../../src/state/campaign'
import { useGame } from '../../src/state/store'

const games = CONTENT.minigames
let root: Root
const host = document.createElement('div')
const events: string[] = []
const stop: (() => void)[] = []

function mount(id: MinigameId): void {
  const dayIndex = CONTENT.days.findIndex((d) => [d.mechanics.morning, d.mechanics.evening].includes(id))
  useGame.setState(({ sim }) => ({ sim: { ...sim, dayIndex } }))
  document.body.appendChild(host)
  root = createRoot(host)
  stop.push(useGame.subscribe((next, prev) => {
    if (next.log.length > prev.log.length) events.push(next.log.at(-1)!.input.t)
  }), useCampaign.subscribe((next, prev) => {
    if (next.progress.minigames !== prev.progress.minigames) events.push('record')
  }))
  act(() => root.render(<MinigameHost id={id} onDone={() => events.push('advance')} />))
}

afterEach(() => {
  stop.splice(0).forEach((fn) => fn())
  events.length = 0
  act(() => root.unmount())
  host.remove()
  useCampaign.getState().newCampaign()
})

const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!
const click = (el: HTMLElement) => act(() => el.click())
const proceed = () => click(button('.mg-foot button.primary'))
function key(el: HTMLElement, value: string): void {
  act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })) })
}

it('наблюдение: 5 из 8 проходят порог дня, двойной щелчок не удваивает награду', () => {
  const sim = useGame.getState().sim
  const minutes = Array.from({ length: 16 }, (_, tick) => ({
    tick, category: 'value' as const, detail: tick % 4 < 2 ? 'compose' : 'readAppeal',
    taskId: null, focusAt: 1, staminaAt: 1,
  }))
  useGame.getState().load(endDay({ ...sim, dayIndex: 2, minutes, tick: minutes.length }))
  mount('observation')
  const episodes = Array.from(host.querySelectorAll('.episodes li'))
  expect(episodes).toHaveLength(8)
  episodes.forEach((row, i) => click(row.querySelectorAll('button')[i < 5 ? 0 : 1]!))
  proceed()
  expect(host.querySelector('.result-stamp')?.getAttribute('data-pass')).toBe('true')
  expect(host.querySelector('.mg-verdict')?.textContent).toContain('5 / 8')
  expect(events).toEqual([])
  proceed()
  proceed()
  expect(events).toEqual(['bonusKp', 'record', 'advance'])
})

it('5S: раскладка с клавиатуры, в симуляцию уходит только итоговая оценка после «Дальше»', () => {
  mount('sort5s')
  proceed()
  for (const item of games.sort5s.items) {
    const el = Array.from(host.querySelectorAll<HTMLButtonElement>('.desk-item')).find((b) => b.textContent?.includes(item.label))!
    key(el, String(1 + games.sort5s.zones.findIndex((z) => z.id === item.zone)))
  }
  expect(host.querySelectorAll('.desk-item')).toHaveLength(0)
  proceed()
  expect(button('.mg-foot button').textContent).toContain(t('mg.next'))
  expect(events).toEqual([])
  proceed()
  expect(events).toEqual(['sortDesk', 'record', 'advance'])
  expect(useGame.getState().log.at(-1)?.input).toEqual({ t: 'sortDesk', score: 1 })
  expect(useCampaign.getState().progress.minigames.sort5s).toBe(1)
  expect(useGame.getState().sim.deskScore).toBe(1)
})

it('план недели: 1–5 задают день, 0 возвращает в стопку; в журнале только полная раскладка с нуля', () => {
  mount('heijunka')
  const top = () => button('.hj-pile .hj-card')
  key(top(), '1')
  expect(host.querySelectorAll('.hj-day .hj-card')).toHaveLength(1)
  key(button('.hj-day .hj-card'), '0')
  expect(button('.mg-foot button').disabled).toBe(true)
  for (const card of games.heijunka.cards) key(top(), String(card.deadline + 1))
  proceed()
  expect(events).toEqual([])
  proceed()
  expect(events).toEqual(['planWeek', 'record', 'advance'])
  const placement = Object.fromEntries(games.heijunka.cards.map((c) => [c.id, c.deadline]))
  expect(useGame.getState().log.at(-1)?.input).toEqual({ t: 'planWeek', placement })
  expect(useGame.getState().sim.weekPlan).toEqual(placement)
})

it('мастерская: нельзя превысить бюджет; устанавливается выбор, а не образцовый набор', () => {
  mount('pokayoke')
  const devices = Array.from(host.querySelectorAll<HTMLButtonElement>('.device'))
  for (const b of devices) click(b)
  expect(button('.mg-foot button').disabled).toBe(true)
  const ids = ['d_date', 'd_route']
  devices.forEach((b, i) => { if (!ids.includes(games.pokayoke.devices[i]!.id)) click(b) })
  proceed()
  expect(events).toEqual([])
  proceed()
  expect(events).toEqual(['installDevices', 'record', 'advance'])
  expect(useGame.getState().log.at(-1)?.input).toEqual({ t: 'installDevices', ids })
  expect(useGame.getState().sim.devices).toEqual(ids)
})

it('карта строится по делу из СЭД; только после подтверждения меняет его маршрут и при отправке — стандарт', () => {
  const initial = useGame.getState().sim
  const task = { ...initial.tasks[0]!, inNumber: 9017, subject: 'Ответ о составе семьи', docKindId: 'doc_spravka_sostav', spentMinutes: 37, composed: true }
  const sim = endDay({ ...initial, dayIndex: 7, tasks: [task] })
  useGame.getState().load(sim)
  mount('vsm')
  expect(host.textContent).toContain('9017')
  expect(host.textContent).toContain(task.subject)
  expect(host.textContent).toContain('37 мин')
  const mods = modifiersOf(sim)
  const plan = Tasks.planRoute(sim, task, mods)
  expect(host.textContent).toContain(`${plan.total} мин`)
  for (const step of plan.kept) {
    const row = Array.from(host.querySelectorAll('.vsm-steps li')).find((el) => el.textContent?.includes(step.does))!
    expect(row.textContent).toContain(`${Tasks.approvalMinutes(sim, mods, step.actor)} мин`)
    click(row.querySelector<HTMLButtonElement>(`button[data-mark="${step.value}"]`)!)
  }
  proceed()
  click(host.querySelector<HTMLInputElement>('.vsm-plan input')!)
  expect(events).toEqual([])
  proceed()
  const changed = useGame.getState().sim
  expect(events.slice(-2)).toEqual(['record', 'advance'])
  expect(changed.tasks[0]!.routeMarks).toEqual(Object.fromEntries(plan.kept.map((s) => [s.actor, s.value])))
  const improved = Tasks.planRoute(changed, changed.tasks[0]!, mods)
  expect(improved.total).toBeLessThan(plan.total)
  expect(improved.skipped.every((s) => s.value === 'waste')).toBe(true)
  expect(host.textContent).toContain(`${improved.total} мин`)
  const tomorrow = tick(tick(changed, { t: 'grant', nodeId: 'b3_routes' }), { t: 'startNextDay' })
  const sent = tick(tomorrow, { t: 'sendToVisa', taskId: task.id })
  expect(sent.typicalRoutes[task.docKindId]).toEqual(changed.tasks[0]!.routeMarks)

  // На защите нужен именно тот снимок, а не новый расчёт после смены очереди.
  act(() => useGame.getState().load(sent))
  const saved = packSave(useCampaign.getState().snapshot())
  act(() => useCampaign.getState().apply(unpackSave(JSON.parse(JSON.stringify(saved)))))
  act(() => root.render(<DefenseScreen onFinish={() => {}} />))
  const card = Array.from(host.querySelectorAll('.arg-card')).find((b) => b.textContent?.includes('Карта потока'))!
  expect(card.textContent).toContain('№ 9017')
  expect(card.textContent).toContain('37 мин')
  expect(card.textContent).toContain(`${plan.total} → ${improved.total} мин`)
  expect(card.textContent).toMatch(/прогноз/i)
  expect(card.textContent).not.toContain('Ковалёва')
})

it('защита без снимка карты не выдаёт учебное дело за результат и различает нулевой срок и отсутствие дел', () => {
  const sim = useGame.getState().sim
  const day = endDay(sim).history[0]!
  useGame.getState().load({ ...sim, history: [
    { ...day, closed: 3, leadTimeAvgDays: 12 }, { ...day, day: 1, closed: 1, leadTimeAvgDays: 0 }, { ...day, day: 2 },
  ] })
  mount('defense')
  expect(host.querySelector('.def-hand')?.textContent).not.toMatch(/Ковалёва|220 мин|19 дн|соблюдается/)
  expect(host.querySelector('.def-hand')?.textContent).toContain('12.0 → 0.0')
  expect(games.defense.questions.map((q) => q.win).join(' ')).not.toMatch(/девятнадцать дней|форма её не пустит/)
})

it('защита: пустой день не улучшает показатели, разгрузки считаются по журналу, а не по звезде', () => {
  const sim = useGame.getState().sim
  const day = endDay({ ...sim, relievedToday: { arkhiv: 2, plotnikov: 1 } }).history[0]!
  useGame.getState().load({ ...sim, history: [
    day, { ...day, day: 1, totalMinutes: 100, closed: 1, leadTimeAvgDays: 4, va: 0.41, reliefs: 0 },
    { ...day, day: 2, totalMinutes: 100, closed: 1, leadTimeAvgDays: 3, va: 0.42, reliefs: 0 },
  ] })
  mount('defense')
  expect(host.querySelector('.def-hand')?.textContent).toContain('разгрузок: 3')
  expect(host.querySelector('.def-hand')?.textContent).toContain('Было 41 %')
  expect(host.querySelector('.def-hand')?.textContent).toContain('4.0 → 3.0')
  expect(host.querySelector('.def-hand')?.textContent).not.toContain('0.0 → 0.0')
})

it('защита: чтение без закрытий не делает сильным аргумент о росте ценности', () => {
  const sim = useGame.getState().sim
  const day = endDay(sim).history[0]!
  useGame.getState().load({ ...sim, history: [
    { ...day, closed: 1, totalMinutes: 100, va: 0.3 }, { ...day, day: 1, totalMinutes: 5, va: 0.8 },
  ] })
  mount('defense')
  const card = [...host.querySelectorAll('.arg-card')].find((c) => c.textContent?.includes('Доля ценности'))!
  expect(card.querySelector('.arg-strength')?.textContent).toContain('Сила 1')
  expect(card.textContent).toContain('две смены с закрытыми делами')
  expect(card.textContent).not.toContain('80 %')
})

it('защита: рост считается по сменам с результатом, а не по рекорду незавершённого дня', () => {
  const sim = useGame.getState().sim
  const day = endDay(sim).history[0]!
  useGame.getState().load({ ...sim, history: [
    { ...day, totalMinutes: 5, va: 0.9 }, { ...day, day: 1, closed: 1, totalMinutes: 100, va: 0.4 },
    { ...day, day: 2, closed: 2, totalMinutes: 100, va: 0.5 },
  ] })
  mount('defense')
  const card = [...host.querySelectorAll('.arg-card')].find((c) => c.textContent?.includes('Доля ценности'))!
  expect(card.textContent).toContain('Было 40 %')
  expect(card.textContent).toContain('50 %')
  expect(card.querySelector('.arg-strength')?.textContent).toContain('Сила 4')
})

it('защита объясняет, почему аргумент не сработал, и даёт повторить разговор без новых данных и наград', () => {
  mount('defense')
  const def = games.defense
  const first = def.questions[0]!
  const off = def.cards.find((c) => !first.accepts.includes(c.metric))!
  const weak = def.cards.find((c) => first.accepts.includes(c.metric))!
  const card = (id: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('.arg-card'))[def.cards.findIndex((c) => c.id === id)]!
  const original = host.querySelector('.def-hand')!.textContent
  expect(host.querySelector('.def-review')).toBeNull()
  click(card(off.id))
  expect(host.querySelector('.def-q')?.textContent).toContain(first.text)
  expect(host.querySelector('.def-reply')?.textContent).toContain(off.title)
  expect(card(off.id).disabled).toBe(true)
  click(card(weak.id))
  expect(host.querySelector('.def-reply')?.textContent).toContain(`1 / ${first.armor}`)
  click(button('.def-question button.quiet'))
  const report = host.querySelector('.def-review')!
  expect(report.textContent).toContain(first.text)
  expect(report.textContent).toContain(weak.title)
  expect(report.textContent).toMatch(/не по теме/i)
  expect(report.textContent).toMatch(/не хватило силы/i)
  expect(report.textContent).toMatch(/пропуск/i)
  expect(report.textContent).not.toContain(def.questions[2]!.text)
  click(button('.def-retry'))
  expect(host.querySelector('.def-hand')?.textContent).toBe(original)
  expect(host.querySelector('.def-q')?.textContent).toContain(first.text)
  expect(host.querySelectorAll('.arg-card:disabled')).toHaveLength(0)
  expect(host.querySelector('.def-review')).toBeNull()
  expect(useCampaign.getState().progress.ending).toBeNull()
  expect(events).toEqual([])
})

it('расследование опирается на конкретный возврат и требует приложить его запись', () => {
  const sim = useGame.getState().sim
  const task = { ...sim.tasks[0]!, inNumber: 9315, subject: 'Проверка суммы', spentMinutes: 49, reworkCount: 1 }
  useGame.getState().load({ ...sim, tasks: [{ ...task, status: 'returned', returnReasons: ['missingApproval'] }] })
  mount('fivewhys')
  expect(host.textContent).toContain('9315')
  expect(host.textContent).toContain(task.subject)
  expect(host.textContent).toContain('49 мин')
  expect(host.textContent).not.toContain('4408')
  const find = (selector: string, value: string) => Array.from(host.querySelectorAll<HTMLButtonElement>(selector)).find((el) => el.textContent?.includes(value))!
  const error = t('errors.missingApproval')
  click(find('.why-current button', error))
  proceed()
  expect(host.textContent).toContain(t('whys.noEvidence'))
  click(find('.evidence-card', error))
  proceed()
  expect(button('.mg-foot button').textContent).toContain(t('whys.deeper'))
  proceed()
  expect(host.querySelector('.why-solved')?.textContent).toContain(error)
})

it('исправленная описка — не возврат; её можно расследовать без домысла о вине', () => {
  const sim = useGame.getState().sim
  useGame.getState().load({ ...sim, tasks: [{ ...sim.tasks[0]!, fixedSlips: ['wrongDate'], inNumber: 8811 }] })
  mount('fivewhys')
  const board = host.querySelector('.evidence-board')!.textContent
  expect(board).toContain('8811')
  expect(board).toContain(t('errors.wrongDate'))
  expect(board).toMatch(/исправлен/i)
  expect(board).not.toContain('4408')
})

it('без открытых записей даётся учебное расследование, скрытая ошибка не раскрывается', () => {
  const sim = useGame.getState().sim
  useGame.getState().load({ ...sim, tasks: [{ ...sim.tasks[0]!, status: 'closed', errors: [{ kind: 'wrongDate' }], returnOnDay: 11 }] })
  mount('fivewhys')
  expect(host.querySelector('.mg-head')?.textContent).toMatch(/учебн/i)
  expect(host.textContent).toContain('4408')
  expect(host.textContent).not.toContain(t('errors.wrongDate'))
})

it('если реального маршрута нет, учебное дело явно подписано и не меняет симуляцию', () => {
  useGame.setState(({ sim }) => ({ sim: { ...sim, tasks: [] } }))
  mount('vsm')
  expect(host.textContent).toMatch(/учебн/i)
  host.querySelectorAll<HTMLButtonElement>('.vsm-steps button[data-mark="waste"]').forEach(click)
  proceed()
  expect(host.querySelector('.vsm-plan')).toBeNull()
  expect(host.textContent).toContain('12 дн.')
  proceed()
  expect(events).toEqual(['record', 'advance'])
})

it('отправленный маршрут: берём даты виз из журнала, не складываем параллельные ожидания и не правим прошлое', () => {
  const sim = useGame.getState().sim
  const task = { ...sim.tasks[0]!, inNumber: 6182, composed: true, docKindId: 'doc_spravka_sostav' }
  const ready = tick({ ...sim, tasks: [task], dayIndex: 7 }, { t: 'grant', nodeId: 'b4_parallel' })
  const expected = Tasks.planRoute(ready, task, modifiersOf(ready))
  expect(expected.groups.length).toBeLessThan(expected.kept.length)
  const sent = tick(ready, { t: 'sendToVisa', taskId: task.id })
  useGame.getState().load(endDay(sent))
  mount('vsm')
  expect(host.textContent).toContain('6182')
  expect(host.textContent).toContain(`${expected.total} мин`)
  expect(host.textContent).not.toContain('Ковалёва')
  host.querySelectorAll<HTMLButtonElement>('.vsm-steps button[data-mark="value"]').forEach(click)
  proceed()
  expect(host.querySelector('.vsm-plan')).toBeNull()
  proceed()
  expect(events).toEqual(['record', 'advance'])
})
