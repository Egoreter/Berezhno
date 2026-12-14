import { describe, expect, it } from 'vitest'
import { CONTENT } from '../../src/content-api'
import { createInitialState, endDay, startNextDay, tick, type PlayerInput, type SimState } from '../../src/sim'

function morning(day: number): SimState {
  let s = createInitialState({ seed: 20260908 })
  while (s.dayIndex < day - 1) s = startNextDay(s)
  return s
}

describe('5S-спринт', () => {
  it('сортировка экономит минуты сразу, а узел за день выдаётся отдельно и только один раз', () => {
    const before = morning(4)
    const sorted = tick(before, { t: 'sortDesk', score: 1 })
    const search: PlayerInput = { t: 'search', where: 'files', query: 'форма', hits: 1 }
    expect(tick(sorted, search).tick).toBeLessThan(tick(before, search).tick)
    expect(sorted.order.s1).toBeGreaterThan(before.order.s1)
    expect(sorted.kaizen).toEqual(before.kaizen)
    expect(tick(sorted, { t: 'sortDesk', score: 1 })).toBe(sorted)
    const reward: PlayerInput = { t: 'grant', nodeId: 'a4_folders' }
    const settled = tick(endDay(sorted), reward)
    expect(settled.kaizen.owned).toContain('a4_folders')
    expect(tick(settled, reward)).toBe(settled)
  })

  it('учитывает только первую допустимую попытку утром четвёртого дня, в том числе нулевую', () => {
    const before = morning(4)
    const full: PlayerInput = { t: 'sortDesk', score: 1 }
    for (const score of [-1, 1.01, NaN, Infinity]) expect(tick(before, { t: 'sortDesk', score })).toBe(before)
    for (const s of [morning(3), tick(before, null), endDay(before)]) expect(tick(s, full)).toBe(s)
    const missed = tick(before, { t: 'sortDesk', score: 0 })
    expect(missed.order).toEqual(before.order)
    expect(tick(missed, full)).toBe(missed)
    const partial = tick(before, { t: 'sortDesk', score: 0.5 })
    expect(partial.order.s2).toBeGreaterThan(before.order.s2)
    expect(partial.order.s2).toBeLessThan(tick(before, full).order.s2)
  })
})

const box = CONTENT.minigames.heijunka
const placement = (slot: number) => Object.fromEntries(box.cards.map(({ id }) => [id, slot]))

describe('Ящик хейдзунка', () => {
  it('проверяет полный набор карточек и целочисленные слоты, принимает план одним действием', () => {
    const s = morning(6)
    const plan = placement(0)
    const monday: PlayerInput = { t: 'planWeek', placement: plan }
    for (const other of [morning(5), morning(7), endDay(s), tick(s, null)]) expect(tick(other, monday)).toBe(other)
    const missing = { ...plan }
    delete missing.h01
    for (const invalid of [missing, { ...missing, other: 2 }, { ...plan, other: 1 },
      ...[-1, 0.5, box.days.length, NaN].map((h01) => ({ ...plan, h01 }))]) {
      expect(tick(s, { t: 'planWeek', placement: invalid })).toBe(s)
    }
    const planned = tick(s, monday)
    expect(planned.weekPlan).toEqual(plan)
    plan.h01 = 3
    expect(planned.weekPlan?.h01).toBe(0)
    expect(tick(planned, { t: 'planWeek', placement: placement(4) })).toBe(planned)
    expect(planned.tasks).toEqual(s.tasks)
    expect(planned.rng).toEqual(s.rng)
  })

  it('раздаёт настоящие входящие по слотам, сохраняя номера, даты регистрации и общий объём недели', () => {
    const s = morning(6)
    const plan = Object.fromEntries(box.cards.map(({ id }, index) => [id, index % box.days.length]))
    const wait: PlayerInput = { t: 'wait', minutes: CONTENT.balance.time.minutesPerDay }
    let standard = tick(s, wait)
    let leveled = tick(tick(s, { t: 'planWeek', placement: plan }), wait)
    const wave = standard.tasks.slice(s.tasks.length, s.tasks.length + box.cards.length)
    expect(wave).toHaveLength(box.cards.length)
    expect(leveled.arrivedToday).toBeLessThan(standard.arrivedToday)
    for (let slot = 0; slot < box.days.length; slot++) {
      if (slot > 0) {
        standard = startNextDay(standard)
        leveled = startNextDay(JSON.parse(JSON.stringify(leveled)))
        expect(leveled.arrivedToday).toBe(box.cards.filter((card) => plan[card.id] === slot).length)
        standard = tick(standard, wait)
        leveled = tick(leveled, wait)
      }
      const onDesk = wave.filter((_, i) => plan[box.cards[i]!.id]! <= slot)
      expect(leveled.tasks.filter((task) => wave.some((w) => task.id === w.id))).toEqual(onDesk)
      expect(leveled.nextTaskSeq).toBe(standard.nextTaskSeq)
    }
    expect(leveled.tasks).toEqual(standard.tasks)
    expect(leveled.generatedCitizens).toEqual(standard.generatedCitizens)
    expect(leveled.usedAppealIds).toEqual(standard.usedAppealIds)
    const total = (sim: SimState) => endDay(sim).history.reduce((sum, day) => sum + day.arrived, 0)
    expect(total(leveled)).toBe(total(standard))
    expect(startNextDay(leveled).arrivedToday).toBe(0)
  })
})
