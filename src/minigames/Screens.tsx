import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { CONTENT, t, type MinigameId } from '../content-api'
import { formatClock, MINUTE_CATEGORIES, type MinuteCategory } from '../sim'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { categoryLabel, detailLabel, workTime } from '../ui/lookup'
import { Sprite } from '../art/sprites'
import { Icon } from '../art/icons'
import { play } from '../audio/foley'
import { seededOrder } from './shared'
import {
  scoreSort, buildEpisodes, scoreObservation, evaluateBox, scoreVsm, mapTotals, futureState,
  pokayokeCoverage, pokayokeCost, bestPokayoke, scorePokayoke, type Zone, type ValueMark,
} from './logic'
import { Investigation } from './Investigation'
import { DefenseScreen } from './DefenseScreen'

/**
 * Экраны мини-игр. Каждая заканчивается счётом 0…1: он идёт в цели дня, в награды
 * и — лучший за кампанию — в досье на защите проекта.
 */

export function MinigameHost({ id, onDone }: { id: MinigameId; onDone: () => void }): JSX.Element {
  const record = useCampaign((s) => s.recordMinigame)
  const finish = (score: number): void => { record(id, score); onDone() }
  switch (id) {
    case 'sort5s': return <Sort5s onFinish={finish} />
    case 'observation': return <Observation onFinish={finish} />
    case 'heijunka': return <Heijunka onFinish={finish} />
    case 'vsm': return <Vsm onFinish={finish} />
    case 'pokayoke': return <Pokayoke onFinish={finish} />
    case 'fivewhys': return <Investigation onFinish={finish} />
    case 'defense': return <DefenseScreen onFinish={finish} />
  }
}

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

function ResultBar({ score, onNext, children }: { score: number; onNext: () => void; children?: ReactNode }): JSX.Element {
  return (
    <>
      <span className="result-stamp" data-pass={score >= 0.7}>{Math.round(score * 100)} %</span>
      <span className="mg-verdict">{children ?? t(score >= 0.9 ? 'mg.verdict.great' : score >= 0.7 ? 'mg.verdict.good' : 'mg.verdict.weak')}</span>
      <button type="button" className="primary big" onClick={onNext} autoFocus>{t('mg.next')} <Icon name="arrowRight" /></button>
    </>
  )
}

/* ─── 5S-спринт (день 4) ──────────────────────────────────────────── */

function Sort5s({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const def = CONTENT.minigames.sort5s
  const items = useMemo(() => seededOrder(def.items.length, 4).map((i) => def.items[i]!), [def])
  const [placed, setPlaced] = useState<Record<string, Zone>>({})
  const [sel, setSel] = useState<string | null>(null)
  const [left, setLeft] = useState(def.timeLimitSec)
  const [result, setResult] = useState<ReturnType<typeof scoreSort> | null>(null)
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (!started || result) return
    if (left <= 0) { done(); return }
    const id = window.setTimeout(() => setLeft((v) => v - 1), 1000)
    return () => window.clearTimeout(id)
  })

  const place = (id: string, zone: Zone): void => {
    if (result) return
    setPlaced((p) => ({ ...p, [id]: zone }))
    setSel(null)
    play(zone === 'redtag' ? 'paperDrop' : 'drawer')
  }
  const unplace = (id: string): void => {
    if (result) return
    setPlaced((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== id)))
  }
  function done(): void {
    setResult(scoreSort(def, placed))
    play('stamp')
  }
  const onDrop = (zone: Zone) => (e: DragEvent): void => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    if (id) place(id, zone)
  }
  const onDesk = items.filter((i) => !placed[i.id])
  const wrongIds = new Set(result?.wrong.map((w) => w.id))

  return (
    <MgFrame kicker={t('mg.name.sort5s')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar score={result.score} onNext={() => onFinish(result.score)} /> : (
        <>
          <span className="timer mono" data-low={left <= 20}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
          {!started ? <button type="button" className="primary big" onClick={() => setStarted(true)} autoFocus>{t('mg.start')}</button>
            : <button type="button" className="primary" onClick={done}>{t('mg.done')} ({Object.keys(placed).length}/{items.length})</button>}
        </>
      )}>
      <div className="desk5s" data-started={started}>
        <div className="desk-top" aria-label={t('sort5s.desk')}>
          {onDesk.map((it) => (
            <button key={it.id} type="button" className="desk-item" aria-pressed={sel === it.id} draggable={started && !result} disabled={!started}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', it.id)} onClick={() => setSel(sel === it.id ? null : it.id)}>
              <Sprite id={it.sprite} size={64} />
              <span>{it.label}</span>
            </button>
          ))}
          {onDesk.length === 0 && <p className="empty">{t('sort5s.clean')}</p>}
        </div>
        <div className="zones">
          {def.zones.map((z) => (
            <section key={z.id} className="zone" data-zone={z.id} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(z.id)}
              onClick={() => { if (sel) place(sel, z.id) }} role="button" tabIndex={0}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && sel) { e.preventDefault(); place(sel, z.id) } }}>
              <header><b>{z.label}</b><span>{z.hint}</span></header>
              <ul>
                {items.filter((i) => placed[i.id] === z.id).map((i) => (
                  <li key={i.id} data-wrong={wrongIds.has(i.id)}>
                    <button type="button" className="chip" onClick={(e) => { e.stopPropagation(); unplace(i.id) }} disabled={!!result}>
                      <Sprite id={i.sprite} size={26} /> {i.label}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {result && result.wrong.length > 0 && (
        <div className="mg-explain">
          {result.wrong.map((w) => {
            const it = def.items.find((i) => i.id === w.id)!
            return <p key={w.id}><b>{it.label}</b> → {def.zones.find((z) => z.id === w.expected)?.label}. {it.explain}</p>
          })}
        </div>
      )}
    </MgFrame>
  )
}

/* ─── Наблюдение (день 3) ─────────────────────────────────────────── */

function Observation({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const def = CONTENT.minigames.observation
  const minutes = useGame((s) => s.sim.minutes)
  const dispatch = useGame((s) => s.dispatch)
  const episodes = useMemo(() => buildEpisodes(minutes, { count: def.episodes, minMinutes: def.minEpisodeMinutes }), [minutes, def])
  const [tags, setTags] = useState<Record<string, MinuteCategory>>({})
  const [result, setResult] = useState<{ score: number; correct: number } | null>(null)
  const total = Math.max(1, minutes.length)
  const ready = episodes.every((e) => tags[e.id])

  const check = (): void => {
    setResult(scoreObservation(episodes, tags))
    play('stamp')
  }
  // Очки — при уходе с экрана, а не при проверке: перезагрузка до «Дальше» не даёт получить их дважды.
  const finish = (r: { score: number; correct: number }): void => {
    if (r.correct > 0 && def.kpPerCorrect > 0) dispatch({ t: 'bonusKp', amount: r.correct * def.kpPerCorrect })
    onFinish(r.score)
  }

  return (
    <MgFrame kicker={t('mg.name.observation')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar score={result.score} onNext={() => finish(result)}>{t('obs.kp').replace('{{kp}}', String(result.correct * def.kpPerCorrect))}</ResultBar>
        : <button type="button" className="primary big" disabled={!ready && episodes.length > 0} onClick={() => (episodes.length === 0 ? onFinish(0) : check())}>{episodes.length === 0 ? t('mg.next') : t('mg.check')}</button>}>
      {episodes.length === 0 && <p className="empty">{t('obs.empty')}</p>}
      <div className="tape" aria-hidden="true">
        {episodes.map((e, i) => (
          <span key={e.id} className="tape-mark" data-result={result ? String(tags[e.id] === e.category) : undefined}
            style={{ left: `${(e.from / total) * 100}%`, width: `${Math.max(1.2, (e.minutes / total) * 100)}%` }}>{i + 1}</span>
        ))}
      </div>
      <ol className="episodes">
        {episodes.map((e, i) => (
          <li key={e.id} data-result={result ? String(tags[e.id] === e.category) : undefined}>
            <div className="ep-head">
              <span className="ep-num mono">{i + 1}</span>
              <span className="mono">{formatClock(e.from)}–{formatClock(e.from + e.minutes)}</span>
              <b>{detailLabel(e.detail)}</b>
              <span className="mono muted">{e.minutes} {t('summary.units.min')}</span>
            </div>
            <div className="q-options chips">
              {MINUTE_CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={tags[e.id] === c} disabled={!!result} data-right={result ? c === e.category : undefined}
                  onClick={() => setTags({ ...tags, [e.id]: c })}>{categoryLabel(c)}</button>
              ))}
            </div>
            {result && <p className="q-explain">{t(`obs.why.${e.category}`)}</p>}
          </li>
        ))}
      </ol>
    </MgFrame>
  )
}

/* ─── Ящик хейдзунка (день 6) ─────────────────────────────────────── */

function Heijunka({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const def = CONTENT.minigames.heijunka
  const [placement, setPlacement] = useState<Record<string, number | null>>({})
  const [sel, setSel] = useState<string | null>(null)
  const [final, setFinal] = useState(false)
  const ev = evaluateBox(def, placement)
  const pile = def.cards.filter((c) => placement[c.id] === undefined || placement[c.id] === null)
  const typeIndex = (id: string): number => def.types.findIndex((x) => x.id === id)

  const put = (cardId: string, d: number | null): void => {
    if (final) return
    setPlacement((p) => ({ ...p, [cardId]: d }))
    setSel(null)
    play('paperTake')
  }
  const onDrop = (d: number | null) => (e: DragEvent): void => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    if (id) put(id, d)
  }
  // Функция, а не компонент: иначе каждая перерисовка пересоздаёт карточки и фокус клавиатуры теряется.
  const card = (id: string): JSX.Element => {
    const c = def.cards.find((x) => x.id === id)!
    const late = ev.late.includes(id)
    return (
      <button key={id} type="button" className="hj-card" data-type={typeIndex(c.type)} data-late={late} aria-pressed={sel === id} draggable={!final}
        onDragStart={(e) => e.dataTransfer.setData('text/plain', id)}
        onClick={(e) => { e.stopPropagation(); setSel(sel === id ? null : id) }}>
        <span className="hj-label">{c.label}</span>
        <span className="hj-meta"><span className="hj-effort">{'●'.repeat(c.effort)}</span> {t('heij.until')} {def.days[c.deadline]}</span>
      </button>
    )
  }

  return (
    <MgFrame kicker={t('mg.name.heijunka')} title={def.title} intro={def.intro}
      footer={final ? <ResultBar score={ev.score} onNext={() => onFinish(ev.score)} /> : (
        <>
          <span className="mono">{t('heij.placed')} {def.cards.length - pile.length}/{def.cards.length} · {t('heij.even')} {Math.round(ev.evenness * 100)} % · {t('heij.mix')} {Math.round(ev.mix * 100)} %</span>
          <button type="button" className="primary big" disabled={pile.length > 0} onClick={() => { setFinal(true); play('stamp') }}>{t('mg.done')}</button>
        </>
      )}>
      <div className="hj-legend">{def.types.map((ty, i) => <span key={ty.id} className="hj-swatch" data-type={i}>{ty.label}</span>)}<span>● = {t('heij.hour')}</span></div>
      <div className="hj-board">
        <section className="hj-pile" onDragOver={(e) => e.preventDefault()} onDrop={onDrop(null)} onClick={() => { if (sel) put(sel, null) }}>
          <header>{t('heij.wave')} <span className="mono">{pile.length}</span></header>
          <div className="hj-cards">{pile.map((c) => card(c.id))}</div>
        </section>
        {def.days.map((d, i) => (
          <section key={d} className="hj-day" data-over={ev.overload[i]! > 0} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(i)}
            onClick={() => { if (sel) put(sel, i) }} role="button" tabIndex={0}
            onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && sel) { e.preventDefault(); put(sel, i) } }}>
            <header><b>{d}</b><span className="mono">{ev.loads[i]}/{def.capacity}</span></header>
            <div className="hj-meter"><span style={{ height: `${Math.min(100, (ev.loads[i]! / def.capacity) * 100)}%` }} /></div>
            <div className="hj-cards">{def.cards.filter((c) => placement[c.id] === i).map((c) => card(c.id))}</div>
          </section>
        ))}
      </div>
      {final && ev.late.length > 0 && <p className="mg-explain">{t('heij.lateNote')} {ev.late.length}</p>}
    </MgFrame>
  )
}

/* ─── Карта потока (день 8) ───────────────────────────────────────── */

const MARKS: readonly ValueMark[] = ['value', 'required', 'waste']

function Vsm({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
  const def = CONTENT.minigames.vsm
  const [order, setOrder] = useState<string[]>(() => seededOrder(def.steps.length, 8).map((i) => def.steps[i]!.id))
  const [marks, setMarks] = useState<Record<string, ValueMark>>({})
  const [built, setBuilt] = useState(false)
  const step = (id: string) => def.steps.find((s) => s.id === id)!
  const ordered = order.map(step)
  const asIs = mapTotals(def.steps)
  const toBe = futureState(def.steps, marks)
  const result = built ? scoreVsm(def, order, marks) : null
  const move = (i: number, d: number): void => {
    const j = i + d
    if (j < 0 || j >= order.length || built) return
    const next = [...order]
    const tmp = next[i]!
    next[i] = next[j]!
    next[j] = tmp
    setOrder(next)
  }
  const ready = def.steps.every((s) => marks[s.id])

  return (
    <MgFrame kicker={t('mg.name.vsm')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar score={result.score} onNext={() => onFinish(result.score)}>{t('vsm.verdict').replace('{{order}}', String(Math.round(result.order * 100))).replace('{{marks}}', String(Math.round(result.classify * 100)))}</ResultBar>
        : <button type="button" className="primary big" disabled={!ready} onClick={() => { setBuilt(true); play('stamp') }}>{t('vsm.build')}</button>}>
      <p className="vsm-case"><Icon name="pin" /> {def.caseTitle}</p>
      {!built ? (
        <ol className="vsm-steps">
          {ordered.map((s, i) => (
            <li key={s.id}>
              <span className="o-btns"><button type="button" aria-label={t('lesson.up')} onClick={() => move(i, -1)} disabled={i === 0}>↑</button><button type="button" aria-label={t('lesson.down')} onClick={() => move(i, 1)} disabled={i === ordered.length - 1}>↓</button></span>
              <span className="vsm-label"><b>{s.label}</b><span className="muted">{s.actor}</span></span>
              <span className="vsm-times mono">{workTime(s.processMinutes)} · {s.waitDays} {t('summary.units.days')}</span>
              <span className="q-options chips">{MARKS.map((m) => <button key={m} type="button" data-mark={m} aria-pressed={marks[s.id] === m} onClick={() => setMarks({ ...marks, [s.id]: m })}>{t(`sed.route.${m}`)}</button>)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <div className="vsm-map" role="img" aria-label={t('vsm.mapAlt')}>
            {ordered.map((s) => (
              <div key={s.id} className="vsm-node" data-mark={marks[s.id]} data-right={marks[s.id] === s.value}>
                <div className="vsm-box"><b>{s.label}</b><span className="mono">{workTime(s.processMinutes)}</span></div>
                <div className="vsm-wait"><span className="tri" aria-hidden="true" /> <span className="mono">{s.waitDays} {t('summary.units.days')}</span></div>
              </div>
            ))}
          </div>
          <div className="vsm-totals">
            <p>{t('vsm.asIs')}: <b className="mono">{workTime(asIs.processMinutes)}</b> {t('vsm.workIn')} <b className="mono">{asIs.waitDays} {t('summary.units.days')}</b> · {t('vsm.pce')} <b className="mono">{(asIs.pce * 100).toFixed(1)} %</b></p>
            <p>{t('vsm.toBe')}: <b className="mono">{toBe.waitDays} {t('summary.units.days')}</b> ({t('vsm.saved')} {asIs.waitDays - toBe.waitDays} {t('summary.units.days')})</p>
          </div>
          <div className="mg-explain">
            {def.steps.filter((s) => marks[s.id] !== s.value).map((s) => <p key={s.id}><b>{s.label}</b> — {t(`sed.route.${s.value}`)}. {s.explain}</p>)}
            {result && result.order < 1 && <p><b>{t('vsm.rightOrder')}:</b> {def.steps.map((s) => s.label).join(' → ')}</p>}
          </div>
        </>
      )}
    </MgFrame>
  )
}

/* ─── Мастерская пока-ёкэ (день 11) ───────────────────────────────── */

/** Вес ошибки — сколько раз она случалась у самого игрока: с чем возвращались его документы. */
function errorWeightsFromSim(): Record<string, number> {
  const sim = useGame.getState().sim
  const out: Record<string, number> = {}
  for (const e of CONTENT.minigames.pokayoke.errors) out[e.id] = e.weight
  for (const x of sim.tasks) {
    for (const k of [...x.returnReasons, ...(x.status === 'closed' ? x.errors.map((er) => er.kind) : [])]) {
      if (k in out) out[k] = (out[k] ?? 0) + 1
    }
  }
  return out
}

function Pokayoke({ onFinish }: { onFinish: (score: number) => void }): JSX.Element {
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
      footer={result ? <ResultBar score={result.score} onNext={() => onFinish(result.score)} /> : (
        <>
          <span className="budget mono" data-over={cost > def.budget}>{t('poka.budget')} {cost}/{def.budget} {t('poka.hours')}</span>
          <span className="mono">{t('poka.coverage')} {Math.round(coverage * 100)} %</span>
          <button type="button" className="primary big" disabled={cost > def.budget || chosen.length === 0} onClick={() => { setFinal(true); play('stamp') }}>{t('poka.apply')}</button>
        </>
      )}>
      <div className="poka">
        <section className="poka-errors">
          <h3>{t('poka.errors')}</h3>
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
