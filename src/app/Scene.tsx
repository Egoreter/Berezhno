import { useCallback, useEffect, useMemo, useState } from 'react'
import { CONTENT, t, type Line } from '../content-api'
import { Portrait } from '../art/Portrait'
import { play } from '../audio/foley'
import { useGame } from '../state/store'

/**
 * Сцены — главный носитель сюжета. Реплика печатается, как на машинке; щелчок дописывает,
 * второй — дальше. Ремарки — рукой Нины над репликой. Игрок без лица: «Вы» справа.
 */

export type Speaker = { id: string; name: string; role: string; age: number; kind: 'cast' | 'player' | 'narration' }

export function speakerOf(id: string): Speaker {
  if (id === 'player') return { id, name: t('scene.you'), role: '', age: 0, kind: 'player' }
  if (id === 'none') return { id, name: '', role: '', age: 0, kind: 'narration' }
  const c = CONTENT.colleagueById.get(id)
  if (c) return { id, name: c.name, role: c.role, age: c.age, kind: 'cast' }
  const z = CONTENT.citizenById.get(id)
  return { id, name: z?.name ?? id, role: t('scene.citizen'), age: z?.age ?? 40, kind: 'cast' }
}

/** Короткое имя для таблички: «Нина Аркадьевна», «Иван Сергеевич». */
export function callName(fullName: string): string {
  const parts = fullName.split(' ')
  return parts.length >= 3 ? `${parts[1]} ${parts[2]}` : parts.slice(0, 2).join(' ')
}

const CHAR_MS = 16

function useTypewriter(text: string): [string, boolean, () => void] {
  const reduced = useGame((s) => s.settings.reducedMotion)
  const [n, setN] = useState(reduced ? text.length : 0)
  useEffect(() => { setN(reduced ? text.length : 0) }, [text, reduced])
  useEffect(() => {
    if (n >= text.length) return
    const id = window.setTimeout(() => setN((v) => Math.min(text.length, v + 2)), CHAR_MS)
    return () => window.clearTimeout(id)
  }, [n, text])
  return [text.slice(0, n), n >= text.length, () => setN(text.length)]
}

type Props = {
  lines: readonly Line[]
  onDone: () => void
  /** Надпись над сценой: «День 3 · Восемь имён». */
  kicker?: string
  title?: string
  /** Оверлей поверх рабочего стола (событие дня) вместо отдельного экрана. */
  overlay?: boolean
}

export function Scene({ lines, onDone, kicker, title, overlay = false }: Props): JSX.Element | null {
  const [i, setI] = useState(0)
  const line = lines[i]
  const [shown, complete, finish] = useTypewriter(line?.text ?? '')

  const next = useCallback(() => {
    if (!complete) { finish(); return }
    play('pageTurn')
    if (i + 1 >= lines.length) onDone()
    else setI(i + 1)
  }, [complete, finish, i, lines.length, onDone])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); next() }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [next, onDone])

  const speaker = useMemo(() => speakerOf(line?.speaker ?? 'none'), [line?.speaker])
  const prev = i > 0 ? lines[i - 1] : undefined
  if (!line) return null

  return (
    <div className={overlay ? 'scene scene-overlay' : 'scene'} role="dialog" aria-modal="true" aria-label={title ?? t('scene.title')} onClick={next}>
      {(kicker || title) && (
        <header className="scene-head">
          {kicker && <div className="kicker">{kicker}</div>}
          {title && <h1>{title}</h1>}
        </header>
      )}
      <div className="scene-stage" data-kind={speaker.kind}>
        {speaker.kind === 'cast' && (
          <figure className="scene-portrait" key={`${line.speaker}-${line.mood ?? 'n'}`}>
            <Portrait id={speaker.id} name={speaker.name} age={speaker.age} mood={line.mood ?? 'neutral'} size={260} />
            <figcaption>
              <b>{callName(speaker.name)}</b>
              <span>{speaker.role}</span>
            </figcaption>
          </figure>
        )}
        <div className="scene-talk">
          {prev && prev.text && <p className="scene-prev">{speakerOf(prev.speaker).kind === 'narration' ? prev.text : `— ${prev.text}`}</p>}
          {speaker.kind === 'narration' ? (
            <div className="caption">
              {line.stage && <div className="stage-dir">{line.stage}</div>}
              <p aria-live="polite">{shown}</p>
            </div>
          ) : (
            <div className="bubble" data-player={speaker.kind === 'player'}>
              {line.stage && <div className="stage-dir">{line.stage}</div>}
              {speaker.kind === 'player' && <div className="who">{speaker.name}</div>}
              <p aria-live="polite">{shown}</p>
            </div>
          )}
          <div className="scene-acts" onClick={(e) => e.stopPropagation()}>
            <span className="mono scene-count">{i + 1}/{lines.length}</span>
            <button type="button" className="quiet" onClick={onDone}>{t('scene.skip')}</button>
            <button type="button" className="primary" autoFocus onClick={next}>
              {i + 1 >= lines.length && complete ? t('scene.done') : t('scene.next')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
