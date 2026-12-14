import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { CONTENT, t } from '../content-api'
import { Sprite } from '../art/sprites'
import { play } from '../audio/foley'
import { MgFrame, ResultBar, type Finish } from './Frame'
import { scoreSort, type Zone } from './logic'
import { seededOrder } from './shared'

export function Sort5s({ onFinish }: { onFinish: Finish }): JSX.Element {
  const def = CONTENT.minigames.sort5s
  const items = useMemo(() => seededOrder(def.items.length, 4).map((i) => def.items[i]!), [def])
  const [placed, setPlaced] = useState<Record<string, Zone>>({})
  const [sel, setSel] = useState<string | null>(null)
  const [left, setLeft] = useState(def.timeLimitSec)
  const [result, setResult] = useState<ReturnType<typeof scoreSort> | null>(null)
  const [started, setStarted] = useState(false)

  const firstItem = useRef<HTMLButtonElement>(null)
  const doneButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!started || result) return
    firstItem.current?.focus()
    const id = window.setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000)
    return () => window.clearInterval(id)
  }, [started, result])
  useEffect(() => {
    if (left === 0 && !result) done()
  })
  const place = (id: string, zone: Zone): void => {
    if (!started || result || !items.some((it) => it.id === id)) return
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
      footer={result ? <ResultBar game="sort5s" score={result.score} onNext={() => onFinish(result.score, [{ t: 'sortDesk', score: result.score }])} /> : (
        <>
          <span className="timer mono" data-low={left <= 20}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
          {!started ? <button type="button" className="primary big" onClick={() => setStarted(true)} autoFocus>{t('mg.start')}</button>
            : <button type="button" ref={doneButton} className="primary" onClick={done}>{t('mg.done')} ({Object.keys(placed).length}/{items.length})</button>}
        </>
      )}>
      <div className="desk5s" data-started={started}>
        <div className="desk-top" aria-label={t('sort5s.desk')}>
          {onDesk.map((it, i) => (
            <button key={it.id} type="button" className="desk-item" aria-pressed={sel === it.id} draggable={started && !result} disabled={!started || !!result}
              ref={i === 0 ? firstItem : undefined}
              onKeyDown={(e) => {
                const target = def.zones[Number(e.key) - 1]
                if (!target || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
                e.preventDefault()
                const el = e.currentTarget
                const next = el.nextElementSibling ?? el.previousElementSibling
                place(it.id, target.id)
                if (next instanceof HTMLButtonElement) next.focus()
                else doneButton.current?.focus()
              }}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', it.id)} onClick={() => setSel(sel === it.id ? null : it.id)}>
              <Sprite id={it.sprite} size={64} />
              <span>{it.label}</span>
            </button>
          ))}
          {onDesk.length === 0 && <p className="empty">{t('sort5s.clean')}</p>}
        </div>
        <div className="zones">
          {def.zones.map((z, i) => (
            <section key={z.id} className="zone" data-zone={z.id} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(z.id)}
              onClick={() => { if (sel) place(sel, z.id) }}>
              <header><button type="button" className="quiet" disabled={!sel || !!result}><b>{i + 1} · {z.label}</b></button><span>{z.hint}</span></header>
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
