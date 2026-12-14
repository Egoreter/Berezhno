import { useEffect } from 'react'
import { dayAt, t, type DayDef } from './content-api'
import { useGame } from './state/store'
import { useCampaign } from './state/campaign'
import type { Phase } from './campaign/progress'
import { boot, startAutosave } from './net/persistence'
import { RisoDefs } from './art/riso'
import { Backdrop } from './art/Backdrop'

import { AuthScreen } from './app/AuthScreen'
import { CampaignMap } from './app/CampaignMap'
import { Scene } from './app/Scene'
import { handoff } from './app/ShiftReview'
import { WorkDay } from './app/WorkDay'
import { Debrief, KaizenScreen } from './app/Debrief'
import { LessonPlayer } from './lessons/LessonPlayer'
import { MinigameHost } from './minigames/Screens'
import { dateOf, weekdayName } from './sim'
import { formatDate } from './ui/lookup'
import './app/app.css'

/**
 * Корень: вход на стенд → календарь → ход дня по фазам. Симуляция живёт в useGame,
 * кампания — в useCampaign, сохранение — в net/persistence.
 */
export default function App(): JSX.Element {
  const mode = useCampaign((s) => s.mode)
  const phase = useCampaign((s) => s.progress.phase)
  const dayIndex = useGame((s) => s.sim.dayIndex)

  useEffect(() => { void boot() }, [])
  useEffect(() => (mode === 'ready' ? startAutosave() : undefined), [mode])

  return (
    <>
      <RisoDefs />
      {mode === 'loading' && <Splash />}
      {mode === 'auth' && <AuthScreen />}
      {mode === 'ready' && <PhaseView phase={phase} day={dayAt(dayIndex)} dayIndex={dayIndex} />}
      <SaveBadge />
    </>
  )
}

function PhaseView({ phase, day, dayIndex }: { phase: Phase; day: DayDef | null; dayIndex: number }): JSX.Element {
  const advance = useCampaign((s) => s.advance)
  const owned = useGame((s) => s.sim.kaizen.owned)
  const room = { tidy: owned.includes('a4_folders'), board: owned.includes('a8_kanban'), diploma: false }

  // Фаза, которой у этого дня нет (свободный режим, старое сохранение) — идём дальше.
  useEffect(() => {
    if (!day && (phase === 'briefing' || phase === 'lesson' || phase === 'morning' || phase === 'evening' || phase === 'epilogue')) advance(phase)
  }, [day, phase, advance])

  switch (phase) {
    case 'map':
      return <CampaignMap />
    case 'briefing':
    case 'epilogue': {
      const lines = phase === 'briefing'
        ? [...handoff(useGame.getState().sim, useCampaign.getState().progress), ...(day?.briefing ?? [])]
        : day?.epilogue ?? []
      const kicker = day ? `${t('map.day')} ${day.number} · ${weekdayName((dayIndex % 5) + 1)}, ${formatDate(dateOf(dayIndex))}` : ''
      return (
        <div className="scene-wrap">
          <Backdrop {...room} minute={phase === 'briefing' ? 0 : 540} />

          <Scene lines={lines} kicker={kicker} title={phase === 'briefing' ? day?.title : t('scene.epilogue')} onDone={() => advance(phase)} />
        </div>
      )
    }
    case 'lesson':
      return day ? <LessonPlayer day={day} onDone={() => advance('lesson')} /> : <Splash />
    case 'morning':
    case 'evening': {
      const id = phase === 'morning' ? day?.mechanics.morning : day?.mechanics.evening
      return id ? <MinigameHost key={`${dayIndex}-${phase}`} id={id} onDone={() => advance(phase)} /> : <Splash />
    }
    case 'work':
      return <WorkDay day={day} />
    case 'debrief':
      return <Debrief day={day} />
    case 'kaizen':
      return <KaizenScreen />
  }
}

function Splash(): JSX.Element {
  return (
    <main className="splash">
      <h1>{t('app.title')}</h1>
      <p>{t('app.loading')}</p>
    </main>
  )
}

function SaveBadge(): JSX.Element | null {
  const state = useCampaign((s) => s.saveState)
  if (state === 'idle' || state === 'saved') return null
  return <div className="save-badge" data-state={state} role="status">{t(`app.save.${state}`)}</div>
}
