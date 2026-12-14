// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CONTENT, t } from '../../src/content-api'
import { LessonPlayer } from '../../src/lessons/LessonPlayer'
import { WorkDay } from '../../src/app/WorkDay'
import { useGame } from '../../src/state/store'
import { Notebook } from '../../src/ui/Notebook'
import { CampaignMap } from '../../src/app/CampaignMap'
import { formatClock } from '../../src/sim'
import { useCampaign } from '../../src/state/campaign'

const day = CONTENT.days[0]!
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  useCampaign.getState().apply(null)
  useCampaign.setState({ offline: true })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(node: JSX.Element): void {
  act(() => root.render(node))
}

function button(label: string): HTMLButtonElement {
  const match = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  expect(match, label).toBeDefined()
  return match!
}

function click(target: string | HTMLButtonElement): void {
  const el = typeof target === 'string' ? button(target) : target
  act(() => el.click())
}

it('starts with the decision; visiting the illustrated lesson never resets or grades it', () => {
  const done = vi.fn()
  render(<LessonPlayer day={day} onDone={done} />)
  const questions = host.querySelectorAll('.practice .q')
  expect(questions).toHaveLength(3)
  expect(host.querySelector('.nb-figure')).toBeNull()
  expect(button(t('lesson.check')).disabled).toBe(true)
  const choice = (i: number, k: number) => questions[i]!.querySelectorAll('button')[k]!
  click(choice(0, 2))
  click('Разбор урока')
  for (const page of day.lesson.pages) {
    click(page.title)
    expect(host.querySelector('.nb-text')?.textContent).toBe(page.text)
    expect(host.querySelector('.nb-figure')).not.toBeNull()
  }
  click('К практике')
  expect(choice(0, 2).getAttribute('aria-pressed')).toBe('true')
  expect(useCampaign.getState().progress.lessonScore).toBeNull()
  expect(host.querySelector('.q-explain')).toBeNull()
  click(choice(1, 1))
  click(choice(2, 2))
  click(t('lesson.check'))
  expect(useCampaign.getState().progress.lessonScore).toBe(1)
  expect(host.querySelectorAll('.q-explain')).toHaveLength(3)
  click(t('lesson.toTask'))
  expect(host.querySelector('.assignment')?.textContent).toContain(day.goals[0]!.text)
  expect(done).not.toHaveBeenCalled()
  click(t('lesson.toWork'))
  expect(done).toHaveBeenCalledTimes(1)
})
it('offers two optional cues, then explains incorrect choices and keeps correct work on retry', () => {
  render(<LessonPlayer day={day} onDone={vi.fn()} />)
  const questions = host.querySelectorAll('.practice .q')
  const choice = (i: number, k: number) => questions[i]!.querySelectorAll('button')[k]!
  click(choice(0, 0))
  click('Подсказка')
  expect(host.querySelectorAll('.lesson-hints p')).toHaveLength(1)
  click('Ещё подсказка')
  expect(host.querySelectorAll('.lesson-hints p')).toHaveLength(2)
  expect(host.querySelector('[data-right]')).toBeNull()
  expect(useCampaign.getState().progress.lessonScore).toBeNull()
  click(choice(1, 1))
  click(choice(2, 2))
  click(t('lesson.check'))
  expect(questions[0]!.querySelector('.q-explain')?.textContent).toContain(choice(0, 2).textContent)
  expect(host.querySelector('.lesson-transfer')?.textContent).toContain('письм')
  expect(useCampaign.getState().progress.lessonScore).toBe(0.67)
  click(t('lesson.retry'))
  expect(choice(0, 0).getAttribute('aria-pressed')).toBe('false')
  expect(choice(1, 1).getAttribute('aria-pressed')).toBe('true')
  expect(button(t('lesson.check')).disabled).toBe(true)
  click(choice(0, 2))
  click(t('lesson.check'))
  expect(useCampaign.getState().progress.lessonScore).toBe(1)
})

it('explains partial order credit separately from exact positions and shows the sequence only after checking', () => {
  const timing = CONTENT.days[1]!
  const practice = timing.lesson.practice
  if (practice.type !== 'order') throw new Error('Expected the timing exercise')
  render(<LessonPlayer day={timing} onDone={vi.fn()} />)
  expect(host.querySelector('.orderlist')).not.toBeNull()
  expect(host.querySelector('.q-explain')).toBeNull()
  click(t('lesson.check'))
  expect(host.querySelector('.q-explain')?.textContent).toContain(practice.steps.join(' → '))
  expect(host.querySelector('.q-explain')?.textContent).toContain('порядок')
  expect(host.querySelector('.lesson-transfer')?.textContent).toContain('минуты поиска')
})

it('skips the automatic tour, but the help button opens it without losing a pause or the desk layout', () => {
  localStorage.clear()
  useGame.setState({ speed: 0, tourStep: null })
  useGame.getState().closeWindow('sed')
  render(<WorkDay day={day} />)
  expect(host.querySelector('.tour')).toBeNull()
  const help = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('tutorial.replay')}"]`)!
  help.focus()
  click(help)
  expect(host.querySelector('.tour-card')?.textContent).toContain(t('tutorial.steps.welcome.title'))
  click(t('tutorial.start'))
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(host.querySelector('.tour')).toBeNull()
  expect(useGame.getState().speed).toBe(0)
  expect(useGame.getState().windows.sed.open).toBe(false)
  expect(document.activeElement === help).toBe(true)
})

it('keeps illustrated notes in the work notebook, including earlier but not locked skills', () => {
  const sim = useGame.getState().sim
  useGame.setState({ sim: { ...sim, dayIndex: 1 } })
  const current = CONTENT.days[1]!
  render(<Notebook />)
  expect(host.querySelector('.notebook-page')?.textContent).toContain(current.goals[0]!.text)
  click('Разбор урока')
  expect(host.querySelector('.nb-text')?.textContent).toBe(current.lesson.pages[0]!.text)
  const skills = host.querySelector<HTMLSelectElement>('.notebook-page select')!
  expect(skills.options).toHaveLength(2)
  click(current.lesson.pages[2]!.title)
  act(() => {
    skills.selectedIndex = 0
    skills.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelector('.nb-text')?.textContent).toBe(day.lesson.pages[0]!.text)
  expect(host.querySelector('.practice')).toBeNull()
  expect(useCampaign.getState().progress.lessonScore).toBeNull()
  expect(useGame.getState().sim.tick).toBe(sim.tick)
})

it('shows the next skill and actual first vs best score, including zero, without inventing legacy attempts', () => {
  const campaign = useCampaign.getState()
  campaign.startDay()
  campaign.advance('briefing')
  campaign.recordLesson(0)
  campaign.recordLesson(1)
  campaign.advance('lesson')
  useGame.getState().finishDay()
  campaign.advance('work')
  campaign.advance('debrief')
  render(<CampaignMap />)
  const current = CONTENT.days[1]!
  expect(host.querySelectorAll('.calendar tbody tr')).toHaveLength(CONTENT.days.length)
  expect(host.querySelector('.today-card')?.textContent).toContain(current.goals[0]!.text)
  expect(host.querySelector('.learning-path [aria-current="step"]')?.textContent).toContain('1–3')
  expect(host.querySelector('.learning-count')?.textContent).toContain('1 из 12')
  expect(host.querySelector('.calendar [data-state="done"]')?.textContent).toContain('100 %')
  click(host.querySelector<HTMLButtonElement>('.day-card[data-state="done"] .dc-open')!)
  const scores = () => host.querySelector('.lesson-scores')?.textContent
  expect(scores()).toContain('Первая попытка: 0 %')
  expect(scores()).toContain('Лучший результат: 100 %')
  expect(scores()).toContain('Попыток: 2')
  const { progress } = useCampaign.getState()
  const legacy = { ...progress.results['1']!, lessonFirst: undefined, lessonAttempts: undefined }
  act(() => useCampaign.setState({ progress: { ...progress, results: { 1: legacy } } }))
  expect(scores()).toContain('Лучший результат: 100 %')
  expect(scores()).not.toContain('Первая попытка')
  expect(scores()).not.toContain('Попыток')
  click(t('map.close'))
  click(t('map.start') + ' 2')
  expect(useCampaign.getState().progress.phase).toBe('briefing')
})

it('keeps the fast start brief and states the observation and overtime criteria used for grading', () => {
  expect(day.briefing).toHaveLength(1)
  for (const n of [2, 3, 4, 5, 6, 7, 11, 12]) expect(CONTENT.days[n - 1]!.briefing.length).toBeLessThanOrEqual(2)
  const observation = CONTENT.days[2]!.goals[0]!
  expect(observation.text).toContain(`${Number(observation.params['min']) * 100} %`)
  const overtime = CONTENT.days[5]!.goals.find((g) => g.type === 'overtimeMax')!
  const time = CONTENT.balance.time
  expect(overtime.text).toContain(formatClock(time.normalEndMinute - time.dayStartMinute + Number(overtime.params['max'])))
  expect(t('hints.overtimeMax')).toContain(formatClock(time.normalEndMinute - time.dayStartMinute + Number(overtime.params['max'])))
  expect(t('fig.dayBar.end')).toBe(formatClock(time.normalEndMinute - time.dayStartMinute))
})

it('does not narrate a specific installed device or assume the defense outcome from star count', () => {
  const workshop = CONTENT.days[10]!
  expect(workshop.events.flatMap((e) => e.lines.map((l) => l.text)).join(' ')).not.toContain('дата сама ставится')
  const finale = CONTENT.days[11]!
  const thresholds = CONTENT.progression.defenseOutcomes
  for (const [i, min] of [thresholds.pilot, thresholds.standard].entries()) {
    expect(finale.goals[i]!.text).toContain(`${min} из ${CONTENT.minigames.defense.questions.length}`)
  }
  expect(finale.debrief.mid.map((l) => l.text).join(' ')).not.toMatch(/пилот/i)
})
