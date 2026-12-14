// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CONTENT, t } from '../../src/content-api'
import { useGame } from '../../src/state/store'
import { Stage } from '../../src/ui/Stage'

let host: HTMLDivElement
let root: Root
const game = useGame.getState
const element = (selector: string) => {
  const node = host.querySelector<HTMLElement>(selector)
  if (!node) throw new Error(`Не найден элемент: ${selector}`)
  return node
}
const click = (selector: string) => act(() => element(selector).click())

beforeEach(() => {
  game().restart(20260908, 'standard')
  game().setSpeed(0)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stage goals={<section aria-label="Цели дня" />} />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Рабочее место', () => {
  it('держит в фокусе одно окно и возвращает ту же карточку без повторного чтения', () => {
    const active = () => [...host.querySelectorAll('.window:not([aria-hidden="true"])')].map((node) => node.getAttribute('data-tour'))
    click('.grid tbody tr')
    expect(active()).toEqual(['doc'])
    expect(document.activeElement).toBe(element('[data-tour="doc"] .window-title'))
    click('[data-tour="shortcut-files"]')
    expect(active()).toEqual(['files'])
    expect(element('[data-tour="shortcut-files"]').getAttribute('aria-current')).toBe('true')
    click('[data-tour="shortcut-doc"]')
    expect(active()).toEqual(['doc'])
    expect(game().log).toHaveLength(1)
    click('[data-tour="doc"] .window-title button:first-of-type')
    expect(active()).toEqual(['files'])
    click('[data-tour="shortcut-sed"]')
    expect(active()).toEqual(['sed'])
    click('.minimized button')
    expect(active()).toEqual(['doc'])
    const title = element('[data-tour="doc"] .window-title')
    const x = game().windows.doc.x
    act(() => { title.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    expect(game().windows.doc.x).toBe(x + 8)
    act(() => { title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(active()).toEqual(['sed'])
  })

  it('кнопки шагов ведут к разделам, а карточка — от первой подсказки к подходящему бланку', () => {
    click('.grid tbody tr button')
    const current = () => element('.steps button[aria-current="step"]').textContent
    expect(current()).toContain(t('sed.steps.mark'))
    expect(element('.mark-hint').textContent).toContain(t('sed.card.markHint'))
    click('button.phrase')
    expect(element('.phrase').getAttribute('aria-pressed')).toBe('true')
    expect(current()).toContain(t('sed.steps.basis'))
    click('.steps button[aria-current="step"]')
    expect(document.activeElement).toBe(element('[data-step="basis"]'))
    click('.clause')
    const elapsed = game().sim.tick
    click('.clause')
    expect(game().sim.tick).toBe(elapsed)
    expect(current()).toContain(t('sed.steps.compose'))
    expect(element('[data-tour="doc"] .actions .primary').textContent).toBe(t('sed.actions.compose'))
    expect(element('[data-tour="doc"] .actions').textContent).toContain(CONTENT.templateById.get('tpl_blank_2019')!.title)
    click('[data-tour="doc"] .actions .primary')
    expect(document.activeElement).toBe(element('.draft'))
    expect(current()).toContain(t('sed.steps.check'))
    click('[data-tour="doc"] .actions .primary')
    expect(current()).toContain(t('sed.steps.route'))
    expect(document.activeElement).toBe(element('.route'))
  })

  it('сразу показывает созданный черновик, даже если игрок пропустил основание', () => {
    click('.grid tbody tr button')
    click('[data-step="compose"]')
    expect(document.activeElement).toBe(element('.draft'))
    expect(element('.steps [aria-current="step"]').textContent).toContain(t('sed.steps.basis'))
    click('.steps [aria-current="step"]')
    expect(document.activeElement).toBe(element('.basis'))
  })

  it('начинает с ленты; кнопки строки и очереди открывают дело и показывают его срок', () => {
    expect(host.querySelector('[data-tour="doc"]')).toBeNull()
    expect(game().selectedTaskId).toBeNull()
    expect(game().log).toHaveLength(0)
    click('.grid tbody tr button')
    const task = game().sim.tasks.find((x) => x.id === game().selectedTaskId)!
    expect(game().log.map((x) => x.input.t)).toEqual(['openTask'])
    expect(element('.doc-head').textContent).toContain(task.subject)
    expect(element('.doc-head .deadline').textContent).toContain(String(task.legalDeadlineDays))
    expect(element('.queue > ul button[aria-current="true"]').textContent).toContain(task.subject)
    click('.queue > ul > li:nth-child(2) button')
    expect(game().selectedTaskId).not.toBe(task.id)
    expect(game().log.map((x) => x.input.t)).toEqual(['openTask', 'openTask'])
    expect(element('.queue section').getAttribute('aria-label')).toBe('Цели дня')
    expect(element('.queue header button').getAttribute('aria-label')).toBe(t('queue.collapse'))
  })
})
