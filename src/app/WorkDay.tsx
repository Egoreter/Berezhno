import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { t, type DayDef, type DayEvent, type Line } from '../content-api'
import { Stage } from '../ui/Stage'
import { Window } from '../ui/Window'
import { startTutorial, tourSeen } from '../ui/Tutorial'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { evaluateGoals, type GoalStatus } from '../campaign/goals'
import { Scene } from './Scene'
import { KanbanBoard, DeptBoard, StopwatchWidget } from './Panels'
import { Icon } from '../art/icons'
import { Portrait } from '../art/Portrait'

/**
 * Рабочий день кампании: стол «Вектора» плюс то, что делает день уроком —
 * цели смены, сюжетные события по часам, доски дня и подсказки Нины.
 */
export function WorkDay({ day }: { day: DayDef | null }): JSX.Element {
  const advance = useCampaign((s) => s.advance)
  const restartDay = useCampaign((s) => s.restartDay)
  const shown = useCampaign((s) => s.progress.shownEvents)
  const markEvent = useCampaign((s) => s.markEvent)
  const ending = useCampaign((s) => s.progress.ending)
  const sim = useGame((s) => s.sim)
  const panels = day?.mechanics.panels ?? []

  // Первый день — тур по интерфейсу, если игрок его ещё не видел.
  useEffect(() => {
    if (day?.mechanics.tour && !tourSeen()) startTutorial()
  }, [day])

  const pending = useMemo(() => nextEvent(day, sim.tick, sim.dayOver, shown, sim.stopwatch), [day, sim.tick, sim.dayOver, shown, sim.stopwatch])

  // Сцена ставит время на паузу: пока говорят — не работают.
  useEffect(() => {
    if (pending) useGame.getState().setSpeed(0)
  }, [pending?.id])

  const finish = (ev: { id: string; effect?: DayEvent['effect'] }): void => {
    markEvent(ev.id)
    const g = useGame.getState()
    if (ev.effect?.type === 'stopwatch') g.dispatch({ t: 'startStopwatch' })
    if (ev.effect?.type === 'panel') g.openWindow(ev.effect.panel)
    g.setSpeed(1)
  }

  // Конец дня переводит фазу ровно один раз: эффект может сработать повторно (StrictMode, перезагрузка).
  const onDayOver = useCallback(() => {
    advance('work')
  }, [advance])

  const room = {
    tidy: sim.kaizen.owned.includes('a4_folders'),
    board: sim.kaizen.owned.includes('a8_kanban'),
    diploma: ending === 'standard' || ending === 'pilot',
  }

  return (
    <Stage panels={panels} onDayOver={onDayOver} onRestart={day ? restartDay : undefined} room={room} goals={day && <DayGoals day={day} />}>
      {panels.includes('kanban') && <Window id="kanban" title={t('windows.kanban')}><KanbanBoard /></Window>}
      {panels.includes('dept') && <Window id="dept" title={t('windows.dept')}><DeptBoard /></Window>}
      {panels.includes('stopwatch') && <StopwatchWidget />}

      {day && !pending && <MentorHint day={day} />}
      {pending && <Scene key={pending.id} overlay lines={pending.lines} onDone={() => finish(pending)} />}
    </Stage>
  )
}

type Pending = { id: string; lines: readonly Line[]; effect?: DayEvent['effect'] }

/** Следующее непоказанное событие дня, время которого пришло. Замер Нины — сцена по факту, а не по часам. */
function nextEvent(
  day: DayDef | null,
  tick: number,
  dayOver: boolean,
  shown: readonly string[],
  stopwatch: ReturnType<typeof useGame.getState>['sim']['stopwatch'],
): Pending | null {
  if (!day || dayOver) return null
  if (stopwatch?.done && !shown.includes('stopwatch_result')) {
    const fill = (s: string): string => s.replace('{{total}}', String(stopwatch.total)).replace('{{search}}', String(stopwatch.search))
    return {
      id: 'stopwatch_result',
      lines: [
        { speaker: 'nina', text: fill(t('work.stopwatch.l1')) },
        { speaker: 'player', text: t('work.stopwatch.l2') },
        { speaker: 'nina', text: t('work.stopwatch.l3') },
      ],
    }
  }
  const ev = day.events.find((e) => tick >= e.minute && !shown.includes(e.id))
  return ev ? { id: ev.id, lines: ev.lines, effect: ev.effect } : null
}

/* ─── Цели смены ──────────────────────────────────────────────────── */

function DayGoals({ day }: { day: DayDef }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const progress = useCampaign((s) => s.progress)
  const [open, setOpen] = useState(true)
  const statuses = evaluateGoals(day.goals, { sim, final: false, minigames: progress.minigames, lessonScore: progress.lessonScore })
  const done = statuses.filter((s) => s.done).length

  return (
    <section className="day-goals" aria-label={t('goals.title')}>
      <button type="button" className="gs-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{t('goals.title')}</span>
        <span className="mono">{done}/{statuses.length}</span>
      </button>
      {open && (
        <ul>
          {statuses.map((s) => <GoalRow key={s.id} s={s} />)}
        </ul>
      )}
    </section>
  )
}

function GoalRow({ s }: { s: GoalStatus }): JSX.Element {
  const state = s.done ? 'done' : s.failed ? 'failed' : s.pending ? 'pending' : 'open'
  return (
    <li data-state={state} data-kind={s.kind}>
      <span className="gs-mark" aria-hidden="true">{s.done ? <Icon name="check" size={16} /> : s.failed ? <Icon name="cross" size={16} /> : '·'}</span>
      <span className="gs-text">{s.text}</span>
      <span className="gs-progress mono">{s.progress}</span>
    </li>
  )
}

/* ─── Подсказка наставника при простое ────────────────────────────── */

const IDLE_MINUTES = 40

/**
 * Если игрок долго ничего не делает, а дела есть, Нина подсказывает — по первой
 * невыполненной цели дня. Подсказку можно закрыть; следующая — после нового простоя.
 */
function MentorHint({ day }: { day: DayDef }): JSX.Element | null {
  const tick = useGame((s) => s.sim.tick)
  const logLen = useGame((s) => s.log.length)
  const progress = useCampaign((s) => s.progress)
  const lastAction = useRef({ len: logLen, tick })
  const [dismissedAt, setDismissedAt] = useState(-1)

  if (logLen !== lastAction.current.len) lastAction.current = { len: logLen, tick }
  const idle = tick - lastAction.current.tick
  if (idle < IDLE_MINUTES || dismissedAt === lastAction.current.tick) return null

  const sim = useGame.getState().sim
  const statuses = evaluateGoals(day.goals, { sim, final: false, minigames: progress.minigames, lessonScore: progress.lessonScore })
  const target = statuses.find((s) => !s.done && !s.failed)
  const goal = day.goals.find((g) => g.id === target?.id)
  const text = goal ? t(`hints.${goal.type}`) : t('hints.default')

  return (
    <div className="mentor-hint" role="status">
      <Portrait id={day.mentor} name="" age={52} mood="neutral" size={54} />
      <p>{text.startsWith('hints.') ? t('hints.default') : text}</p>
      <button type="button" className="quiet" onClick={() => setDismissedAt(lastAction.current.tick)}>{t('hints.ok')}</button>
    </div>
  )
}
