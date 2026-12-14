import { useMemo, useState } from 'react'
import { connected } from '../../content/minigames.json'
import { CONTENT, t } from '../content-api'
import { useGame } from '../state/store'
import type { SimState, Task } from '../sim'
import { statusLabel } from '../ui/lookup'
import { Icon } from '../art/icons'
import { play } from '../audio/foley'
import { MgFrame, ResultBar, type Finish } from './Frame'
import { scoreVsm, mapTotals, type ValueMark, type VsmStep } from './logic'
import { buildFlow, routeCases, type FlowStep } from './flowCase'
import { seededOrder } from './shared'

const MARKS: readonly ValueMark[] = ['value', 'required', 'waste']
const copy = connected.flow
const minutes = (n: number | null): string => n === null ? copy.missing : `${n} ${t('summary.units.min')}`
const days = (n: number): string => `${n} ${t('summary.units.days')}`

export function Vsm({ onFinish }: { onFinish: Finish }): JSX.Element {
  const [sim] = useState(() => useGame.getState().sim)
  const cases = useMemo(() => routeCases(sim), [sim])
  const [index, setIndex] = useState(0)
  return <MapSheet key={index} sim={sim} cases={cases} index={index} choose={setIndex} onFinish={onFinish} />
}

function MapSheet({ sim, cases, index, choose, onFinish }: {
  sim: SimState; cases: Task[]; index: number; choose: (index: number) => void; onFinish: Finish
}): JSX.Element {
  const task = cases[index]
  const flow = useMemo(() => task && buildFlow(sim, task), [sim, task])
  const def = CONTENT.minigames.vsm
  const exercise = flow ?? def
  const [order, setOrder] = useState(() => seededOrder(exercise.steps.length, 8).map((i) => exercise.steps[i]!.id))
  const [marks, setMarks] = useState<Record<string, ValueMark>>({})
  const [built, setBuilt] = useState(false)
  const [apply, setApply] = useState(false)
  const result = built ? scoreVsm(exercise, order, marks) : null
  const finish = (): void => {
    if (!result) return
    onFinish(result.score, apply ? flow?.actions : [], task && flow ? {
      inNumber: task.inNumber, worked: task.spentMinutes, wait: flow.total,
      revised: flow.revised, applied: apply, score: result.score,
    } : undefined)
  }
  const ordered = order.map((id) => exercise.steps.find((s) => s.id === id)!)
  const time = (s: FlowStep | VsmStep): string => 'minutes' in s
    ? `${minutes(s.minutes)}${flow?.skipped.has(s.id) ? ` · ${copy.skipped}` : ''}`
    : `${minutes(s.processMinutes)} · ${days(s.waitDays)}`
  function move(i: number, d: number): void {
    const next = [...order]
    const j = i + d
    if (j < 0 || j >= next.length || built) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    setOrder(next)
  }
  return (
    <MgFrame kicker={t('mg.name.vsm')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar game="vsm" score={result.score} onNext={finish}>
        {t('vsm.verdict').replace('{{order}}', String(Math.round(result.order * 100))).replace('{{marks}}', String(Math.round(result.classify * 100)))}
      </ResultBar> : <button type="button" className="primary big" disabled={!order.every((id) => marks[id])}
        onClick={() => { setBuilt(true); play('stamp') }}>{t('vsm.build')}</button>}>
      {!built && cases.length > 1 && <label className="vsm-picker">{copy.case}
        <select value={index} onChange={(e) => choose(Number(e.target.value))}>
          {cases.map((x, i) => <option key={x.id} value={i}>№ {x.inNumber} · {statusLabel(x.status)} · {x.subject}</option>)}
        </select>
      </label>}
      <p className="vsm-case"><Icon name="pin" /> {exercise.caseTitle}</p>
      {flow && task ? <div className="vsm-log">
        <b>{copy.time}: {minutes(task.spentMinutes)} · {t('sed.route.wait')}: {minutes(flow.total)}</b>
        <p>{flow.revised === null ? copy.sent : copy.forecast} {copy.parallel}</p>
        {!built && <details><summary>{copy.source}</summary>{flow.steps.map((s) => s.label).join(' → ')}</details>}
      </div> : <p className="vsm-log">{copy.practice} {copy.work} · {copy.wait}</p>}
      {!built ? (
        <ol className="vsm-steps">
          {ordered.map((s, i) => (
            <li key={s.id}>
              <span className="o-btns">
                <button type="button" aria-label={`${t('lesson.up')}: ${s.label}`} onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
                <button type="button" aria-label={`${t('lesson.down')}: ${s.label}`} onClick={() => move(i, 1)} disabled={i === ordered.length - 1}>↓</button>
              </span>
              <span className="vsm-label"><b>{s.label}</b><span className="muted">{s.actor}</span></span>
              <span className="vsm-times mono">{time(s)}</span>
              <span className="q-options chips" role="group" aria-label={s.label}>{MARKS.map((m) => (
                <button key={m} type="button" data-mark={m} aria-pressed={marks[s.id] === m}
                  onClick={() => setMarks({ ...marks, [s.id]: m })}>{t(`sed.route.${m}`)}</button>
              ))}</span>
            </li>
          ))}
        </ol>
      ) : <>
        <div className="vsm-map" role="region" tabIndex={0} aria-label={t('vsm.mapAlt')}>
          {exercise.steps.map((s) => (
            <div key={s.id} className="vsm-node" data-mark={s.value} data-right={marks[s.id] === s.value}>
              <div className="vsm-box"><b>{s.label}</b><span>{t(`sed.route.${s.value}`)}</span></div>
              <div className="vsm-wait"><span className="tri" aria-hidden="true" /><span className="mono">{time(s)}</span></div>
            </div>
          ))}
        </div>
        {!flow ? <PracticeTotals /> : flow.revised !== null && <div className="vsm-plan">
          <b>{copy.after}: {minutes(flow.total)} → {minutes(flow.revised)}</b>
          <p>{copy.standard}</p>
          <label><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> {copy.apply}</label>
        </div>}
        <div className="mg-explain">
          {exercise.steps.filter((s) => marks[s.id] !== s.value).map((s) => <p key={s.id}><b>{s.label}</b> — {t(`sed.route.${s.value}`)}. {s.explain}</p>)}
          <p><b>{t('vsm.rightOrder')}:</b> {exercise.steps.map((s) => s.label).join(' → ')}</p>
        </div>
      </>}
    </MgFrame>
  )
}

function PracticeTotals(): JSX.Element {
  const steps = CONTENT.minigames.vsm.steps
  const before = mapTotals(steps)
  const after = mapTotals(steps.filter((s) => s.value !== 'waste'))
  return <div className="vsm-totals">
    <p>{t('vsm.asIs')}: {minutes(before.processMinutes)} · {days(before.waitDays)} · {t('vsm.pce')} {(before.pce * 100).toFixed(1)} %</p>
    <p>{t('vsm.toBe')}: {minutes(after.processMinutes)} · {days(after.waitDays)} ({t('vsm.saved')} {days(before.waitDays - after.waitDays)})</p>
  </div>
}
