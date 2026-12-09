import { useMemo, useState } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { Portrait } from '../art/Portrait'
import { Scene } from '../app/Scene'
import { play } from '../audio/foley'
import {
  buildDossier, cardVars, defenseScore, fillTemplate, outcomeOf, playCard, skipQuestion, startDefense,
  type DossierInput, type PlayResult,
} from './defense'

/** Досье из того, как игрок прошёл кампанию: история дней, лучшие счета мини-игр, стандарты. */
function dossierInput(): DossierInput {
  const sim = useGame.getState().sim
  const { progress } = useCampaign.getState()
  const h = sim.history
  const lead = h.map((d) => d.leadTimeAvgDays).filter((x) => x > 0)
  const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)
  return {
    vaFirst: h[0]?.va ?? 0,
    vaBest: Math.max(0, ...h.map((d) => d.va)),
    leadFirst: lead[0] ?? 0,
    leadLast: lead[lead.length - 1] ?? 0,
    reworksFirst: sum(h.slice(0, 3).map((d) => d.reworks)),
    reworksLast: sum(h.slice(-3).map((d) => d.reworks)),
    overdueFirst: h[0]?.overdueCitizens ?? 0,
    overdueLast: h[h.length - 1]?.overdueCitizens ?? 0,
    stopwatchDone: progress.results['2']?.goals['g1'] === true,
    scores: progress.bestScores,
    relieved: progress.results['9']?.goals['g1'] ? 1 : 0,
    standards: sim.kaizen.standards.length,
    kaizen: sim.kaizen.owned.length,
    inTime: sim.tasks.filter((x) => x.closedInTime).length,
    thanks: sim.gratitudes.length,
  }
}

export function DefenseScreen({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const def = CONTENT.minigames.defense
  const setEnding = useCampaign((s) => s.setEnding)
  const input = useMemo(dossierInput, [])
  const dossier = useMemo(() => buildDossier(def, input), [def, input])
  const vars = useMemo(() => cardVars(input), [input])
  const [state, setState] = useState(startDefense(def))
  const [last, setLast] = useState<{ result: PlayResult; text: string } | null>(null)
  const [outro, setOutro] = useState(false)
  const q = def.questions[state.qIndex]
  const opp = CONTENT.colleagueById.get(def.opponent)!

  const play1 = (cardId: string): void => {
    const r = playCard(def, dossier, state, cardId)
    if (r.result === 'used' || r.result === 'over') return
    setState(r.state)
    setLast({ result: r.result, text: r.result === 'pierce' ? q!.win : r.result === 'weak' ? t('defense.weak') : q!.lose })
    play(r.result === 'pierce' ? 'stamp' : 'paperDrop')
  }
  const skip = (): void => {
    setState(skipQuestion(def, state))
    setLast({ result: 'skip', text: t('defense.skipped') })
  }
  const end = (): void => {
    setEnding(outcomeOf(def, state))
    setOutro(true)
  }

  if (outro) {
    return <Scene lines={def.outcomes[outcomeOf(def, state)]} kicker={def.title} title={t(`defense.outcome.${outcomeOf(def, state)}`)} onDone={() => onFinish(defenseScore(def, state))} />
  }

  return (
    <main className="mg defense">
      <header className="mg-head">
        <div className="kicker">{t('mg.name.defense')}</div>
        <h1>{def.title}</h1>
        <p className="mg-intro">{def.intro}</p>
      </header>
      <div className="def-arena">
        <section className="def-opponent">
          <Portrait id={opp.id} name={opp.name} age={opp.age} mood={last?.result === 'pierce' ? 'surprised' : last && last.result !== 'skip' ? 'stern' : 'neutral'} size={180} />
          <div className="def-trust" aria-label={t('defense.trust')}>
            {t('defense.trust')}: {Array.from({ length: def.trust }, (_, i) => <span key={i} className="trust-pip" data-on={i < state.trust} />)}
          </div>
          <div className="mono">{t('defense.pierced')}: {state.pierced.length}/{def.questions.length}</div>
        </section>
        <section className="def-question">
          {!state.over && q ? (
            <>
              <div className="kicker">{t('defense.question')} {state.qIndex + 1}/{def.questions.length}</div>
              <p className="def-q">«{q.text}»</p>
              <div className="def-armor">{t('defense.armor')}: {Array.from({ length: q.armor }, (_, i) => <span key={i} className="armor-pip" />)}</div>
            </>
          ) : (
            <p className="def-q">{t('defense.over')}</p>
          )}
          {last && <p className="def-reply" data-result={last.result}>— {last.text}</p>}
          {!state.over ? <button type="button" className="quiet" onClick={skip}>{t('defense.skip')}</button>
            : <button type="button" className="primary big" onClick={end} autoFocus>{t('defense.verdict')}</button>}
        </section>
      </div>
      <section className="def-hand" aria-label={t('defense.hand')}>
        {def.cards.map((c) => {
          const s = dossier[c.metric]?.strength ?? 1
          const used = state.used.includes(c.id)
          return (
            <button key={c.id} type="button" className="arg-card" disabled={used || state.over} data-used={used} onClick={() => play1(c.id)}>
              <span className="arg-title">{c.title}</span>
              <span className="arg-text">{fillTemplate(c.template, vars)}</span>
              <span className="arg-strength" aria-label={`${t('defense.strength')} ${s}`}>{Array.from({ length: 5 }, (_, i) => <span key={i} className="str-pip" data-on={i < s} />)}</span>
            </button>
          )
        })}
      </section>
    </main>
  )
}
