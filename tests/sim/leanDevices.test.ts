import { describe, expect, it } from 'vitest'
import { CONTENT } from '../../src/content-api'
import { createInitialState, endDay, modifiersOf, startNextDay, Tasks, tick, type SimState } from '../../src/sim'

function workshop(seed = 20260908): SimState {
  let s = createInitialState({ seed })
  while (s.dayIndex < 10) s = startNextDay(s)
  return s
}

const install = (s: SimState, ...ids: string[]) => tick(s, { t: 'installDevices', ids })

describe('Мастерская пока-ёкэ', () => {
  it('принимает один комплект в пределах бюджета только утром дня 11, не трогает прежние дела', () => {
    const s = workshop()
    const ids = ['d_route', 'd_double', 'd_addr']
    for (const bad of [[], ['d_date', 'd_date'], ['d_date', 'd_address'], ['d_date', ...ids]]) {
      expect(install(s, ...bad)).toBe(s)
    }
    for (const other of [createInitialState({ seed: 1 }), startNextDay(s), endDay(s), tick(s, null)]) {
      expect(install(other, 'd_addr')).toBe(other)
    }
    const installed = tick(s, { t: 'installDevices', ids })
    expect(installed.devices).toEqual(ids)
    ids.pop()
    expect(installed.devices).toContain('d_addr')
    expect(installed.tasks).toBe(s.tasks)
    expect(installed.rng).toEqual(s.rng)
    expect(installed.kaizen).toEqual(s.kaizen)
    expect(install(installed, 'd_date')).toBe(installed)
    expect(startNextDay(installed).devices).toEqual(installed.devices)
  })

  it.each([
    [1, 'd_date', 'wrongDate', 'd_addr'],
    [2, 'd_addr', 'wrongAddressee', 'd_attach'],
    [5, 'd_attach', 'missingAttachment', 'd_date'],
  ] as const)('seed %i: %s предотвращает только свою описку, не меняя бросок', (seed, device, error, other) => {
    const s = { ...workshop(seed), focus: 0, stamina: 0.1 }
    const task = s.tasks.find((t) => Tasks.slipFields(t).includes('attachment'))!
    const compose = (state: SimState) => tick(state, { t: 'compose', taskId: task.id, templateId: null })
    const errors = (state: SimState) => state.tasks.find((t) => t.id === task.id)!.errors
    const plain = compose(s)
    expect(errors(plain)).toEqual([{ kind: error }])
    expect(errors(compose(install(s, other)))).toEqual(errors(plain))
    const safe = compose(install(s, device))
    expect(errors(safe)).toEqual([])
    expect(safe.rng).toEqual(plain.rng)
  })

  it('d_attach не прикладывает задним числом забытый вчера лист и требует исправить проект', () => {
    const s = workshop()
    const draft = { ...s.tasks[0]!, composed: true, errors: [{ kind: 'missingAttachment' as const }] }
    const safe = install({ ...s, tasks: [draft] }, 'd_attach')
    const taskId = draft.id
    expect(safe.tasks[0]).toBe(draft)
    expect(tick(safe, { t: 'sendToVisa', taskId })).toBe(safe)
    expect(tick(safe, { t: 'signAndSend', taskId })).toBe(safe)
    const fixed = tick(safe, { t: 'fixDraft', taskId, field: 'attachment' })
    expect(tick(fixed, { t: 'sendToVisa', taskId }).tasks[0]!.status).toBe('waiting')
  })

  it('d_basis не подбирает основание вместо игрока и принимает только его регламент и пункт', () => {
    const s = install(workshop(), 'd_basis')
    const task = s.tasks[0]!
    const kind = CONTENT.docKindById.get(task.docKindId)!
    const choice = { t: 'findBasis', taskId: task.id, regulationId: kind.legalBasis!, clause: kind.basisClauses[0]! } as const
    expect(tick(s, { ...choice, clause: 'нет' })).toBe(s)
    expect(tick(s, { ...choice, regulationId: 'нет' })).toBe(s)
    const selected = tick(s, choice)
    expect(selected.tick).toBeGreaterThan(s.tick)
    const next = selected.tasks[0]!
    expect(next.basisRef).toBe(`${choice.regulationId}#${choice.clause}`)
    expect(Tasks.basisFits(next)).toBe(true)
    expect(Tasks.decisionErrors(next)).toContainEqual({ kind: 'wrongQuestion' })
  })

  it('d_route закрепляет нужные этапы, в том числе в старом типовом маршруте и при прямой подписи', () => {
    let s = install(tick(workshop(), { t: 'grant', nodeId: 'b3_routes' }), 'd_route')
    const task = s.tasks[0]!
    const taskId = task.id
    const route = Tasks.routeOf(task, modifiersOf(s))
    const waste = route.find((step) => step.value === 'waste')!
    const needed = route.filter((step) => step.value !== 'waste')
    const actor = needed[0]!.actor
    const skip = { t: 'markRoute', taskId, actor, mark: 'waste' } as const
    expect(tick(s, skip)).toBe(s)
    s = tick(s, { ...skip, actor: waste.actor })
    s = tick(s, { t: 'compose', taskId, templateId: null })
    s = { ...s, typicalRoutes: { [task.docKindId]: { [actor]: 'waste' } } }
    expect(Tasks.routeMarksOf(s, s.tasks[0]!)[actor]).not.toBe('waste')
    expect(tick(s, { t: 'signAndSend', taskId })).toBe(s)
    const sent = tick(s, { t: 'sendToVisa', taskId }).tasks[0]!
    expect(sent.routeSkipped).toEqual([waste.actor])
    expect(sent.routeStages?.map((stage) => stage.actor)).toEqual(expect.arrayContaining(needed.map((st) => st.actor)))
    expect(Tasks.decisionErrors(sent)).not.toContainEqual({ kind: 'missingApproval' })
  })
})
