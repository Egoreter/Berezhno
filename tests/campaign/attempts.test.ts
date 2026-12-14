import { beforeEach, expect, it } from 'vitest'
import { useCampaign } from '../../src/state/campaign'
import { useGame } from '../../src/state/store'
import { packSave, unpackSave } from '../../src/net/save'
import { CONTENT } from '../../src/content-api'

const campaign = useCampaign.getState
const game = useGame.getState

beforeEach(() => {
  campaign().newCampaign()
  campaign().startDay()
  campaign().advance('briefing')
})

it('отличает первую попытку от лучшего ответа, в том числе после перезагрузки', () => {
  campaign().recordLesson(0)
  campaign().apply(unpackSave(packSave(campaign().snapshot())))
  campaign().recordLesson(1)
  campaign().advance('lesson')
  game().finishDay()
  campaign().advance('work')
  expect(campaign().progress.results['1']).toMatchObject({ lessonFirst: 0, lessonAttempts: 2, lessonScore: 1 })
  campaign().apply(unpackSave(packSave(campaign().snapshot())))
  expect(campaign().lastResult).toMatchObject({ day: 1, lessonFirst: 0, lessonAttempts: 2 })
  campaign().advance('debrief')
  campaign().startDay()
  expect(campaign().progress.lessonAttempts).toBe(0)
  expect(campaign().progress.lessonFirst).toBeNull()
})

it('переигровка сравнивается с предыдущим прохождением, а не с лучшими звёздами', () => {
  campaign().recordLesson(1)
  campaign().advance('lesson')
  game().dispatch({ t: 'wait', minutes: 25 })
  game().finishDay()
  campaign().advance('work')
  const first = campaign().lastResult
  campaign().restartDay()
  expect(campaign().progress.previousAttempt).toMatchObject({ minutes: 25, closed: first?.closed, va: first?.va })
  expect(campaign().progress.lessonAttempts).toBe(1)
  expect(game().sim.kaizen.kp).toBe(campaign().dayStart!.kaizen.kp + CONTENT.progression.lessonPassKp)
  game().finishDay()
  campaign().advance('work')
  campaign().apply(unpackSave(packSave(campaign().snapshot())))
  expect(campaign().progress.previousAttempt?.minutes).toBe(25)
  expect(campaign().lastResult?.minutes).toBe(0)
})

it('опыт берёт выбранную потерю из журнала, переживает загрузку и сбрасывается на следующий день', () => {
  campaign().recordLesson(1)
  campaign().advance('lesson')
  game().dispatch({ t: 'wait', minutes: 25 })
  game().dispatch({ t: 'openTask', taskId: game().sim.tasks[0]!.id })
  game().finishDay()
  campaign().advance('work')
  const before = game().sim.history[0]!.byCategory.M6
  expect(before).toBeGreaterThan(0)
  expect(before).toBeLessThan(25)
  campaign().restartDay('M6')
  const baseline = { category: 'M6', before, previousClosed: 0 }
  expect(campaign().progress.experiment).toEqual(baseline)
  expect(game().sim.tick).toBe(0)
  campaign().apply(unpackSave(packSave(campaign().snapshot())))
  game().dispatch({ t: 'wait', minutes: 10 })
  campaign().restartDay()
  expect(campaign().progress.experiment).toEqual(baseline)
  game().finishDay()
  campaign().advance('work')
  expect(campaign().lastResult?.stars).toBe(0)
  campaign().advance('debrief')
  campaign().startDay()
  expect(campaign().progress.experiment).toBeUndefined()
})
