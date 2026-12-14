import { useState, type DragEvent } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import { Tasks, type Task } from '../sim'
import { BOARD_LIMIT, boardLoad } from '../campaign/kanban'
import { departmentLoad } from '../campaign/department'
import { citizenName, shortName, statusLabel } from '../ui/lookup'
import { openDocument } from '../ui/sed/openDocument'
import { Deadline } from '../ui/sed/Deadline'
import { Portrait } from '../art/Portrait'
import { Icon } from '../art/icons'
import { play } from '../audio/foley'

/* ─── Канбан (день 7) ─────────────────────────────────────────────── */

type Column = { id: 'todo' | 'doing' | 'visa' | 'done'; match: (x: Task, day: number) => boolean }
const COLUMNS: readonly Column[] = [
  { id: 'todo', match: (x) => x.status === 'new' || x.status === 'read' || (x.status === 'deferred' && !Tasks.inMyWork(x)) },
  { id: 'doing', match: Tasks.inMyWork },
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
  const trial = useCampaign((s) => s.progress.trialLimit)
  const { personal: wip, limit, full, department, departmentLimit, departmentFull } = boardLoad(sim, trial)
  const setLimit = useCampaign((s) => s.setTrialLimit)

  const take = (id: string): void => {
    if (full || !sim.tasks.some((x) => x.id === id && COLUMNS[0]!.match(x, sim.dayIndex))) return
    dispatch({ t: 'takeToWork', taskId: id })
    play('drawer')
  }

  const onDrop = (col: Column['id']) => (e: DragEvent): void => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/plain')
    if (col === 'doing' && id) take(id)
  }

  return (
    <div className="kb-board">
    <div className="trial-limit">
      <label>{t('panels.kanban.experiment')} <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
        {Array.from({ length: BOARD_LIMIT }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select></label>
      {departmentLimit !== null && <b>{t('panels.kanban.department')}: {department}/{departmentLimit}</b>}
      <small role="status">{t(departmentFull ? 'panels.kanban.departmentFull' : 'panels.kanban.limitHint')}</small>
    </div>
    <div className="kanban">
      {COLUMNS.map((col) => {
        const cards = sim.tasks.filter((x) => col.match(x, sim.dayIndex))
          .sort((a, b) => Tasks.waitingDays(b, sim.dayIndex) - Tasks.waitingDays(a, sim.dayIndex))
        const doing = col.id === 'doing'
        const overLimit = doing && wip > limit
        return (
          <section key={col.id} className="kb-col" data-col={col.id} data-over={over === col.id} data-overlimit={overLimit}
            onDragOver={(e) => { if (col.id === 'doing') { e.preventDefault(); setOver(col.id) } }}
            onDragLeave={() => setOver(null)} onDrop={onDrop(col.id)}>
            <header>
              <span>{t(`panels.kanban.${col.id}`)}</span>
              <span className="mono">{doing ? `${wip}/${limit}` : cards.length}</span>
            </header>
            {doing && wip >= limit && <p className="kb-warn">{t(overLimit ? 'panels.kanban.overLimit' : 'panels.kanban.full')}</p>}
            <ul>
              {cards.map((x) => (
                <li key={x.id} className="kb-card" data-returned={x.status === 'returned'} draggable={col.id === 'todo' && !full}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}>
                  <button type="button" className="kb-open" onClick={() => openDocument(x.id)}>
                    <span className="mono">№ {x.inNumber}</span>
                    <b>{shortName(citizenName(sim, x.citizenId))}</b>
                    <span className="kb-subj">{x.subject}</span>
                    <Deadline task={x} day={sim.dayIndex} compact />
                    {(x.status === 'deferred' || x.status === 'returned') && <strong>{statusLabel(x.status)}</strong>}
                  </button>
                  {col.id === 'todo' && (
                    <button type="button" className="kb-take" disabled={full} title={t('panels.kanban.take')} aria-label={`${t('panels.kanban.take')} № ${x.inNumber}`} onClick={() => take(x.id)}>
                      <Icon name="arrowRight" size={16} />
                    </button>
                  )}
                </li>
              ))}

            </ul>
          </section>
        )
      })}
    </div>
    </div>
  )
}

/* ─── Доска отдела (день 9) ───────────────────────────────────────── */

export function DeptBoard(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const relieve = useCampaign((s) => s.relieveQueue)
  const last = useCampaign((s) => s.progress.intervention)
  const rows = departmentLoad(sim)
  const relieveMin = CONTENT.balance.dept.relieveMinutes

  return (
    <div className="dept">
      <p className="dept-q">
        {t(rows.some((r) => r.actionable) ? 'panels.dept.question' : 'panels.dept.empty')}
      </p>
      {last && <p className="dept-effect" role="status">
        <b>{CONTENT.approverById.get(last.actor)?.name}</b> · {t(last.correct ? 'panels.dept.right' : 'panels.dept.wrong')}<br />
        {t('panels.dept.before')}: {last.pressure} / {last.peak} · {t('panels.dept.spent')}: {last.spent} {t('summary.units.min')} · {t('panels.dept.saved')}: {last.saved} {t('summary.units.min')}
      </p>}
      <table className="grid dept-table">
        <thead>
          <tr>
            <th>{t('panels.dept.who')}</th>
            <th>{t('panels.dept.holds')}</th>
            <th>{t('panels.dept.queue')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const a = CONTENT.approverById.get(row.actor)!
            return (
              <tr key={a.id} data-pick={last?.actor === a.id}>
                <td>
                  <span className="who-cell">
                    {a.colleague ? <Portrait id={a.id} name={a.name} age={a.age} size={34} className="portrait-svg" /> : <span className="org">{a.name.replace(/[^А-ЯЁ]/g, '')[0] ?? '?'}</span>}
                    <span><b>{a.colleague ? shortName(a.name) : a.name}</b><br /><span className="muted">{a.role}</span></span>
                  </span>
                </td>
                <td className="num">{row.minutes}</td>
                <td className="num">{row.count}</td>
                <td>
                  <button type="button" disabled={!row.actionable || sim.dayOver} title={a.name}
                    onClick={() => { relieve(a.id); play('paperTake') }}>
                    {t('panels.dept.relieve')} · {relieveMin} {t('summary.units.min')}
                  </button>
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
