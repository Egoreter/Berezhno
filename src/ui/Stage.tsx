import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { CONTENT, dayAt, t, type PanelId } from '../content-api'
import { activeWindow, useGame, type WindowId } from '@state/store'
import { Fatigue, Tasks, dateOf, formatClock, isOvertime, minuteOfDay, weekdayName } from '@sim/index'
import { citizenName, formatDate, shortName } from './lookup'
import { Window } from './Window'
import { Sed, DocumentCard } from './sed/Sed'
import { Files } from './files/Files'
import { Queue } from './Queue'
import { Interrupts } from './Interrupts'
import { Notebook } from './Notebook'
import { Tutorial, startTutorial } from './Tutorial'
import { Backdrop } from '../art/Backdrop'
import { Icon } from '../art/icons'
import { play, setAmbienceVolume, setFoleyVolume, startAmbience } from '../audio/foley'

/**
 * Рабочий стол (ТЗ §13.1). Диегетично всё, что можно: за окнами «Вектора» — кабинет,
 * который меняется вместе с игроком. Недиегетичны верхняя полоса и колонка людей справа.
 * Итоги и кайдзен-час — отдельные фазы дня (src/app), а не окна.
 */

type Props = {
  /** Сцена или решение временно блокируют работу, не меняя выбранную скорость. */
  suspended?: boolean
  /** Доски дня: канбан (клавиша 4), доска отдела (клавиша 5). */
  panels?: readonly PanelId[]
  /** День закончился: ушли домой или наступило 22:00. */
  onDayOver?: () => void
  onRestart?: () => void
  /** Окна досок и оверлеи дня — от обёртки рабочего дня. */
  children?: ReactNode
  goals?: ReactNode
  /** Кабинет разобран, на стене доска, грамота — что рисовать на фоне. */
  room?: { tidy: boolean; board: boolean; diploma: boolean }
}

const HOTKEYS: Record<string, WindowId> = { '1': 'sed', '2': 'files', '3': 'notebook', '4': 'kanban', '5': 'dept' }

export function Stage({ panels = [], suspended = false, onDayOver, onRestart, children, goals, room }: Props): JSX.Element {
  const sim = useGame((s) => s.sim)
  const settings = useGame((s) => s.settings)
  const speed = useGame((s) => s.speed)
  const setSpeed = useGame((s) => s.setSpeed)
  const idleMinute = useGame((s) => s.idleMinute)
  const finishDay = useGame((s) => s.finishDay)
  const openWindow = useGame((s) => s.openWindow)
  const windows = useGame((s) => s.windows)
  const task = useGame((s) => s.sim.tasks.find((x) => x.id === s.selectedTaskId))
  const lastPulse = useGame((s) => s.lastPulse)
  const startedRef = useRef(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const stage = stageRef.current
    const bar = barRef.current
    if (!stage || !bar) return
    const update = (): void => {
      if (bar.offsetHeight > 0) stage.style.setProperty('--topbar-h', `${bar.offsetHeight}px`)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  /* Ход времени в простое: пауза / 1× / 2× / 4× (ТЗ §17.3). */
  useEffect(() => {
    if (suspended || speed === 0 || sim.dayOver) return
    const ms = (CONTENT.balance.time.realSecondsPerTick * 1000) / speed
    const id = window.setInterval(idleMinute, ms)
    return () => window.clearInterval(id)
  }, [suspended, speed, sim.dayOver, idleMinute])

  useEffect(() => {
    if (!sim.dayOver) return
    play('lightsOut')
    onDayOver?.()
  }, [sim.dayOver, onDayOver])

  /* Звуковой ландшафт кабинета включается с первым действием игрока. */
  useEffect(() => {
    if (suspended) return
    const kick = (): void => {
      if (startedRef.current) return
      startedRef.current = true
      startAmbience(settings.volumeAmbience)
    }
    window.addEventListener('pointerdown', kick, { once: true })
    window.addEventListener('keydown', kick, { once: true })
    return () => {
      window.removeEventListener('pointerdown', kick)
      window.removeEventListener('keydown', kick)
    }
  }, [suspended, settings.volumeAmbience])

  useEffect(() => { setFoleyVolume(settings.volumeFoley) }, [settings.volumeFoley])
  useEffect(() => {
    setAmbienceVolume(suspended ? 0 : settings.volumeAmbience)
    return () => setAmbienceVolume(0)
  }, [suspended, settings.volumeAmbience])

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--text-scale', String(settings.textScale))
    root.dataset['reduced'] = String(settings.reducedMotion)
    root.dataset['dyslexic'] = String(settings.dyslexicFont)
  }, [settings])

  /* Горячие клавиши: всё проходится с клавиатуры (ТЗ §19.1). */
  useEffect(() => {
    if (suspended) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || useGame.getState().tourStep !== null) return
      const target = e.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return
      const w = HOTKEYS[e.key]
      const allowed = w && (w !== 'kanban' || panels.includes('kanban')) && (w !== 'dept' || panels.includes('dept'))
      if (w && allowed) { openWindow(w); play('drawer') }
      if (e.key === ' ' && !(target instanceof Element && target.closest('button, [role="button"]'))) {
        e.preventDefault()
        setSpeed(speed === 0 ? 1 : 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [suspended, openWindow, setSpeed, speed, panels])

  const light = useLight()
  const band = Fatigue.band(sim.stamina)


  return (
    <div
      ref={stageRef}
      className="stage"
      data-fatigued={!settings.reducedMotion && band.blur > 0}
      data-pulse={lastPulse?.key ?? ''}
      style={{

        '--light-warmth': light.warmth,
        '--light-dim': settings.reducedMotion ? light.dim * 0.5 : light.dim + band.dim,
        '--blur-edge': `${settings.reducedMotion ? 0 : band.blur}px`,
      } as React.CSSProperties}
    >
      <Backdrop tidy={room?.tidy ?? false} board={room?.board ?? false} diploma={room?.diploma ?? false} minute={sim.tick} />
      <TopBar barRef={barRef} onEndDay={finishDay} onRestart={onRestart} />

      <nav className="shortcuts" aria-label={t('app.title')}>
        <Shortcut id="sed" hotkey="1" icon="sed" label={t('windows.sed')} badge={sim.tasks.filter((x) => x.status === 'new').length} />
        {windows.doc.open && task && <Shortcut id="doc" icon="mail" label={`${t('windows.doc')} № ${task.inNumber}`} />}
        <Shortcut id="files" hotkey="2" icon="files" label={t('windows.files')} />
        <Shortcut id="notebook" hotkey="3" icon="notebook" label={t('windows.notebook')} />
        {panels.includes('kanban') && <Shortcut id="kanban" hotkey="4" icon="kanban" label={t('windows.kanban')} />}
        {panels.includes('dept') && <Shortcut id="dept" hotkey="5" icon="dept" label={t('windows.dept')} />}
        <div className="minimized">
          {Object.values(windows).filter((w) => w.open && w.minimized).map((w) => (
            <button key={w.id} type="button" title={t('queue.expand')} onClick={() => openWindow(w.id)}>
              ↑ {t(`windows.${w.id}`)}
            </button>
          ))}
        </div>
      </nav>

      <Window id="sed" title={t('windows.sed')}><Sed /></Window>
      <Window id="files" title={t('windows.files')}><Files /></Window>
      <Window id="doc" title={task ? `${t('sed.card.title')} № ${task.inNumber} · ${shortName(citizenName(sim, task.citizenId))}` : t('sed.card.title')}><DocumentCard /></Window>
      <Window id="notebook" title={t('windows.notebook')}><Notebook /></Window>
      {children}

      <Queue goals={goals} notices={<Interrupts />} />
      <Tutorial />
    </div>
  )
}

function Shortcut({ id, hotkey, icon, label, badge }: { id: WindowId; hotkey?: string; icon: string; label: string; badge?: number }): JSX.Element {
  const openWindow = useGame((s) => s.openWindow)
  const current = useGame(activeWindow) === id
  return (
    <button type="button" className="shortcut" data-tour={`shortcut-${id}`} aria-keyshortcuts={hotkey}
      title={hotkey ? `${label} · ${t('topbar.hotkey')} ${hotkey}` : label} aria-current={current ? 'true' : undefined}
      onClick={() => { openWindow(id); play('drawer') }}>
      {hotkey && <span className="key" aria-hidden="true">{hotkey}</span>}
      <span className="glyph" aria-hidden="true"><Icon name={icon} size={23} /></span>
      <span className="shortcut-label">{label}</span>
      {badge !== undefined && badge > 0 && <span className="badge">{badge}</span>}
    </button>
  )
}

function TopBar({ barRef, onEndDay, onRestart }: { barRef: RefObject<HTMLDivElement>; onEndDay: () => void; onRestart?: () => void }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const speed = useGame((s) => s.speed)
  const setSpeed = useGame((s) => s.setSpeed)
  const overtime = isOvertime(sim.tick)
  const { normalEndMinute, dayStartMinute } = CONTENT.balance.time
  const elapsed = Math.min(100, 100 * sim.tick / (normalEndMinute - dayStartMinute))
  const day = dayAt(sim.dayIndex)

  return (
    <div className="topbar" ref={barRef}>
      <span className="clock" data-overtime={overtime}>{formatClock(sim.tick)}</span>
      <span className="day-chip">

        <span>
          {day ? `${t('map.day')} ${day.number} · ${day.skill.name}` : t('topbar.freeDay')}
          <small>{weekdayName(sim.weekday)}, {formatDate(dateOf(sim.dayIndex))}</small>
        </span>
      </span>
      <span className="spacer" />
      <span className="wip" title={t('topbar.wipHint')}>{t('topbar.wip')} {Tasks.wip(sim)} · {t('topbar.open')} {sim.tasks.filter((x) => x.status !== 'closed').length}</span>
      <span className="speeds" data-tour="speed" role="group" aria-label={t('tutorial.steps.speed.title')}>
        {CONTENT.balance.time.speeds.map((n) => (
          <button key={n} type="button" aria-pressed={speed === n} title={n === 0 ? t('topbar.pauseHint') : t('topbar.speedHint')}
            aria-label={n === 0 ? t('topbar.pause') : `${n}×`} onClick={() => setSpeed(n)}>
            {n === 0 ? <Icon name="pause" size={14} /> : `${n}×`}
          </button>
        ))}
      </span>
      {onRestart && (
        <button type="button" title={t('topbar.restartHint')} aria-label={t('topbar.restartHint')}
          onClick={() => { if (window.confirm(t('topbar.restartConfirm'))) onRestart() }}>
          <Icon name="restart" size={16} />
        </button>
      )}
      <button type="button" data-tour="endDay" disabled={sim.dayOver}
        // До конца рабочего дня уход — необратимое решение, переспрашиваем.
        onClick={() => { if (overtime || window.confirm(t('topbar.endDayConfirm'))) onEndDay() }}>
        <Icon name="door" size={16} /> {t('topbar.endDay')}
      </button>
      <button type="button" title={t('tutorial.replay')} aria-label={t('tutorial.replay')} onClick={startTutorial}><Icon name="help" size={16} /></button>
      <div className="sun-strip" role="progressbar" aria-label={t('topbar.elapsed')}
        aria-valuenow={Math.floor(elapsed)} style={{ width: `${elapsed}%` }} />
    </div>
  )
}

/**
 * ТЗ §14.3. Свет как главный носитель состояния.
 * 09:00 — холодный свет из окна. 11:00–15:00 — плоский люминесцентный.
 * 16:30 — тёплая полоса. 18:00+ — только настольная лампа.
 */
function useLight(): { warmth: number; dim: number } {
  const tick = useGame((s) => s.sim.tick)
  return useMemo(() => {
    const m = minuteOfDay(tick)
    if (m < 10 * 60) return { warmth: 0, dim: 0 }
    if (m < 15 * 60) return { warmth: 0.04, dim: 0.02 }
    if (m < 16 * 60 + 30) return { warmth: 0.18, dim: 0.03 }
    if (m < 18 * 60) return { warmth: 0.42, dim: 0.06 }
    if (m < 20 * 60) return { warmth: 0.78, dim: 0.16 }
    return { warmth: 1, dim: 0.28 }
  }, [tick])
}
