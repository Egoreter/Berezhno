import { useMemo, useState } from 'react'
import { useGame } from '@state/store'
import { Tasks, dateOf } from '@sim/index'
import { t } from '../../content-api'
import { play } from '../../audio/foley'
import { citizenName, formatDate, statusLabel } from '../lookup'
import { Deadline } from './Deadline'
import { openDocument } from './openDocument'

export { DocumentCard } from './DocumentCard'

/**
 * СЭД «ВЕКТОР» — главная рабочая среда, 60 % игрового времени (ТЗ §2.2, §13.2).
 * Поиск работает по реальной подстроке в реальных реквизитах, без ранжирования,
 * пока игрок не откроет ранжирование как улучшение (ТЗ §8.2).
 */

const PAGE = 12

export function Sed(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const selected = useGame((s) => s.selectedTaskId)

  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<'all' | 'mine' | 'deadline'>('all')
  const [justFound, setJustFound] = useState<string | null>(null)

  const hasFilters = sim.kaizen.unlocks.includes('sed.filters')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = sim.tasks.filter((x) => x.status !== 'closed')
    if (hasFilters && filter === 'mine') list = list.filter(Tasks.inMyWork)
    if (hasFilters && filter === 'deadline') {
      list = list.filter((x) => Tasks.waitingDays(x, sim.dayIndex) > x.legalDeadlineDays - 10)
    }
    if (q) {
      // Ровно подстрока. Никакого «умного» поиска — это отдельное улучшение.
      list = list.filter((x) =>
        String(x.inNumber).includes(q) ||
        x.subject.toLowerCase().includes(q) ||
        x.body.toLowerCase().includes(q) ||
        citizenName(sim, x.citizenId).toLowerCase().includes(q),
      )
    }
    return list.sort((a, b) => a.registeredDay - b.registeredDay || a.inNumber - b.inNumber)
  }, [sim, query, filter, hasFilters])

  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1))
  const visible = rows.slice(currentPage * PAGE, (currentPage + 1) * PAGE)
  const unread = sim.tasks.filter((x) => x.status === 'new').length

  const runSearch = (): void => {
    dispatch({ t: 'search', where: 'sed', query, hits: rows.length })
    if (rows.length > 0) {
      play('found')
      setJustFound(rows[0]!.id)
      window.setTimeout(() => setJustFound(null), 220)
    }
    setPage(0)
  }

  const turnPage = (delta: number): void => {
    const next = Math.max(0, Math.min(Math.floor((rows.length - 1) / PAGE), currentPage + delta))
    if (next === currentPage) return
    dispatch({ t: 'scanFeed', pages: 1 })
    play('pageTurn')
    setPage(next)
  }

  return (
    <div className="sed-feed">
      <div className="bar">
        <label className="sr-only" htmlFor="sed-q">{t('sed.search')}</label>
        <input
          id="sed-q"
          type="text"
          value={query}
          placeholder={t('sed.searchPlaceholder')}
          onChange={(e) => { setQuery(e.target.value); setPage(0) }}
          onKeyDown={(e) => { if (e.key === 'Enter') runSearch() }}
        />
        <button type="button" onClick={runSearch}>{t('sed.search')}</button>
        <div className="sed-filters" role="group" aria-label={t('sed.filters')}>
          {(['all', 'mine', 'deadline'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              disabled={!hasFilters && f !== 'all'}
              title={!hasFilters && f !== 'all' ? t('sed.filtersLocked') : undefined}
              onClick={() => { setFilter(f); setPage(0) }}
            >
              {f === 'all' ? t('sed.filterAll') : f === 'mine' ? t('sed.filterMine') : t('sed.filterOverdue')}
            </button>
          ))}
        </div>
      </div>

      <div className="sed-results" key={currentPage}>
        {visible.length === 0 ? (
          <p className="empty">{t('sed.nothingFound')}</p>
        ) : (
          <table className="grid" aria-label={t('panels.kanban.todo')}>
            <thead>
              <tr>
                <th>{t('sed.colNumber')}</th>
                <th>{t('sed.colDate')}</th>
                <th>{t('sed.colSender')}</th>
                <th>{t('sed.colSubject')}</th>
                <th>{t('sed.colDeadline')}</th>
                <th>{t('sed.colStatus')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((task) => {
                const d = dateOf(Math.max(0, task.registeredDay))
                return (
                  <tr
                    key={task.id}
                    className={justFound === task.id ? 'found' : undefined}
                    aria-selected={selected === task.id}
                    data-unread={task.status === 'new'}
                    onClick={() => openDocument(task.id)}
                  >
                    <td className="num">{task.inNumber}</td>
                    <td className="num muted">{formatDate(d)}</td>
                    <td className="sender">{citizenName(sim, task.citizenId)}</td>
                    <td className="subject">
                      <button type="button" className="open-document" aria-current={selected === task.id ? 'true' : undefined}>
                        <span className="sr-only">{t('sed.actions.read')} № {task.inNumber} · {citizenName(sim, task.citizenId)} · </span>
                        {task.subject}
                      </button>
                    </td>
                    <td><Deadline task={task} day={sim.dayIndex} compact /></td>
                    <td className="muted" data-status={task.status}>{statusLabel(task.status)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="actions">
        <span className="hint">{unread} {t('sed.unread')}</span>
        <button type="button" aria-label={t('tutorial.back')} onClick={() => turnPage(-1)} disabled={currentPage === 0}>←</button>
        <span className="hint mono">{rows.length === 0 ? 0 : currentPage * PAGE + 1}–{Math.min(rows.length, (currentPage + 1) * PAGE)} / {rows.length}</span>
        <button type="button" aria-label={t('tutorial.next')} onClick={() => turnPage(1)} disabled={(currentPage + 1) * PAGE >= rows.length}>→</button>
      </div>
    </div>
  )
}
