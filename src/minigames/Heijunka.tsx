import { useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { CONTENT, t } from '../content-api'
import { play } from '../audio/foley'
import { MgFrame, ResultBar, type Finish } from './Frame'
import { evaluateBox } from './logic'

export function Heijunka({ onFinish }: { onFinish: Finish }): JSX.Element {
  const def = CONTENT.minigames.heijunka
  const [placement, setPlacement] = useState<Record<string, number>>({})
  const [sel, setSel] = useState<string | null>(null)
  const [final, setFinal] = useState(false)
  const ev = evaluateBox(def, placement)
  const pile = def.cards.filter((c) => placement[c.id] === undefined)
  const pileRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef<HTMLButtonElement>(null)
  const viaKey = useRef(false)
  useLayoutEffect(() => {
    if (viaKey.current) (pileRef.current?.querySelector('button') ?? doneRef.current)?.focus()
    viaKey.current = false
  }, [placement])
  const typeIndex = (id: string): number => def.types.findIndex((x) => x.id === id)

  const put = (cardId: string, d: number | null): void => {
    if (final || !def.cards.some((c) => c.id === cardId)) return
    setPlacement((p) => {
      const next = { ...p }
      if (d === null) delete next[cardId]
      else next[cardId] = d
      return next
    })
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
        disabled={final} onDragStart={(e) => e.dataTransfer.setData('text/plain', id)}
        onKeyDown={(e) => {
          if (!/^\d$/.test(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
          const n = Number(e.key)
          if (n > def.days.length) return
          e.preventDefault()
          viaKey.current = true
          put(id, n === 0 ? null : n - 1)
        }}
        onClick={(e) => { e.stopPropagation(); setSel(sel === id ? null : id) }}>
        <span className="hj-label">{c.label}</span>
        <span className="hj-meta"><span className="hj-effort">{'●'.repeat(c.effort)}</span> {t('heij.until')} {def.days[c.deadline]}</span>
      </button>
    )
  }

  return (
    <MgFrame kicker={t('mg.name.heijunka')} title={def.title} intro={def.intro}
      footer={final ? <ResultBar game="heijunka" score={ev.score} onNext={() => onFinish(ev.score, [{ t: 'planWeek', placement }])} /> : (
        <>
          <span className="mono">{t('heij.placed')} {def.cards.length - pile.length}/{def.cards.length} · {t('heij.even')} {Math.round(ev.evenness * 100)} % · {t('heij.mix')} {Math.round(ev.mix * 100)} %</span>
          <button ref={doneRef} type="button" className="primary big" disabled={pile.length > 0} onClick={() => { setFinal(true); play('stamp') }}>{t('mg.done')}</button>
        </>
      )}>
      <div className="hj-legend">{def.types.map((ty, i) => <span key={ty.id} className="hj-swatch" data-type={i}>{ty.label}</span>)}<span>● = {t('heij.hour')}</span></div>
      <div className="hj-board">
        <section className="hj-pile" onDragOver={(e) => e.preventDefault()} onDrop={onDrop(null)} onClick={() => { if (sel) put(sel, null) }}>
          <header><button type="button" className="quiet" disabled={!sel || final}>0 · {t('heij.wave')}</button> <span className="mono">{pile.length}</span></header>
          <div ref={pileRef} className="hj-cards">{pile.map((c) => card(c.id))}</div>
        </section>
        {def.days.map((d, i) => (
          <section key={d} className="hj-day" data-over={ev.overload[i]! > 0} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(i)}
            onClick={() => { if (sel) put(sel, i) }}>
            <header><button type="button" className="quiet" disabled={!sel || final}>{i + 1} · {d}</button><span className="mono">{ev.loads[i]}/{def.capacity}</span></header>
            <div className="hj-meter"><span style={{ height: `${Math.min(100, (ev.loads[i]! / def.capacity) * 100)}%` }} /></div>
            <div className="hj-cards">{def.cards.filter((c) => placement[c.id] === i).map((c) => card(c.id))}</div>
          </section>
        ))}
      </div>
      {final && ev.late.length > 0 && <p className="mg-explain">{t('heij.lateNote')} {ev.late.length}</p>}
    </MgFrame>
  )
}
