import { useState, type DragEvent } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { Tasks, myWip, relieveDue, type Task } from '../sim'
import { citizenName, shortName, workTime } from '../ui/lookup'
import { Portrait } from '../art/Portrait'
import { Icon } from '../art/icons'
import { play } from '../audio/foley'

/* ─── Канбан (день 7) ─────────────────────────────────────────────── */

type Column = { id: 'todo' | 'doing' | 'visa' | 'done'; match: (x: Task, day: number) => boolean; limit?: number }
const WIP_LIMIT = 3
const COLUMNS: readonly Column[] = [
  { id: 'todo', match: (x) => x.status === 'new' || x.status === 'read' || x.status === 'deferred' },
  { id: 'doing', match: (x) => x.status === 'inWork' || x.status === 'returned', limit: WIP_LIMIT },
  { id: 'visa', match: (x) => x.status === 'waiting' },
  { id: 'done', match: (x, day) => x.status === 'closed' && x.closedOnDay === day },
]

/**
 * Доска Гая на стене. Карточки переезжают сами, когда дело меняет статус; взять в работу —
 * перетащить в «В работе» или кнопкой. Лимит нарисован красным и считается честно.
 */
export function KanbanBoard(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const [over, setOver] = useState<string | null>(null)
  const wip = myWip(sim)

  const take = (id: string): void => {
    dispatch({ t: 'takeToWork', taskId: id })
    play('drawer')
  }
  const open = (id: string): void => {
    useGame.getState().selectTask(id)
    useGame.getState().openWindow('doc')
    play('paperTake')
  }
  const onDrop = (col: Column['id']) => (e: DragEvent): void => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/plain')
    if (col === 'doing' && id) take(id)
  }

  return (
    <div className="kanban">
      {COLUMNS.map((col) => {
        const cards = sim.tasks.filter((x) => col.match(x, sim.dayIndex))
          .sort((a, b) => Tasks.waitingDays(b, sim.dayIndex) - Tasks.waitingDays(a, sim.dayIndex))
        const overLimit = col.limit !== undefined && wip > col.limit
        return (
          <section key={col.id} className="kb-col" data-col={col.id} data-over={over === col.id} data-overlimit={overLimit}
            onDragOver={(e) => { if (col.id === 'doing') { e.preventDefault(); setOver(col.id) } }}
            onDragLeave={() => setOver(null)} onDrop={onDrop(col.id)}>
            <header>
              <span>{t(`panels.kanban.${col.id}`)}</span>
              <span className="mono">{col.limit !== undefined ? `${wip}/${col.limit}` : cards.length}</span>
            </header>
            {overLimit && <p className="kb-warn">{t('panels.kanban.overLimit')}</p>}
            <ul>
              {cards.slice(0, 14).map((x) => (
                <li key={x.id} className="kb-card" data-returned={x.status === 'returned'} draggable={col.id === 'todo'}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}>
                  <button type="button" className="kb-open" onClick={() => open(x.id)}>
                    <span className="mono">№ {x.inNumber}</span>
                    <b>{shortName(citizenName(sim, x.citizenId))}</b>
                    <span className="kb-subj">{x.subject}</span>
                    <span className="kb-days mono">{Tasks.waitingDays(x, sim.dayIndex)} {t('summary.units.days')}</span>
                  </button>
                  {col.id === 'todo' && (
                    <button type="button" className="kb-take" title={t('panels.kanban.take')} aria-label={t('panels.kanban.take')} onClick={() => take(x.id)}>
                      <Icon name="arrowRight" size={16} />
                    </button>
                  )}
                </li>
              ))}
              {cards.length > 14 && <li className="kb-more mono">+{cards.length - 14}</li>}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/* ─── Доска отдела (день 9) ───────────────────────────────────────── */

type ApproverStat = { id: string; name: string; role: string; age: number; colleague: boolean; minutes: number; routes: number; waste: number }

function approverStats(): ApproverStat[] {
  const byActor = new Map<string, { routes: number; waste: number }>()
  for (const k of CONTENT.docKinds) {
    for (const st of k.route) {
      const cur = byActor.get(st.actor) ?? { routes: 0, waste: 0 }
      byActor.set(st.actor, { routes: cur.routes + 1, waste: cur.waste + (st.value === 'waste' ? 1 : 0) })
    }
  }
  return [...byActor.entries()].map(([id, v]) => {
    const a = CONTENT.approverById.get(id)
    return { id, name: a?.name ?? id, role: a?.role ?? '', age: a?.age ?? 0, colleague: a?.colleague ?? false, minutes: a?.approvalMinutes ?? 0, ...v }
  }).sort((a, b) => b.routes * b.minutes - a.routes * a.minutes)
}

/** Узкое место по устройству отдела: кто держит больше всего работы — через скольких проходит × сколько держит. */
export function trueBottleneck(): string {
  return approverStats()[0]?.id ?? ''
}

export function DeptBoard(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const guessed = useCampaign((s) => s.progress.minigames['dept'])
  const record = useCampaign((s) => s.recordMinigame)
  const [pick, setPick] = useState<string | null>(null)
  const stats = approverStats()
  const truth = stats[0]?.id ?? ''
  const relieveMin = CONTENT.balance.dept.relieveMinutes

  const choose = (id: string): void => {
    setPick(id)
    record('dept', id === truth ? 1 : 0)
    play(id === truth ? 'stamp' : 'paperDrop')
  }

  return (
    <div className="dept">
      <p className="dept-q">
        {guessed === undefined ? t('panels.dept.question') : guessed >= 1 ? t('panels.dept.right') : t('panels.dept.wrong')}
      </p>
      <table className="grid dept-table">
        <thead>
          <tr>
            <th>{t('panels.dept.who')}</th>
            <th>{t('panels.dept.holds')}</th>
            <th>{t('panels.dept.routes')}</th>
            <th>{t('panels.dept.waste')}</th>
            <th>{t('panels.dept.queue')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {stats.map((a) => {
            const queue = Tasks.queueAt(sim, a.id)
            const due = relieveDue(sim, a.id).length
            return (
              <tr key={a.id} data-pick={pick === a.id} data-truth={guessed !== undefined && a.id === truth}>
                <td>
                  <span className="who-cell">
                    {a.colleague ? <Portrait id={a.id} name={a.name} age={a.age} size={34} className="portrait-svg" /> : <span className="org">{a.name.replace(/[^А-ЯЁ]/g, '')[0] ?? '?'}</span>}
                    <span><b>{a.colleague ? shortName(a.name) : a.name}</b><br /><span className="muted">{a.role}</span></span>
                  </span>
                </td>
                <td className="num">{workTime(a.minutes)}</td>
                <td className="num">{a.routes}</td>
                <td className="num">{a.waste}</td>
                <td className="num" data-hot={queue >= 2}>{queue}</td>
                <td>
                  <span className="row" style={{ flexWrap: 'nowrap' }}>
                    {guessed === undefined && <button type="button" onClick={() => choose(a.id)}>{t('panels.dept.this')}</button>}
                    <button type="button" disabled={due === 0 || sim.dayOver} title={`${t('panels.dept.relieveHint')} ${workTime(relieveMin)}`}
                      onClick={() => { dispatch({ t: 'relieve', actor: a.id }); play('paperTake') }}>
                      {t('panels.dept.relieve')}{(sim.relievedToday[a.id] ?? 0) > 0 && ` ×${sim.relievedToday[a.id]}`}
                    </button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="hint">{t('panels.dept.footer')}</p>
    </div>
  )
}

/* ─── Секундомер Нины (день 2) ────────────────────────────────────── */

export function StopwatchWidget(): JSX.Element | null {
  const sw = useGame((s) => s.sim.stopwatch)
  if (!sw) return null
  return (
    <div className="stopwatch" data-done={sw.done} role="status">
      <Icon name="clock" size={22} />
      <span className="mono sw-time">{sw.total} {t('summary.units.min')}</span>
      <span className="sw-label">{sw.done ? t('panels.stopwatch.done') : sw.taskId ? t('panels.stopwatch.running') : t('panels.stopwatch.waiting')}</span>
      {sw.search > 0 && <span className="mono sw-search">{t('panels.stopwatch.search')} {sw.search}</span>}
    </div>
  )
}
