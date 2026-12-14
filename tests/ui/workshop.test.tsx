// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { CONTENT, t } from '../../src/content-api'
import { useGame } from '../../src/state/store'
import { createInitialState, startNextDay, tick, Tasks, modifiersOf, type SimState } from '../../src/sim'
import { DocumentCard } from '../../src/ui/sed/DocumentCard'

function workshop(...ids: string[]) {
  let sim = createInitialState({ seed: 20260908 })
  while (sim.dayIndex < 10) sim = startNextDay(sim)
  return tick(sim, { t: 'installDevices', ids })
}

function withCard(sim: SimState, check: (el: HTMLElement) => void) {
  useGame.getState().load(sim)
  useGame.getState().selectTask(sim.tasks[0]!.id)
  const host = document.createElement('div')
  const root = createRoot(host)
  try { act(() => root.render(<DocumentCard />)); check(host) } finally { act(() => root.unmount()) }
}

it('карточка отражает реально установленные ограничения: основание, дату и обязательные визы', () => {
  const start = workshop('d_basis', 'd_date', 'd_route')
  const task = start.tasks[0]!
  const kind = CONTENT.docKindById.get(task.docKindId)!
  const route = Tasks.routeOf(task, modifiersOf(start))
  withCard(tick(start, { t: 'compose', taskId: task.id, templateId: null }), (host) => {
    expect(host.querySelectorAll('.clause:enabled')).toHaveLength(kind.basisClauses.length)
    expect(host.querySelectorAll('.marks [data-mark="waste"]:disabled')).toHaveLength(route.filter((step) => step.value !== 'waste').length)
    const buttons = Array.from(host.querySelectorAll('button'))
    expect(buttons.find((b) => b.textContent === t('sed.actions.sign'))?.disabled).toBe(true)
    expect(host.querySelectorAll('.draft .slip')[1]?.hasAttribute('disabled')).toBe(true)
    expect(host.textContent).toContain('Дата — сегодняшняя')
    expect(host.textContent).not.toContain('Адресат — из карточки')
  })
})

it.each(['d_phrase', 'd_checklist', 'd_double'])('%s позволяет найти и исправить пропущенную просьбу до отправки', (id) => {
  const start = workshop(id)
  const task = start.tasks[0]!
  const input = { t: 'compose', taskId: task.id, templateId: null } as const
  const draft = tick(start, input)
  const plain = tick({ ...start, devices: undefined }, input)
  const extra = id === 'd_double' ? CONTENT.balance.baseMinutes['secondRead'] : 0
  expect(draft.tick - plain.tick).toBe(extra)
  expect(draft.tasks[0]!.answerSentence).toBeNull()
  withCard(draft, (el) => {
    expect(el.querySelector('.draft-review')?.textContent).toContain(t('errors.wrongQuestion'))
    const index = Tasks.requestSentences(task)[0]!
    act(() => el.querySelectorAll<HTMLButtonElement>('button.phrase')[index]!.click())
    expect(useGame.getState().sim.tasks[0]!.answerSentence).toBe(index)
    expect(el.querySelector('.draft-review')?.textContent ?? '').not.toContain(t('errors.wrongQuestion'))
    expect(useGame.getState().sim.tick).toBeGreaterThan(draft.tick)
  })
})
