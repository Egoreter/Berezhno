import { useLayoutEffect, useRef } from 'react'
import { CONTENT, t, type DayDef } from '../content-api'
import type { Loss } from '../campaign/reflection'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { evaluateGoals } from '../campaign/goals'
import { debriefTier } from '../campaign/progress'
import { Summary } from '../ui/Summary'
import { KaizenHour } from '../ui/KaizenHour'
import { Icon, Star } from '../art/icons'
import { Portrait } from '../art/Portrait'
import { callName, speakerOf } from './Scene'
import { ShiftReview } from './ShiftReview'

/**
 * Итоги дня — отчёт на бланке: оценка по целям, слова наставника,
 * внедрённые улучшения и полоса дня. Отсюда — переиграть день или идти дальше.
 */
export function Debrief({ day }: { day: DayDef | null }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const progress = useCampaign((s) => s.progress)
  const result = useCampaign((s) => s.lastResult)
  const advance = useCampaign((s) => s.advance)
  const restartDay = useCampaign((s) => s.restartDay)
  const report = useRef<HTMLElement>(null)
  useLayoutEffect(() => { report.current?.focus({ preventScroll: true }) }, [])
  const repeat = (loss?: Loss): void => {
    if (window.confirm(t('debrief.replayConfirm'))) restartDay(loss)
  }

  if (!day) {
    return (
      <main className="debrief">
        <section ref={report} className="report" tabIndex={0} aria-labelledby="report-title">
          <h1 id="report-title">{t('debrief.freeTitle')}</h1>
          <ShiftReview sim={sim} progress={progress} />
          <Summary />
        </section>
        <footer className="debrief-foot"><button type="button" className="primary big" onClick={() => advance('debrief')}>{t('debrief.next')}</button></footer>
      </main>
    )
  }

  const statuses = evaluateGoals(day.goals, { sim, final: true, minigames: progress.minigames, lessonScore: progress.lessonScore })
  const stars = result?.stars ?? statuses.filter((s) => s.done).length
  const lines = day.debrief[debriefTier(stars)]
  const mentor = speakerOf(day.mentor)
  const best = progress.results[String(day.number)]?.stars ?? 0

  return (
    <main className="debrief">
      <section ref={report} className="report" tabIndex={0} aria-labelledby="report-title">
        <header className="report-head">

          <div>
            <div className="kicker">{t('debrief.kicker')} · {t('map.day')} {day.number}</div>
            <h1 id="report-title">{day.skill.name}</h1>
          </div>
          <div className="report-score"><Star on size={18} /><span className="sr-only">{t('map.score')}: </span><span className="mono">{stars} / 3</span></div>
        </header>

        <div className="report-grid">
          <div>
            <h3>{t('debrief.goals')}</h3>
            <ul className="goal-list">
              {statuses.map((s) => (
                <li key={s.id} data-done={s.done} data-kind={s.kind}>
                  <Icon name={s.done ? 'check' : 'cross'} size={18} />
                  <span>{s.text}</span>
                  <span className="mono muted">{s.progress}</span>
                </li>
              ))}
            </ul>
            {progress.lessonScore !== null && (day.kind === 'finale' || progress.lessonFirst == null) && (
              <p className="mono">{t('debrief.lesson')}: {Math.round(progress.lessonScore * 100)} %
                {progress.lessonScore >= CONTENT.progression.lessonPass && <span className="tag">{t('lesson.pass')}</span>}</p>
            )}
            {best > stars && <p className="hint">{t('debrief.bestKept')} {best} ★</p>}

            {result && result.rewards.length > 0 && (
              <div className="rewards">
                <h3>{t('debrief.rewards')}</h3>
                {result.rewards.map((r) => <p key={r} className="reward-line"><span className="mini-stamp">{t('debrief.implemented')}</span> {r}</p>)}
              </div>
            )}
          </div>

          <div className="mentor-says">
            <Portrait id={mentor.id} name={mentor.name} age={mentor.age} mood={lines[0]?.mood ?? 'neutral'} size={120} />
            <div>
              <b>{callName(mentor.name)}</b>
              {lines.map((l, i) => <p key={i} className="bubble-sm">{l.text}</p>)}
            </div>
          </div>
        </div>

        {day.kind === 'work' && <>
          <ShiftReview sim={sim} progress={progress} onRepeat={repeat} />
          <Summary hideDayBar={day.mechanics.hide.includes('dayBar')} />
        </>}
      </section>

      <footer className="debrief-foot">
        {day.kind === 'work' && <button type="button" onClick={() => repeat()}><Icon name="restart" /> {t('debrief.replay')}</button>}
        <span className="muted">{day.skill.tagline}</span>
        <button type="button" className="primary big" onClick={() => advance('debrief')}>{t('debrief.next')} <Icon name="arrowRight" /></button>
      </footer>
    </main>
  )
}

/** Кайдзен-час: вечер, настольная лампа, дерево улучшений. Потом — домой и в календарь. */
export function KaizenScreen(): JSX.Element {
  const advance = useCampaign((s) => s.advance)
  return (
    <main className="kaizen-screen">
      <KaizenHour onDone={() => advance('kaizen')} />
    </main>
  )
}
