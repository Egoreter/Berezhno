import { useState } from 'react'
import { t } from '../content-api'
import { useGame } from '../state/store'
import { buildInquiry } from './inquiry'
import { Portrait } from '../art/Portrait'
import { Icon } from '../art/icons'
import { play } from '../audio/foley'
import { checkWhy, scoreInvestigation, type WhyAttempt } from './logic'
import { MgFrame, ResultBar } from './Frame'

/**
 * Расследование (день 10). Слева — лесенка «почему», справа — доска улик.
 * Ответ засчитывается только вместе со своей уликой: запись, а не мнение.
 * В конце — меры: системные устраняют причину, наказание — только следствие.
 */
export function Investigation({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const [def] = useState(() => buildInquiry(useGame.getState().sim))
  const [level, setLevel] = useState(0)
  const [attempts, setAttempts] = useState<WhyAttempt[][]>(() => def.chain.map(() => []))
  const [option, setOption] = useState<number | null>(null)
  const [evidence, setEvidence] = useState<string | null>(null)
  const [reply, setReply] = useState<{ ok: boolean; text: string } | null>(null)
  const [measures, setMeasures] = useState<number[]>([])
  const [score, setScore] = useState<number | null>(null)
  const chainDone = level >= def.chain.length
  const step = def.chain[level]

  const submit = (): void => {
    if (option === null || !step) return
    const attempt = { option, evidence }
    const r = checkWhy(def, level, attempt)
    setAttempts((a) => a.map((list, i) => (i === level ? [...list, attempt] : list)))
    const text = r.reason === 'ok' || r.reason === 'answer' ? step.options[option]!.reply : t(`whys.${r.reason}`)
    setReply({ ok: r.ok, text })
    play(r.ok ? 'stamp' : 'paperDrop')
  }
  const nextLevel = (): void => {
    setLevel((l) => l + 1)
    setOption(null)
    setEvidence(null)
    setReply(null)
  }
  const finish = (): void => {
    const s = scoreInvestigation(def, attempts, measures)
    setScore(s)
    play('stamp')
  }

  return (
    <MgFrame kicker={t('mg.name.fivewhys')} title={def.title} intro={def.intro}
      footer={score !== null
        ? <ResultBar game="fivewhys" score={score} onNext={() => onFinish(score)} />
        : chainDone
          ? <button type="button" className="primary big" disabled={measures.length !== 2} onClick={finish}>{t('whys.close')}</button>
          : reply?.ok
            ? <button type="button" className="primary big" onClick={nextLevel} autoFocus>{t('whys.deeper')} <Icon name="arrowRight" /></button>
            : <button type="button" className="primary big" disabled={option === null} onClick={submit}>{t('whys.check')}</button>}>
      <p className="problem"><Icon name="urgentTask" /> {def.problem}</p>
      <div className="whys">
        <section className="whys-chain">
          {def.chain.slice(0, Math.min(level, def.chain.length)).map((s, i) => {
            const ok = s.options.find((o) => o.correct)!
            return <div key={i} className="why-solved"><span className="mono">{i + 1}</span><b>{s.question}</b><span>{ok.text}</span></div>
          })}
          {step && (
            <div key={level} className="why-current">
              <h3><span className="mono">{level + 1}.</span> {step.question}</h3>
              <div className="q-options col">
                {step.options.map((o, i) => (
                  <button key={i} type="button" autoFocus={i === 0} aria-pressed={option === i} disabled={reply?.ok} onClick={() => { setOption(i); setReply(null) }}>{o.text}</button>
                ))}
              </div>
              <p className="attach">{t('whys.attached')}: <b>{evidence ? def.evidence.find((e) => e.id === evidence)?.title : t('whys.none')}</b></p>
              {reply && (
                <div role="status" className="whys-reply" data-ok={reply.ok}>
                  <Portrait id={reply.ok ? 'nina' : 'gai'} name="" age={40} mood={reply.ok ? 'smile' : 'stern'} size={48} />
                  <p>{reply.text}</p>
                </div>
              )}
            </div>
          )}
          {chainDone && (
            <div className="root-cause">
              <div className="kicker">{def.rootTitle}</div>
              <p>{def.rootCause}</p>
              <h3>{t('whys.measures')}</h3>
              <div className="q-options col">
                {def.countermeasures.map((c, i) => (
                  <button key={i} type="button" autoFocus={i === 0} aria-pressed={measures.includes(i)} disabled={score !== null}
                    data-right={score !== null ? c.systemic : undefined}
                    onClick={() => setMeasures((m) => (m.includes(i) ? m.filter((x) => x !== i) : m.length >= 2 ? [m[1]!, i] : [...m, i]))}>{c.text}</button>
                ))}
              </div>
              {score !== null && def.countermeasures.filter((_, i) => measures.includes(i)).map((c) => <p key={c.text} className="q-explain">{c.reply}</p>)}
            </div>
          )}
        </section>
        <aside className="evidence-board">
          <h3>{t('whys.board')}</h3>
          {def.evidence.map((e) => (
            <button key={e.id} type="button" className="evidence-card" aria-pressed={evidence === e.id} disabled={chainDone || reply?.ok}
              onClick={() => { setEvidence(evidence === e.id ? null : e.id); setReply(null); play('paperTake') }}>
              <span className="ev-source">{e.source}</span>
              <b>{e.title}</b>
              <span>{e.text}</span>
            </button>
          ))}
        </aside>
      </div>
    </MgFrame>
  )
}
