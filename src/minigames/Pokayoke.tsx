import { useMemo, useState } from 'react'
import { CONTENT, t } from '../content-api'
import { connected } from '../../content/minigames.json'
import { useGame } from '../state/store'
import { play } from '../audio/foley'
import { MgFrame, ResultBar, type Finish } from './Frame'
import { pokayokeCoverage, pokayokeCost, bestPokayoke, scorePokayoke } from './logic'

/** Базовый вес + известные возвраты. Не раскрываем ещё не обнаруженные ошибки. */
function errorWeightsFromSim(): Record<string, number> {
  const sim = useGame.getState().sim
  const out: Record<string, number> = {}
  for (const e of CONTENT.minigames.pokayoke.errors) out[e.id] = e.weight
  for (const x of sim.tasks) {
    for (const k of x.returnReasons) {
      if (k in out) out[k] = (out[k] ?? 0) + 1
    }
  }
  return out
}

export function Pokayoke({ onFinish }: { onFinish: Finish }): JSX.Element {
  const def = CONTENT.minigames.pokayoke
  const weights = useMemo(errorWeightsFromSim, [])
  const [chosen, setChosen] = useState<string[]>([])
  const [final, setFinal] = useState(false)
  const cost = pokayokeCost(def, chosen)
  const coverage = pokayokeCoverage(def, chosen, weights)
  const best = useMemo(() => bestPokayoke(def, weights), [def, weights])
  const result = final ? scorePokayoke(def, chosen, weights) : null
  const maxW = Math.max(...Object.values(weights))
  const toggle = (id: string): void => {
    if (final) return
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
    play('clickPen')
  }

  return (
    <MgFrame kicker={t('mg.name.pokayoke')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar game="pokayoke" score={result.score} onNext={() => onFinish(result.score, [{ t: 'installDevices', ids: chosen }])} /> : (
        <>
          <span className="budget mono" data-over={cost > def.budget}>{t('poka.budget')} {cost}/{def.budget} {t('poka.hours')}</span>
          <span className="mono">{t('poka.coverage')} {Math.round(coverage * 100)} %</span>
          <button type="button" className="primary big" disabled={cost > def.budget || chosen.length === 0} onClick={() => { setFinal(true); play('stamp') }}>{t('mg.check')}</button>
        </>
      )}>
      <div className="poka">
        <section className="poka-errors">
          <h3>{connected.risk}</h3>
          <ul>
            {def.errors.map((e) => {
              const covered = Math.max(0, ...def.devices.filter((d) => chosen.includes(d.id) && d.fixes.includes(e.id)).map((d) => def.levelWeight[d.level]))
              return (
                <li key={e.id} data-cover={covered >= 1 ? 'full' : covered > 0.1 ? 'part' : 'none'}>
                  <div className="row" style={{ justifyContent: 'space-between' }}><b>{e.label}</b><span className="mono">×{weights[e.id]}</span></div>
                  <div className="weight-bar"><span style={{ width: `${(weights[e.id]! / maxW) * 100}%` }} /></div>
                  <small className="muted">{e.example}</small>
                </li>
              )
            })}
          </ul>
        </section>
        <section className="poka-devices">
          <h3>{t('poka.devices')}</h3>
          <div className="device-grid">
            {def.devices.map((d) => (
              <button key={d.id} type="button" className="device" data-level={d.level} aria-pressed={chosen.includes(d.id)} onClick={() => toggle(d.id)} disabled={final}>
                <span className="device-head"><b>{d.label}</b><span className="mono">{d.cost} {t('poka.h')}</span></span>
                <span className="device-level">{t(`poka.level.${d.level}`)}</span>
                <span className="device-desc">{d.description}</span>
                <span className="device-fixes">{d.fixes.map((f) => def.errors.find((e) => e.id === f)?.label).join(' · ')}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      {result && <p className="mg-explain">{t('poka.bestWas')} {best.set.map((id) => def.devices.find((d) => d.id === id)?.label).join(', ')} — {Math.round(best.coverage * 100)} %.</p>}
    </MgFrame>
  )
}
