import { expect, it } from 'vitest'
import { createInitialState, startNextDay, tick, endDay } from '../../src/sim'
import { CONTENT } from '../../src/content-api'
import * as goals from '../../src/campaign/goals'
import { breakdown, experiments, experimentResult } from '../../src/campaign/reflection'

it('свободный режим меняет испытание, не создавая звёзд за пустую смену', () => {
  const sim = createInitialState({ seed: 53 })
  const first = CONTENT.days.length
  expect(goals.freeChallenge).toBeTypeOf('function')
  const challenges = [first, first + 1, first + 2].map(goals.freeChallenge)
  expect(new Set(challenges.map((g) => g.type)).size).toBe(3)
  for (const goal of challenges) {
    expect(goals.evaluateGoal(goal, { final: true, sim, lessonScore: null, minigames: {} }).done).toBe(false)
  }
})

it('пустая очередь: ожидание новых дел не рождает ценности для гражданина', () => {
  const sim = tick({ ...createInitialState({ seed: 53 }), tasks: [] }, null)
  const goal = goals.freeChallenge(CONTENT.days.length + 2)
  expect(sim.minutes[0]?.category).toBe('M2')
  expect(goals.evaluateGoal(goal, { final: true, sim, lessonScore: null, minigames: {} }).done).toBe(false)
})

it('поиск и бездействие не смешиваются; история переживает удаление старых минут', () => {
  const first = createInitialState({ seed: 53 })
  const searched = tick(first, { t: 'search', query: 'где', where: 'files', hits: 0 })
  const today = endDay(tick(searched, { t: 'wait', minutes: 25 }))
  const day = today.history[0]!
  expect(breakdown(day).mainLoss).toBe('M5')
  expect(breakdown(day).search).toBe(searched.tick)
  expect(breakdown({ ...day, minutes: [] }).search).toBeUndefined()
  expect(breakdown(endDay(startNextDay(today)).history[1]!).mainLoss).toBeNull()
})

it('выбор опыта: только измеренные потери по убыванию, без снижения планки выпуска', () => {
  const sim = createInitialState({ seed: 53 })
  const read = tick(sim, { t: 'openTask', taskId: sim.tasks[0]!.id })
  const day = endDay(tick(read, { t: 'wait', minutes: 25 })).history[0]!
  expect(experiments({ ...day, closed: 3 })).toEqual([
    { category: 'M5', before: 25, previousClosed: 3, byCategory: day.byCategory },
    { category: 'M6', before: day.byCategory.M6, previousClosed: 3, byCategory: day.byCategory },
  ])
  expect(experiments(endDay(sim).history[0]!)).toEqual([])
})

it('опыт требует меньше потерь, не меньше ответов и ни одной ошибки в них', () => {
  const sim = createInitialState({ seed: 53 })
  const trial = { category: 'M5', before: 25, previousClosed: 1 } as const
  const taskId = sim.tasks[0]!.id
  const draft = tick(sim, { t: 'compose', taskId, templateId: null })
  const flawed = tick(draft, { t: 'signAndSend', taskId })
  expect(flawed.tasks[0]!.errors.length).toBeGreaterThan(0)
  const clean = { ...flawed, tasks: flawed.tasks.map((t) => t.id === taskId ? { ...t, errors: [] } : t) }
  expect(experimentResult(trial, endDay(sim))).toMatchObject({ after: 0, outcome: 'output' })
  expect(experimentResult(trial, endDay(flawed))).toMatchObject({ outcome: 'quality' })
  expect(experimentResult(trial, endDay(tick(clean, { t: 'wait', minutes: 25 })))).toMatchObject({ after: 25, outcome: 'unchanged' })
  expect(experimentResult(trial, endDay(tick(clean, { t: 'wait', minutes: 12 })))).toMatchObject({ after: 12, outcome: 'improved' })
  expect(experimentResult({ ...trial, previousClosed: 2 }, endDay(clean))).toMatchObject({ outcome: 'output' })
  const firstMeasurement = experiments(endDay(tick(sim, { t: 'wait', minutes: 25 })).history[0]!)[0]!
  expect(experimentResult(firstMeasurement, endDay(clean))).toMatchObject({ outcome: 'baseline' })
})

it('потерю нельзя просто перенести из простоя в поиск: сравниваем все потери на одно закрытое дело', () => {
  const sim = createInitialState({ seed: 53 })
  const answered = (count: number) => ({
    ...sim, closedToday: count,
    tasks: sim.tasks.map((task, i) => i < count
      ? { ...task, status: 'closed' as const, closedOnDay: sim.dayIndex, closedInTime: true } : task),
  })
  const search = { t: 'search', query: 'где', where: 'files', hits: 0 } as const
  const minutes = tick(answered(1), search).tick
  const first = endDay(tick(answered(1), { t: 'wait', minutes }))
  const plan = experiments(first.history[0]!)[0]!
  const run = (count: number) => endDay(tick(tick(answered(count), search), null))
  expect(experimentResult(plan, run(1))).toMatchObject({
    outcome: 'tradeoff', after: 1,
    balance: { before: minutes, after: minutes + 1, growth: { category: 'M6', before: 0, after: minutes } },
  })
  expect(experimentResult(plan, endDay(tick(answered(1), search)))).toMatchObject({ outcome: 'tradeoff' })
  expect(experimentResult(plan, run(2))).toMatchObject({
    outcome: 'improved', balance: { before: minutes, after: (minutes + 1) / 2 },
  })
})

it('проверяем ту же заявку из утренней очереди, а не более простое дело вместо неё', () => {
  const sim = createInitialState({ seed: 53 })
  const task = sim.tasks[0]!
  const close = (index: number) => ({
    ...sim, closedToday: 1,
    tasks: sim.tasks.map((item, i) => i === index
      ? { ...item, closedOnDay: sim.dayIndex, status: 'closed' as const } : item),
  })
  const read = tick(sim, { t: 'openTask', taskId: task.id })
  const day = endDay({ ...read, closedToday: 1, tasks: close(0).tasks }).history[0]!
  const plan = experiments(day, close(0).tasks).find((p) => p.category === 'M6')!
  expect(plan.caseNumber).toBe(task.inNumber)
  expect(experimentResult(plan, endDay(close(1))).outcome).toBe('different')
  expect(experimentResult(plan, endDay(close(0))).outcome).toBe('improved')
  const incoming = { ...close(0).tasks[0]!, registeredDay: sim.dayIndex }
  expect(experiments(day, [incoming])[0]?.caseNumber).toBeUndefined()
})
