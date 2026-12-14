import { useMemo, useRef, useState } from 'react'
import { CONTENT, t, type DayDef, type Practice } from '../content-api'
import { Icon } from '../art/icons'
import { LessonHints, Transfer } from './Guidance'
import { LessonNotes } from './LessonNotes'
import { scorePractice, initialOrder, type PracticeAnswer, type PracticeResult } from './scoring'
import { useCampaign } from '../state/campaign'
import { play } from '../audio/foley'

/** Практика → проверка → задание. При чтении памятки сохраняем ответы и разбор ошибок. */
export function LessonPlayer({ day, onDone }: { day: DayDef; onDone: () => void }): JSX.Element {
  const [atTask, setAtTask] = useState(false)
  const [reading, setReading] = useState(false)
  const notesButton = useRef<HTMLButtonElement>(null)

  return (
    <main className="lesson" onKeyDown={(e) => {
      if (reading && e.key === 'Escape') {
        setReading(false)
        notesButton.current?.focus()
      }
    }}>
      <header className="lesson-head">
        <div>
          <div className="kicker">{t('lesson.kicker')} · {t('map.day')} {day.number}</div>
          <h1>{day.skill.name}</h1>
        </div>
        <ol className="lesson-steps" aria-label={t('lesson.progress')}>
          <li data-on={!atTask} data-done={atTask} aria-current={!atTask ? 'step' : undefined}>1 · {t('lesson.practice')}</li>
          <li data-on={atTask} aria-current={atTask ? 'step' : undefined}>2 · Задание</li>
        </ol>
        <button type="button" ref={notesButton} aria-expanded={reading}
          onClick={() => { play('pageTurn'); setReading(!reading) }}>
          {reading ? (atTask ? t('lesson.toTask') : 'К практике') : 'Разбор урока'}
        </button>
      </header>
      {reading && <LessonNotes day={day} />}
      <div className="notebook" hidden={reading}>
        {atTask ? <Assignment day={day} /> : <PracticeView day={day} onNext={() => { play('pageTurn'); setAtTask(true) }} />}
      </div>
      {atTask && !reading && (
        <footer className="lesson-foot">
          <span className="muted">{day.skill.tagline}</span>
          <button type="button" className="primary big" onClick={onDone} autoFocus>{t('lesson.toWork')} <Icon name="arrowRight" /></button>
        </footer>
      )}
    </main>
  )
}

/* ─── Практика ────────────────────────────────────────────────────── */

function emptyAnswer(p: Practice, dayNumber: number): PracticeAnswer {
  switch (p.type) {
    case 'choose': return { type: 'choose', picks: p.items.map(() => null) }
    case 'sort': return { type: 'sort', picks: p.items.map(() => null) }
    case 'calc': return { type: 'calc', values: p.items.map(() => null) }
    case 'order': return { type: 'order', order: initialOrder(p.steps.length, dayNumber) }
  }
}

function PracticeView({ day, onNext }: { day: DayDef; onNext: () => void }): JSX.Element {
  const p = day.lesson.practice
  const record = useCampaign((s) => s.recordLesson)
  const [answer, setAnswer] = useState<PracticeAnswer>(() => emptyAnswer(p, day.number))
  const [result, setResult] = useState<PracticeResult | null>(null)
  const pass = CONTENT.progression.lessonPass

  const ready = useMemo(() => {
    if (answer.type === 'choose' || answer.type === 'sort') return answer.picks.every((x) => x !== null)
    if (answer.type === 'calc') return answer.values.every((x) => x !== null && Number.isFinite(x))
    return true
  }, [answer])

  const check = (): void => {
    const r = scorePractice(p, answer)
    setResult(r)
    record(r.score)
    play(r.score >= pass ? 'stamp' : 'paperDrop')
  }
  const retry = (): void => {
    if (!result) return
    const keep = <T,>(x: T, i: number): T | null => result.correct[i] ? x : null
    if (answer.type === 'choose') {
      setAnswer({ ...answer, picks: answer.picks.map(keep) })
    } else if (answer.type === 'sort') {
      setAnswer({ ...answer, picks: answer.picks.map(keep) })
    } else if (answer.type === 'calc') {
      setAnswer({ ...answer, values: answer.values.map(keep) })
    }
    setResult(null)
  }

  return (
    <section className="nb-page nb-full practice">
      <div className="practice-prompt">
        <h2>{p.prompt}</h2>
        {!result && <LessonHints day={day} />}
      </div>

      {p.type === 'choose' && answer.type === 'choose' && p.items.map((it, i) => (
        <div key={i} className="q" data-result={result ? String(result.correct[i]) : undefined}>
          <p className="q-text">{it.text}</p>
          <div className="q-options">
            {it.options.map((o, k) => (
              <button key={k} type="button" aria-pressed={answer.picks[i] === k} disabled={!!result}
                data-right={result ? k === it.answer : undefined}
                onClick={() => setAnswer({ ...answer, picks: answer.picks.map((x, j) => (j === i ? k : x)) })}>{o}</button>
            ))}
          </div>
          {result && <Feedback correct={result.correct[i]!} answer={it.options[it.answer]!} explain={it.explain} />}
        </div>
      ))}

      {p.type === 'sort' && answer.type === 'sort' && (
        <div className="sortlist">
          {p.items.map((it, i) => (
            <div key={i} className="q" data-result={result ? String(result.correct[i]) : undefined}>
              <p className="q-text">{it.text}</p>
              <div className="q-options chips">
                {p.buckets.map((b) => (
                  <button key={b.id} type="button" aria-pressed={answer.picks[i] === b.id} disabled={!!result}
                    data-right={result ? b.id === it.bucket : undefined}
                    onClick={() => setAnswer({ ...answer, picks: answer.picks.map((x, j) => (j === i ? b.id : x)) })}>{b.label}</button>
                ))}
              </div>
              {result && <Feedback correct={result.correct[i]!} answer={p.buckets.find((b) => b.id === it.bucket)!.label} explain={it.explain} />}
            </div>
          ))}
        </div>
      )}

      {p.type === 'order' && answer.type === 'order' && (
        <ol className="orderlist">
          {answer.order.map((stepIdx, pos) => (
            <li key={stepIdx} data-result={result ? String(result.correct[pos]) : undefined}>
              <span className="mono">{pos + 1}</span>
              <span className="o-text">{p.steps[stepIdx]}</span>
              <span className="o-btns">
                <button type="button" aria-label={t('lesson.up')} disabled={!!result || pos === 0}
                  onClick={() => setAnswer({ ...answer, order: swap(answer.order, pos, pos - 1) })}>↑</button>
                <button type="button" aria-label={t('lesson.down')} disabled={!!result || pos === answer.order.length - 1}
                  onClick={() => setAnswer({ ...answer, order: swap(answer.order, pos, pos + 1) })}>↓</button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {p.type === 'order' && result && (
        <p className="q-explain">
          <b>Верный порядок:</b> {p.steps.join(' → ')}.<br />
          {p.explain} Цвет отмечает точные места, а баллы даёт самая длинная цепочка шагов в верном порядке.
        </p>
      )}

      {p.type === 'calc' && answer.type === 'calc' && p.items.map((it, i) => (
        <div key={i} className="q" data-result={result ? String(result.correct[i]) : undefined}>
          <p className="q-text">{it.text}</p>
          <label className="row">
            <input type="number" inputMode="decimal" step="any" disabled={!!result} value={answer.values[i] ?? ''}
              onChange={(e) => setAnswer({ ...answer, values: answer.values.map((x, j) => (j === i ? (e.target.value === '' ? null : Number(e.target.value)) : x)) })} />
            <span>{it.unit}</span>
          </label>
          {result && <p className="q-explain">{t('lesson.answer')}: <b>{it.answer}</b> {it.unit}. {it.explain}</p>}
        </div>
      ))}

      {result && <Transfer day={day} />}
      <div className="practice-foot">
        {!result && (
          <>
            <button type="button" className="primary" disabled={!ready} onClick={check}>{t('lesson.check')}</button>
            <span className="muted">{t('lesson.pass')} от {Math.round(pass * 100)} % · учитывается лучший результат</span>
          </>
        )}
        {result && (
          <>
            <span className="result-stamp" data-pass={result.score >= pass}>{result.score >= pass ? t('lesson.pass') : t('lesson.fail')}</span>
            <span className="mono">{Math.round(result.score * 100)} %</span>
            {result.score < 1 && <button type="button" onClick={retry}>{t('lesson.retry')}</button>}
            <button type="button" className="primary" onClick={onNext} autoFocus>{t('lesson.toTask')} <Icon name="arrowRight" /></button>
          </>
        )}
      </div>
    </section>
  )
}

function Feedback({ correct, answer, explain }: { correct: boolean; answer: string; explain: string }): JSX.Element {
  return <p className="q-explain"><b>{correct ? 'Верно.' : `Верный ответ: ${answer}`}</b> {explain}</p>
}

function swap(list: readonly number[], a: number, b: number): number[] {
  const out = [...list]
  const tmp = out[a]!
  out[a] = out[b]!
  out[b] = tmp
  return out
}

function Assignment({ day }: { day: DayDef }): JSX.Element {
  const m = day.mechanics
  return (
    <section className="nb-page nb-full assignment">
      <div className="kicker">{t('lesson.task')}</div>
      <h2>{day.title}</h2>
      <Transfer day={day} />
      <ul className="goal-list big">
        {day.goals.map((g) => (
          <li key={g.id} data-kind={g.kind}><span className="goal-kind">{t(`goals.kind.${g.kind}`)}</span> {g.text}</li>
        ))}
      </ul>
      <div className="day-plan">
        {m.morning && <p><Icon name="clock" /> {t('lesson.morning')}: <b>{t(`mg.name.${m.morning}`)}</b></p>}
        {day.kind === 'work' && <p><Icon name="sed" /> {t('lesson.workday')}</p>}
        {m.panels.map((pnl) => <p key={pnl}><Icon name={pnl === 'stopwatch' ? 'clock' : pnl} /> {t(`panels.hint.${pnl}`)}</p>)}
        {m.evening && <p><Icon name="flag" /> {t('lesson.evening')}: <b>{t(`mg.name.${m.evening}`)}</b></p>}
      </div>
      {day.rewards.length > 0 && (
        <div className="rewards-preview">
          <div className="kicker">{t('lesson.rewards')}</div>
          {day.rewards.map((r) => <p key={r.text} className="reward-line">{r.text}</p>)}
        </div>
      )}
    </section>
  )
}
