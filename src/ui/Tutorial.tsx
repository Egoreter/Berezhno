import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { t } from '../content-api'
import { useGame, type WindowId } from '@state/store'
import { Tasks } from '@sim/index'
import { play } from '../audio/foley'

/**
 * Обучение по просьбе заказчика. Отступление от ТЗ §13.1 сделано мягким:
 * подсказка снимается на любом шаге, повторно — только по кнопке «?».
 * Тексты шагов — content/ui/strings.ru.json → tutorial.steps.<id>.
 */

type Step = { id: string; target?: string; open?: WindowId }

export const TOUR_STEPS: readonly Step[] = [
  { id: 'welcome' },
  { id: 'clock', target: '.topbar .clock' },
  { id: 'speed', target: '[data-tour="speed"]' },
  { id: 'shortcuts', target: '.shortcuts' },
  { id: 'sed', target: '[data-tour="sed"]', open: 'sed' },
  { id: 'doc', target: '[data-tour="doc"] .sheet', open: 'doc' },
  { id: 'actions', target: '[data-tour="doc"] .actions', open: 'doc' },
  { id: 'queue', target: '.queue' },
  { id: 'interrupts' },
  { id: 'files', target: '[data-tour="files"]', open: 'files' },
  { id: 'notebook', target: '[data-tour="notebook"]', open: 'notebook' },
  { id: 'endDay', target: '[data-tour="endDay"]' },
  { id: 'finish' },
]

const SEEN_KEY = 'bk.tutorialDone'
const CARD_W = 420

/** Справка не должна снимать паузу игрока, менять его раскладку или выбор дела. */
type Desk = Pick<ReturnType<typeof useGame.getState>, 'windows' | 'topZ' | 'speed' | 'selectedTaskId'>
let before: Desk | null = null
let trigger: HTMLElement | null = null

/** Повторяемый тур по кнопке «?». */
export function startTutorial(): void {
  const g = useGame.getState()
  if (g.tourStep !== null) return
  before = { windows: g.windows, topZ: g.topZ, speed: g.speed, selectedTaskId: g.selectedTaskId }
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  g.setSpeed(0)
  g.setTourStep(0)
}

export function tourSeen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return false }
}

function markSeen(): void {
  try { localStorage.setItem(SEEN_KEY, '1') } catch { /* приватное окно — покажем ещё раз, не страшно */ }
}

/** Карточку ставим туда, где есть место: под целью, над ней, сбоку, иначе в угол. */
function place(r: DOMRect | null): CSSProperties {
  if (!r) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const gap = 14
  const room = 230
  const left = Math.max(12, Math.min(r.left, vw - CARD_W - 12))
  if (vh - r.bottom > room) return { left, top: r.bottom + gap }
  if (r.top > room) return { left, bottom: vh - r.top + gap }
  if (vw - r.right > CARD_W + gap * 2) return { left: r.right + gap, top: Math.max(12, r.top) }
  if (r.left > CARD_W + gap * 2) return { left: r.left - CARD_W - gap, top: Math.max(12, r.top) }
  return { right: 24, bottom: 24 }
}

export function Tutorial(): JSX.Element | null {
  const step = useGame((s) => s.tourStep)
  const setStep = useGame((s) => s.setTourStep)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  const current = step === null ? null : TOUR_STEPS[step] ?? null

  // Шаг открывает нужное окно и подсвечивает цель.
  useEffect(() => {
    if (!current) return
    const g = useGame.getState()
    if (current.open === 'doc' && !g.sim.tasks.some((x) => x.id === g.selectedTaskId)) {
      // Тот, кто ждёт дольше всех, — как в очереди справа. Открытие без чтения времени не тратит.
      const first = g.sim.tasks
        .filter((x) => x.status !== 'closed')
        .sort((a, b) => Tasks.waitingDays(b, g.sim.dayIndex) - Tasks.waitingDays(a, g.sim.dayIndex))[0]
      if (first) g.selectTask(first.id)
    }
    if (current.open) g.openWindow(current.open)

    const measure = (): void => {
      const el = current.target ? document.querySelector(current.target) : null
      setRect(el ? el.getBoundingClientRect() : null)
    }
    const id = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    nextRef.current?.focus()
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('resize', measure)
    }
  }, [current])

  // Пока идёт обучение, клавиши игры не срабатывают: пробел не снимет паузу, Esc не закроет окно.
  useEffect(() => {
    if (step === null) return
    const onKey = (e: KeyboardEvent): void => {
      e.stopPropagation()
      if (e.key === 'Tab') {
        const buttons = nextRef.current?.parentElement?.querySelectorAll('button')
        if (!buttons?.length) return
        const first = buttons[0]!
        const last = buttons[buttons.length - 1]!
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        }
        return
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) return
      const handled: Record<string, () => void> = {
        Enter: () => go(1),
        ArrowRight: () => go(1),
        ArrowLeft: () => go(-1),
        Escape: finish,
      }
      if (handled[e.key] || e.key === ' ') e.preventDefault()
      handled[e.key]?.()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  if (!current || step === null) return null

  function finish(): void {
    markSeen()
    useGame.setState({ ...before, tourStep: null })
    before = null
    trigger?.focus()
    trigger = null
    setRect(null)
  }

  function go(delta: number): void {
    const next = (step ?? 0) + delta
    if (next < 0) return
    if (next >= TOUR_STEPS.length) { finish(); return }
    play('pageTurn')
    setStep(next)
  }

  const isFirst = step === 0
  const isLast = step === TOUR_STEPS.length - 1
  const pad = 6

  return (
    <div className="tour" data-dim={!rect} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect && (
        <div
          className="tour-spot"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
        />
      )}
      <div className="tour-card" style={{ ...place(rect), width: CARD_W }}>
        {!isFirst && !isLast && (
          <div className="tour-count">{t('tutorial.step')} {step} {t('tutorial.of')} {TOUR_STEPS.length - 2}</div>
        )}
        <h2 id="tour-title">{t(`tutorial.steps.${current.id}.title`)}</h2>
        <p aria-live="polite">{t(`tutorial.steps.${current.id}.text`)}</p>
        {current.id === 'notebook' && <p>Откройте «Разбор урока», чтобы вернуться к схемам и примерам.</p>}
        <div className="tour-acts">
          {!isLast && (
            <button type="button" className="tour-skip" onClick={finish}>
              {isFirst ? t('tutorial.skipFirst') : t('tutorial.skip')}
            </button>
          )}
          <span style={{ flex: 1 }} />
          {!isFirst && !isLast && <button type="button" onClick={() => go(-1)}>{t('tutorial.back')}</button>}
          <button ref={nextRef} type="button" className="tour-next" onClick={() => go(1)}>
            {isFirst ? t('tutorial.start') : isLast ? t('tutorial.done') : t('tutorial.next')}
          </button>
        </div>
      </div>
    </div>
  )
}
