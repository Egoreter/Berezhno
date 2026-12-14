import type { ReactNode } from 'react'
import { dayAt, t, type MinigameId } from '../content-api'
import { useGame } from '../state/store'
import type { PlayerInput } from '../sim'
import type { FlowEvidence } from '../campaign/progress'
import { Icon } from '../art/icons'

export type Finish = (score: number, actions?: readonly PlayerInput[], flow?: FlowEvidence) => void

export function MgFrame({ kicker, title, intro, children, footer }: { kicker: string; title: string; intro: string; children: ReactNode; footer: ReactNode }): JSX.Element {
  return (
    <main className="mg">
      <header className="mg-head">
        <div className="kicker">{kicker}</div>
        <h1>{title}</h1>
        <p className="mg-intro">{intro}</p>
      </header>
      <div className="mg-body">{children}</div>
      <footer className="mg-foot">{footer}</footer>
    </main>
  )
}

export function ResultBar({ game, score, onNext, children }: { game: MinigameId; score: number; onNext: () => void; children?: ReactNode }): JSX.Element {
  const day = useGame((s) => dayAt(s.sim.dayIndex))
  const goal = day?.goals.find((g) => g.type === 'minigame' && g.params['id'] === game)
  const pass = Number(goal?.params['min'] ?? 0)
  return (
    <>
      <span className="result-stamp" data-pass={score >= pass}>
        {Math.round(score * 100)} %{goal && ` · ${t('mg.target')} ${Math.round(pass * 100)} %`}
      </span>
      <span className="mg-verdict">{children ?? t(score >= 0.9 ? 'mg.verdict.great' : score >= pass ? 'mg.verdict.good' : 'mg.verdict.weak')}</span>
      <button type="button" className="primary big" onClick={onNext} autoFocus>{t('mg.next')} <Icon name="arrowRight" /></button>
    </>
  )
}
