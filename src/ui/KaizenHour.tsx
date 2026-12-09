import { CONTENT, t, type KaizenNodeDef } from '../content-api'
import { useGame } from '@state/store'
import { Kaizen } from '@sim/index'
import { play } from '../audio/foley'

/**
 * ТЗ §6.3. Отдельная сцена: пустой кабинет, вечер, настольная лампа.
 * Момент тишины в игре. Должен ощущаться как награда, а не как экран прокачки —
 * поэтому описания говорят, что меняется, а не «+15 % к скорости» (ТЗ §18.4).
 */
const BRANCHES = ['workplace', 'process', 'people', 'system'] as const

export function KaizenHour({ onDone }: { onDone: () => void }): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)

  const chapterIndex = sim.chapterIndex
  const gate = new Map<string, number>()
  CONTENT.campaign.chapters.forEach((ch, i) => {
    for (const id of ch.kaizenNodesAvailable ?? []) if (!gate.has(id)) gate.set(id, i)
  })

  const visible = (n: KaizenNodeDef): boolean => {
    const g = gate.get(n.id)
    if (g !== undefined) return chapterIndex >= g
    // Узел без явной главы показывается, когда выполнены его предпосылки.
    return n.requires.every((r) => sim.kaizen.owned.includes(r))
  }

  return (
    <div className="kaizen-scene">
      <h2>{t('kaizen.title')}</h2>
      <div className="purse">
        {t('kaizen.kp')} {sim.kaizen.kp} · {t('kaizen.influence')} {sim.kaizen.influence}
      </div>

      <div className="branches">
        {BRANCHES.map((branch) => {
          const nodes = CONTENT.kaizenNodes.filter((n) => n.branch === branch && visible(n))
          if (nodes.length === 0) return null
          return (
            <section key={branch} className="branch">
              <h3>{t(`kaizen.branches.${branch}`)}</h3>
              {nodes.map((n) => {
                const owned = sim.kaizen.owned.includes(n.id)
                const check = Kaizen.canBuy(sim, n.id)
                const reason = check.ok ? null : check.reason
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="node"
                    data-owned={owned}
                    disabled={owned || !check.ok}
                    onClick={() => { dispatch({ t: 'buyKaizen', nodeId: n.id }); play('markerBoard') }}
                  >
                    <span className="t">{n.title}</span>
                    <span className="d">{n.description}</span>
                    <span className="c">
                      {owned ? t('kaizen.owned') : (
                        <>
                          {n.costKP > 0 && `${n.costKP} KP`}
                          {n.costKP > 0 && n.costInfluence > 0 && ' · '}
                          {n.costInfluence > 0 && `${n.costInfluence} ВЛ`}
                          {reason === 'requires' && ` · ${t('kaizen.lockedRequires')}`}
                          {reason === 'trust' && ` · ${t('kaizen.lockedTrust')}`}
                          {reason === 'cost' && ` · ${t('kaizen.lockedCost')}`}
                        </>
                      )}
                      {n.isStandard && <span className="std"> · {t('kaizen.isStandard')}</span>}
                    </span>
                  </button>
                )
              })}
            </section>
          )
        })}
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button type="button" className="primary big" onClick={() => { play('drawer'); onDone() }}>
          {t('kaizen.nextDay')}
        </button>
      </div>
    </div>
  )
}
