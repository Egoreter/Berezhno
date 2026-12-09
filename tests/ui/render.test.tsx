// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CONTENT, t } from '../../src/content-api'
import { useGame } from '../../src/state/store'
import { Stage } from '../../src/ui/Stage'
import { TOUR_STEPS, startTutorial } from '../../src/ui/Tutorial'
import { Summary } from '../../src/ui/Summary'
import { KaizenHour } from '../../src/ui/KaizenHour'
import { Tasks, endDay, tick } from '../../src/sim'

/**
 * Дымовой прогон в настоящем DOM: ловит падения и в разметке, и в эффектах.
 * Web Audio в jsdom нет — звук молча не заводится, это ожидаемо.
 */

let root: Root | null = null
let host: HTMLDivElement | null = null

function render(node: JSX.Element = <Stage />): string {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => { root!.render(node) })
  return host.innerHTML
}

afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
  useGame.getState().restart(20260908, 'standard')
})

describe('рендер рабочего стола', () => {
  it('стол собирается, СЭД открыт, наследство на столе', () => {
    const html = render()
    expect(html).toContain(t('windows.sed'))
    expect(html).toContain('Селиверстова Мария Тихоновна')
    expect(html).toContain('непрочитанных')
  })

  it('очередь граждан показывает лица и дни ожидания', () => {
    const html = render()
    expect(html).toContain('class="queue"')
    expect(html).toContain('class="portrait"')
    expect(html).toContain(t('queue.title'))
  })

  it('ни одной строки-заглушки вида «sed.card.title» в разметке', () => {
    const html = render()
    const leaked = html.match(/\b(?:sed|files|summary|kaizen|notebook|queue|settings|windows|details|errors|interruptions)\.[a-zA-Z]+\.[a-zA-Z.]+/g)
    expect(leaked ?? []).toEqual([])
  })

  it('карточка документа рисуется как читаемый лист', () => {
    const task = useGame.getState().sim.tasks[0]!
    act(() => {
      useGame.getState().selectTask(task.id)
      useGame.getState().openWindow('doc')
    })
    const html = render()
    expect(html).toContain(t('sed.card.incoming'))
    expect(html).toContain('class="sheet"')
    // Письмо разбито на фразы, каждую можно отметить как суть вопроса.
    expect(html).toContain(Tasks.sentencesOf(task.body)[0]!.slice(0, 40))
    expect(html).toContain('class="phrase"')
  })

  it('лист согласования: маршрут «как принято», разбор по методике, без сырых ключей строк', () => {
    const task = useGame.getState().sim.tasks[0]!
    act(() => {
      useGame.setState({ sim: { ...useGame.getState().sim, tasks: useGame.getState().sim.tasks.map((x) => (x.id === task.id ? { ...x, composed: true } : x)) } })
      useGame.getState().selectTask(task.id)
      useGame.getState().openWindow('doc')
    })
    const html = render()
    expect(html).toContain(t('sed.route.title'))
    expect(html).toContain(t('sed.route.waste'))
    expect(html).toContain(CONTENT.docKindById.get(task.docKindId)!.route[0]!.does.slice(0, 30))
    expect(html.match(/\b(?:sed|route|summary|errors|interruptions|gratitude)\.[a-zA-Z]+/g) ?? []).toEqual([])
  })

  it('итоги дня строят полосу по девяти категориям', () => {
    act(() => {
      let sim = useGame.getState().sim
      for (let i = 0; i < 200; i++) sim = tick(sim, null)
      useGame.setState({ sim: endDay(sim) })
    })
    // Итоги — отдельная фаза дня (src/app/Debrief), полоса дня рисуется компонентом Summary.
    const html = render(<Summary />)
    expect(html).toContain(t('summary.dayBar'))
    expect(html).toContain('class="daybar"')
    expect(html).toContain(t('summary.metrics.va'))
  })

  it('Кайдзен-час показывает узлы главы 1 с описаниями, а не процентами', () => {
    act(() => {
      useGame.setState({ sim: { ...useGame.getState().sim, chapterIndex: 1 } })
    })
    const html = render(<KaizenHour onDone={() => undefined} />)
    expect(html).toContain(t('kaizen.title'))
    expect(html).toContain(CONTENT.kaizenById.get('a1_template')!.title)
    expect(html).toContain(CONTENT.kaizenById.get('a1_template')!.description)
    expect(html).not.toMatch(/\+\d+\s?% к скорости/)
  })

  it('действие в карточке двигает часы и тратит игровые минуты', () => {
    const task = useGame.getState().sim.tasks[0]!
    act(() => {
      useGame.getState().selectTask(task.id)
      useGame.getState().openWindow('doc')
    })
    render()
    const before = useGame.getState().sim.tick
    act(() => { useGame.getState().dispatch({ t: 'openTask', taskId: task.id }) })
    expect(useGame.getState().sim.tick).toBeGreaterThan(before)
  })

  it('файловый менеджер открывается на унаследованном бардаке', () => {
    act(() => { useGame.getState().openWindow('files') })
    const html = render()
    // Четыре версии одного ответа и непонятно, какая последняя — это и есть пролог.
    expect(html).toContain('Селиверстова.doc')
    expect(html).toContain('Селиверстова новая.doc')
    expect(html).toContain(t('files.redTag'))
  })

  it('тур по интерфейсу: запускается первым днём, ставит паузу, снимается и запоминается', () => {
    localStorage.clear()
    act(() => { useGame.setState({ tourStep: null, speed: 1 }) })
    expect(render()).not.toContain('class="tour"')
    act(() => { startTutorial() })
    const html = host!.innerHTML
    expect(html).toContain(t('tutorial.steps.welcome.title'))
    expect(useGame.getState().speed).toBe(0)
    for (const s of TOUR_STEPS) {
      expect(t(`tutorial.steps.${s.id}.title`)).not.toMatch(/^tutorial\./)
      expect(t(`tutorial.steps.${s.id}.text`)).not.toMatch(/^tutorial\./)
    }
    act(() => { host!.querySelector<HTMLButtonElement>('.tour-skip')!.click() })
    expect(host!.innerHTML).not.toContain('class="tour"')
    expect(useGame.getState().speed).toBe(1)
    expect(localStorage.getItem('bk.tutorialDone')).toBe('1')
  })
})
