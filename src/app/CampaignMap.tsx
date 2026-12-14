import { useEffect, useState } from 'react'
import { CONTENT, t, type DayDef } from '../content-api'
import { dateOf, weekdayName } from '../sim'
import { formatDate } from '../ui/lookup'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { rankOf, totalStars, type DayResult } from '../campaign/progress'
import { Emblem, Icon, Star } from '../art/icons'
import { api, type LeaderRow, type PlayerRow } from '../net/api'
import { saveNow } from '../net/persistence'
import { play } from '../audio/foley'
import '../lessons/learning.css'

const path = [
  { from: 1, to: 3, label: 'Увидеть потери' },
  { from: 4, to: 5, label: 'Навести порядок' },
  { from: 6, to: 9, label: 'Настроить поток' },
  { from: 10, to: 12, label: 'Закрепить изменения' },
]

function percent(value: number): string {
  return `${Math.round(value * 100)} %`
}

/**
 * Журнал рабочих дней: темы, доступность и оценки. Прошедшие дни открывают отчёт,
 * а на панели справа — текущая смена и общий прогресс.
 */
export function CampaignMap(): JSX.Element {
  const progress = useCampaign((s) => s.progress)
  const user = useCampaign((s) => s.user)
  const offline = useCampaign((s) => s.offline)
  const startDay = useCampaign((s) => s.startDay)
  const newCampaign = useCampaign((s) => s.newCampaign)
  const sim = useGame((s) => s.sim)
  const [open, setOpen] = useState<DayDef | null>(null)
  const [mentor, setMentor] = useState(false)
  const stars = totalStars(progress)
  const rank = rankOf(stars)
  const current = CONTENT.days[sim.dayIndex] ?? null
  const completed = CONTENT.days.filter((d) => progress.results[String(d.number)])
  const passed = completed.filter((d) => (progress.results[String(d.number)]?.lessonScore ?? 0) >= CONTENT.progression.lessonPass)

  const begin = (): void => { play('drawer'); startDay() }

  return (
    <main className="map">
      <header className="map-head">
        <span className="map-brand">{t('app.title')}</span>
        <div className="map-user">
          {user && <span>{user.displayName}</span>}
          {offline && <span className="tag">{t('map.offline')}</span>}
          {user?.role === 'admin' && <button type="button" onClick={() => setMentor(true)}><Icon name="eye" /> {t('map.mentor')}</button>}
          {user && <button type="button" className="quiet" onClick={() => { void logout() }}><Icon name="logout" /> {t('map.logout')}</button>}
        </div>
      </header>

      <div className="map-content">
        <div className="learning-heading">
          <h1>{t('map.title')}</h1>
          <span className="learning-count">Пройдено дней: {completed.length} из {CONTENT.days.length}</span>
        </div>
        <ol className="learning-path" aria-label="Путь обучения">
          {path.map(({ from, to, label }) => (
            <li key={from} data-done={sim.dayIndex >= to}
              aria-current={current && current.number >= from && current.number <= to ? 'step' : undefined}>
              <span className="mono">{from}–{to}</span> {label}
            </li>
          ))}
        </ol>
        <div className="map-body">
          <section className="today-card" aria-label={t('map.today')}>
            {current ? (
              <>
                <div className="kicker">{t('map.today')} · {formatDate(dateOf(sim.dayIndex))}</div>
                <div className="learning-skill">
                  <Emblem id={current.skill.emblem} size={56} />
                  <h2 className="today-skill">{current.skill.name}</h2>
                </div>
                <p className="today-tag">{current.skill.tagline}</p>
                <p className="learning-goal"><b>Цель:</b> {current.goals.find((g) => g.kind === 'main')?.text}</p>
                <button type="button" className="primary big" onClick={begin}>
                  {t('map.start')} {current.number} <Icon name="arrowRight" />
                </button>
              </>
            ) : (
              <>
                <div className="kicker">{t('map.finishedKicker')}</div>
                <p className="today-tag">{t(`map.ending.${progress.ending ?? 'none'}`)}</p>
                <button type="button" className="primary big" onClick={begin}>{t('map.freePlay')}</button>
              </>
            )}
          </section>
          <table className="calendar" aria-label={t('map.calendar')}>
            <thead>
              <tr>
                <th scope="col">{t('map.day')}</th>
                <th scope="col" className="dc-date">{t('map.date')}</th>
                <th scope="col">{t('map.topic')}</th>
                <th scope="col">{t('map.status')}</th>
                <th scope="col" className="dc-score"><Star on size={15} /> <span className="sr-only">{t('map.score')}</span></th>
              </tr>
            </thead>
            <tbody>
              {CONTENT.days.map((d, i) => {
                const result = progress.results[String(d.number)]
                const state = i < sim.dayIndex ? 'done' : i === sim.dayIndex ? 'current' : 'locked'
                const topic = (
                  <>
                    <span className="dc-skill">{d.skill.name}</span>
                    <span className="dc-title">
                      {d.title}{result?.lessonScore != null && ` · ${t('lesson.practice')}: ${percent(result.lessonScore)}`}
                    </span>
                  </>
                )
                return (
                  <tr key={d.id} className="day-card" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
                    <td className="dc-num mono">{String(d.number).padStart(2, '0')}</td>
                    <td className="dc-date mono">{formatDate(dateOf(i))}<small>{weekdayName((i % 5) + 1)}</small></td>
                    <td className="dc-topic">
                      {state === 'locked' ? <div className="dc-topic-text">{topic}</div> : (
                        <button type="button" className="dc-open" onClick={() => (state === 'current' ? begin() : setOpen(d))}
                          aria-label={`${t('map.day')} ${d.number}: ${d.skill.name}`}>
                          {topic}
                        </button>
                      )}
                    </td>
                    <td className="dc-status"><span>{t(`map.state.${state}`)}</span></td>
                    <td className="dc-score mono">{result ? `${result.stars}/3` : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <aside className="map-side">
            <div className="rank-card">
              <div className="kicker">{t('map.rank')}</div>
              <h2 className="rank-title">{rank.title}</h2>
              <div className="rank-stars"><Star on size={16} /> <b className="mono">{stars}</b> / {CONTENT.days.length * 3}</div>
              {rank.next && (
                <div className="rank-next">
                  <div className="meter"><span style={{ width: `${Math.min(100, ((stars - rank.minStars) / Math.max(1, rank.next.minStars - rank.minStars)) * 100)}%` }} /></div>
                  <small>{t('map.nextRank')}: {rank.next.title} — {rank.next.minStars} <Star on size={12} /></small>
                </div>
              )}
              {completed.length > 0 && <p className="learning-passed">Зачётов за практику: <b>{passed.length}</b></p>}
              <div className="purse mono">{sim.kaizen.kp} KP · {sim.kaizen.influence} {t('map.influence')}</div>
            </div>

            {!offline && <Leaderboard />}

            <div className="map-tools">
              <button type="button" className="quiet" onClick={() => {
                if (window.confirm(t('map.newConfirm'))) { newCampaign(); void saveNow() }
              }}><Icon name="restart" /> {t('map.new')}</button>
            </div>
          </aside>
        </div>
      </div>

      {open && <DayResultCard day={open} onClose={() => setOpen(null)} />}
      {mentor && <MentorJournal onClose={() => setMentor(false)} />}
    </main>
  )
}

async function logout(): Promise<void> {
  await saveNow()
  try { await api.logout() } catch { /* куки всё равно истекут */ }
  window.location.reload()
}

function LessonScores({ result }: { result: DayResult }): JSX.Element {
  const { lessonFirst, lessonAttempts, lessonScore } = result
  return (
    <section className="lesson-scores" aria-label={t('debrief.lesson')}>
      <b>{t('debrief.lesson')}</b>
      {lessonFirst != null && <span>Первая попытка: {percent(lessonFirst)}</span>}
      {lessonScore != null && <span>Лучший результат: {percent(lessonScore)}</span>}
      {lessonAttempts != null && <span>Попыток: {lessonAttempts}</span>}
    </section>
  )
}

function DayResultCard({ day, onClose }: { day: DayDef; onClose: () => void }): JSX.Element {
  const result = useCampaign((s) => s.progress.results[String(day.number)])
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={day.skill.name} onClick={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className="modal-card learning-result" onClick={(e) => e.stopPropagation()}>
        <div className="learning-skill">
          <Emblem id={day.skill.emblem} size={72} />
          <div>
            <div className="kicker">{t('map.day')} {day.number} · {day.title}</div>
            <h2>{day.skill.name}</h2>
            <div className="hand">{day.skill.tagline}</div>
          </div>
        </div>
        {result?.lessonScore != null && <LessonScores result={result} />}
        {result && <b>Цели · {result.stars}/{day.goals.length} <Star on size={15} /></b>}
        {result && <ul className="goal-list">
          {day.goals.map((g) => (
            <li key={g.id} data-done={result?.goals[g.id] === true}>
              <Icon name={result?.goals[g.id] ? 'check' : 'cross'} size={16} /> {g.text}
            </li>
          ))}
        </ul>}
        {result && day.kind === 'work' && (
          <p className="mono">{t('debrief.va')}: {percent(result.va)} · {t('debrief.closed')}: {result.closed}</p>
        )}
        {result && Object.entries(result.minigames).map(([id, score]) => (
          <div key={id}>{id === 'dept' ? t('windows.dept') : t(`mg.name.${id}`)}: <b>{percent(score)}</b></div>
        ))}
        {result?.rewards.map((r) => <p key={r} className="reward-line">{r}</p>)}
        <button type="button" onClick={onClose} autoFocus>{t('map.close')}</button>
      </div>
    </div>
  )
}

function Leaderboard(): JSX.Element | null {
  const [rows, setRows] = useState<LeaderRow[] | null>(null)
  useEffect(() => { api.leaderboard().then((r) => setRows(r.rows)).catch(() => setRows([])) }, [])
  if (!rows || rows.length === 0) return null
  return (
    <div className="honor">
      <div className="kicker">{t('map.honor')}</div>
      <ol>
        {rows.slice(0, 8).map((r, i) => (
          <li key={`${r.displayName}${i}`} data-me={r.me}>
            <span className="mono">{i + 1}.</span> <span className="h-name">{r.displayName}</span>
            <span className="h-stars mono">{r.stars} <Star on size={12} /></span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Журнал наставника (роль admin): кто где в кампании и с какими звёздами. */
function MentorJournal({ onClose }: { onClose: () => void }): JSX.Element {
  const [rows, setRows] = useState<PlayerRow[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { api.players().then((r) => setRows(r.rows)).catch(() => setError(true)) }, [])
  return (
    <div className="modal" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <h2>{t('map.mentor')}</h2>
        {error && <p className="auth-error">{t('map.mentorError')}</p>}
        {rows && (
          <div style={{ overflow: 'auto', maxHeight: '60vh' }}>
            <table className="grid journal">
              <thead>
                <tr>
                  <th>{t('map.player')}</th>
                  {CONTENT.days.map((d) => <th key={d.id} title={d.skill.name}>{d.number}</th>)}
                  <th>★</th>
                  <th>{t('map.lastSeen')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.login}>
                    <td>{r.displayName} <span className="muted">({r.login})</span></td>
                    {CONTENT.days.map((d) => <td key={d.id} className="num">{r.results[String(d.number)] ?? '·'}</td>)}
                    <td className="num">{r.stars}</td>
                    <td className="num muted">{r.lastSeen ? new Date(r.lastSeen).toLocaleString('ru-RU') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button type="button" onClick={onClose}>{t('map.close')}</button>
      </div>
    </div>
  )
}
