import { useEffect, useMemo, useState } from 'react'
import { CONTENT, t, type DayDef, type Practice } from '../content-api'
import { Figure } from '../art/figures'
import { Icon } from '../art/icons'
import { Portrait } from '../art/Portrait'
import { scorePractice, initialOrder, type PracticeAnswer, type PracticeResult } from './scoring'
import { useCampaign } from '../state/campaign'
import { play } from '../audio/foley'

/**
 * Урок перед днём: страницы блокнота наставника → практика → задание на день.
 * Урок можно пролистать, но практику — только решить: зачёт даёт очки, а цель
 * некоторых дней — практика без ошибок.
 */
export function LessonPlayer({ day, onDone }: { day: DayDef; onDone: () => void }): JSX.Element {
  const pages = day.lesson.pages
  const [step, setStep] = useState(0)
  const atPractice = step === pages.length
  const atTask = step === pages.length + 1
  const go = (d: number): void => { play('pageTurn'); setStep((s) => Math.max(0, Math.min(pages.length + 1, s + d))) }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Кнопки сами обрабатывают Enter — иначе один Enter листает две страницы и проскакивает практику.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return
      if (step < pages.length && (e.key === 'ArrowRight' || e.key === 'Enter')) go(1)
      if (step > 0 && step <= pages.length && e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const mentor = CONTENT.colleagueById.get(day.mentor)

  return (
    <main className="lesson">
      <header className="lesson-head">

        <div>
          <div className="kicker">{t('lesson.kicker')} · {t('map.day')} {day.number}</div>
          <h1>{day.skill.name}</h1>
        </div>
        <ol className="lesson-steps" aria-label={t('lesson.progress')}>
          {pages.map((p, i) => <li key={p.title} data-on={i === step} data-done={i < step}>{i + 1}</li>)}
          <li data-on={atPractice} data-done={atTask}><Icon name="check" size={14} /></li>
          <li data-on={atTask}><Icon name="flag" size={14} /></li>
        </ol>
      </header>

      <div className="notebook" data-reading={!atPractice && !atTask}>
        {step < pages.length && (
          <>
            <section className="nb-page nb-left">
              <Figure id={pages[step]!.figure} className="nb-figure" />
            </section>
            <section className="nb-page nb-right">
              <h2>{pages[step]!.title}</h2>
              <p className="nb-text">{pages[step]!.text}</p>
              {pages[step]!.example && (
                <aside className="sticky-note"><b>{t('lesson.inOffice')}</b> {pages[step]!.example}</aside>
              )}
              {mentor && (
                <div className="nb-sign">
                  <Portrait id={mentor.id} name={mentor.name} age={mentor.age} mood={step === 0 ? 'neutral' : 'smile'} size={56} />
                  <span>{t('lesson.signed')}</span>
                </div>
              )}
            </section>
          </>
        )}
        {atPractice && <PracticeView day={day} onNext={() => go(1)} />}
        {atTask && <Assignment day={day} />}
      </div>

      <footer className="lesson-foot">
        <button type="button" disabled={step === 0 || atTask} onClick={() => go(-1)}><Icon name="arrowLeft" /> {t('lesson.back')}</button>
        <span className="muted">{day.skill.tagline}</span>
        {step < pages.length && <button type="button" className="primary" onClick={() => go(1)}>{t('lesson.next')} <Icon name="arrowRight" /></button>}
        {atTask && <button type="button" className="primary big" onClick={onDone} autoFocus>{t('lesson.toWork')} <Icon name="arrowRight" /></button>}
        {atPractice && <span />}
      </footer>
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
  const retry = (): void => { setResult(null); setAnswer(emptyAnswer(p, day.number)) }

  return (
    <section className="nb-page nb-full practice">
      <div className="kicker">{t('lesson.practice')}</div>
      <h2>{p.prompt}</h2>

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
          {result && <p className="q-explain">{it.explain}</p>}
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
              {result && <p className="q-explain">{it.explain}</p>}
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
      {p.type === 'order' && result && <p className="q-explain">{p.explain}</p>}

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

      <div className="practice-foot">
        {!result && <button type="button" className="primary" disabled={!ready} onClick={check}>{t('lesson.check')}</button>}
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
