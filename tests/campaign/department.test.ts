import { expect, it } from 'vitest'
import { CONTENT } from '../../src/content-api'
import { evaluateGoal } from '../../src/campaign/goals'
import { absoluteMinute, createInitialState, type SimState, type Task, tick } from '../../src/sim'
import * as goals from '../../src/campaign/goals'

function queues(): SimState {
  const sim = createInitialState({ seed: 53 })
  const dayIndex = 8
  const waiting = (actor: string, minutes: number, index: number): Task => {
    const until = absoluteMinute(dayIndex, minutes)
    return { ...sim.tasks[index]!, status: 'waiting', routeStages: [{ actor, until }], waitUntilMinute: until }
  }
  return { ...sim, dayIndex, tasks: [waiting('plotnikov', 100, 0), waiting('arkhiv', 220, 1), waiting('plotnikov', 100, 2)] }
}

it('день 9: одно нажатие или правильная догадка без результата не дают звезду', () => {
  const goal = CONTENT.days[8]!.goals[0]!
  const sim = { ...queues(), relievedToday: { plotnikov: 1 } }
  const done = (s: SimState, dept: number) => evaluateGoal(goal, { sim: s, minigames: { dept }, final: true, lessonScore: null }).done
  expect(goal.text).not.toContain('Плотников')
  expect(done(sim, 0)).toBe(false)
  expect(done(queues(), 1)).toBe(false)
  expect(done({ ...sim, relievedToday: { arkhiv: 1 } }, 1)).toBe(true)
})

it('важна сумма оставшегося рабочего времени, а не имя, число дел или шаблон маршрута', () => {
  const s = queues()
  const board = goals.departmentLoad(s)
  expect(board.find((r) => r.actor === 'arkhiv')).toMatchObject({ minutes: 220, count: 1, critical: true })
  expect(board.find((r) => r.actor === 'plotnikov')).toMatchObject({ minutes: 200, count: 2, critical: false })
  expect(goals.departmentLoad({ ...s, tasks: [] }).some((r) => r.critical)).toBe(false)
  const changed = tick(s, { t: 'relieve', actor: 'arkhiv' })
  expect(goals.interventionEffect(s, changed, 'arkhiv').saved).toBeGreaterThan(0)
  expect(goals.interventionEffect(s, changed, 'arkhiv').correct).toBe(true)
  expect(goals.interventionEffect(s, s, 'arkhiv').correct).toBe(false)
  expect(goals.departmentLoad(changed).find((r) => r.actor === 'plotnikov')?.critical).toBe(true)
})
