import { expect, it } from 'vitest'
import { useCampaign } from '../../src/state/campaign'
import { useGame } from '../../src/state/store'
import { createInitialState, type SimState, absoluteMinute, tick } from '../../src/sim'
import { initialProgress } from '../../src/campaign/progress'
import { packSave, unpackSave } from '../../src/net/save'

function start() {
  const base = createInitialState({ seed: 201 })
  const until = absoluteMinute(4, 465)
  const sim: SimState = { ...base, dayIndex: 4, tick: 270, tasks: [
    { ...base.tasks[0]!, status: 'waiting', waitUntilMinute: until, routeStages: [{ actor: 'arkhiv', until }] },
    ...base.tasks.slice(1),
  ] }
  useCampaign.getState().apply({ sim, dayStart: base, progress: { ...initialProgress(), day: 4, phase: 'work' } })
  return sim
}

it('выбор в середине дня изменяет реальный срок, сохраняется и не применяется повторно', () => {
  const sim = start()
  const c = useCampaign.getState
  const g = useGame.getState
  expect(c().decide).toBeTypeOf('function')
  c().decide('help')
  const helped = g().sim
  expect(helped.tasks[0]!.waitUntilMinute!).toBeLessThan(sim.tasks[0]!.waitUntilMinute!)
  expect(c().progress.decision?.kind).toBe('help')
  expect(c().progress.decision?.spent).toBeGreaterThan(0)
  expect(g().log.reduce((s, entry) => tick(s, entry.input), sim)).toEqual(helped)
  c().apply(unpackSave(packSave(c().snapshot())))
  c().decide('priority')
  expect(g().sim.tick).toBe(helped.tick)
  start()
  c().decide('priority')
  expect(g().selectedTaskId).not.toBeNull()
  expect(g().sim.tasks[0]!.waitUntilMinute).toBe(sim.tasks[0]!.waitUntilMinute)
  start()
  c().decide('keep')
  expect(g().sim.tick).toBe(sim.tick)
})

it('ночь сохраняет последствия, повтор дня снимает выбор, старая версия открывается', () => {
  start()
  const c = useCampaign.getState
  expect(c().decide).toBeTypeOf('function')
  c().decide('priority')
  useGame.getState().finishDay()
  c().advance('work')
  expect(c().progress.results['5']?.decision?.kind).toBe('priority')
  c().restartDay()
  expect(c().progress.decision).toBeUndefined()
})
