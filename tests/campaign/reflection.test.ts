import { expect, it } from 'vitest'
import { createInitialState, startNextDay, tick, endDay } from '../../src/sim'
import { CONTENT } from '../../src/content-api'
import * as goals from '../../src/campaign/goals'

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

it('поиск и бездействие не смешиваются; история переживает удаление старых минут', async () => {
  const { breakdown } = await import('../../src/campaign/reflection')
  const first = createInitialState({ seed: 53 })
  const searched = tick(first, { t: 'search', query: 'где', where: 'files', hits: 0 })
  const today = endDay(tick(searched, { t: 'wait', minutes: 25 }))
  const day = today.history[0]!
  expect(breakdown(day).mainLoss).toBe('M5')
  expect(breakdown(day).search).toBe(searched.tick)
  expect(breakdown({ ...day, minutes: [] }).search).toBeUndefined()
  expect(breakdown(endDay(startNextDay(today)).history[1]!).mainLoss).toBeNull()
})
