import { useMemo, useState } from 'react'
import { CONTENT, t } from '../../content-api'
import { useGame } from '@state/store'
import { play } from '../../audio/foley'

/**
 * Файловый менеджер — вторая рабочая среда. Здесь живёт весь личный беспорядок (ТЗ §2.2).
 * Красный ярлык и карантин — ТЗ §8.3. Перетаскивание с весом, щелчок ящика.
 */
export function Files(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const folderId = useGame((s) => s.selectedFolderId)
  const selectFolder = useGame((s) => s.selectFolder)
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [justFound, setJustFound] = useState<string | null>(null)

  const hasNaming = sim.kaizen.unlocks.includes('files.namingStandard')

  const tree = useMemo(() => {
    const children = new Map<string | null, typeof sim.folders>()
    for (const f of sim.folders) {
      const list = children.get(f.parent) ?? []
      list.push(f)
      children.set(f.parent, list)
    }
    return children
  }, [sim.folders])

  const files = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = sim.files.filter((f) => !f.discarded)
    if (q) return all.filter((f) => f.name.toLowerCase().includes(q))
    return all.filter((f) => f.folderId === folderId && !f.redTagged)
  }, [sim.files, folderId, query])

  const quarantine = sim.files.filter((f) => f.redTagged && !f.discarded)

  const runSearch = (): void => {
    dispatch({ t: 'search', where: 'files', query, hits: files.length })
    if (files.length > 0 && query.trim()) {
      play('found')
      setJustFound(files[0]!.id)
      window.setTimeout(() => setJustFound(null), 220)
    }
  }

  const suggestedName = (kind: string): string => {
    if (!hasNaming) return t('files.defaultName')
    const d = new Date(2026, 8, 8 + sim.dayIndex)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return `${iso}_${kind}_${sim.nextInNumber}_`
  }

  const renderFolder = (parent: string | null, depth: number): JSX.Element[] =>
    (tree.get(parent) ?? []).flatMap((f) => [
      <div key={f.id} style={{ paddingLeft: 6 + depth * 12 }}>
        <button
          type="button"
          style={{
            width: '100%', textAlign: 'left', border: 'none', background: f.id === folderId ? 'var(--accent-soft)' : 'transparent',
            padding: '5px 8px', borderRadius: 6,
          }}
          onClick={() => { selectFolder(f.id); setQuery(''); play('drawer') }}
        >
          {f.name}
        </button>
      </div>,
      ...renderFolder(f.id, depth + 1),
    ])

  return (
    <div className="split" style={{ height: '100%' }}>
      <div className="left">
        <div className="bar" style={{ padding: '4px 6px' }}><span className="hint">{t('files.tree')}</span></div>
        {renderFolder(null, 0)}
        {quarantine.length > 0 && (
          <div style={{ marginTop: 10, borderTop: '1px solid var(--rule)', paddingTop: 6 }}>
            <div className="hint tag-red" style={{ padding: '0 8px 4px' }}>
              {t('files.quarantine')} ({quarantine.length})
            </div>
            {quarantine.map((f) => (
              <div key={f.id} className="row" style={{ padding: '5px 8px', borderRadius: 6, gap: 4 }}>
                <span className="clip" style={{ flex: 1, fontSize: '0.92em' }}>{f.name}</span>
                <button type="button" onClick={() => { dispatch({ t: 'discardTagged', fileId: f.id }); play('paperDrop') }}>
                  {t('files.deleteTagged')}
                </button>
                <button type="button" onClick={() => { dispatch({ t: 'restoreTagged', fileId: f.id }); play('paperTake') }}>
                  {t('files.restore')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="right col" style={{ gap: 0 }}>
        <div className="bar">
          <label className="sr-only" htmlFor="files-q">{t('files.searchPlaceholder')}</label>
          <input id="files-q" type="text" value={query} placeholder={t('files.searchPlaceholder')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runSearch() }} />
          <button type="button" onClick={runSearch}>{t('sed.search')}</button>
          <button type="button" onClick={() => {
            const name = suggestedName('ответ')
            dispatch({ t: 'saveFile', name, folderId, taskId: null, kind: 'answer' })
            play('paperDrop')
          }}>
            {t('files.save')}: {suggestedName('ответ')}
          </button>
        </div>

        <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          {files.length === 0 ? (
            <p className="empty">{t('files.empty')}</p>
          ) : (
            <table className="grid">
              <thead>
                <tr>
                  <th>{t('files.name')}</th>
                  <th>{t('files.modified')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.id} className={justFound === f.id ? 'found' : undefined}>
                    <td>
                      {renaming === f.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => setRenaming(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              dispatch({ t: 'renameFile', fileId: f.id, name: draft })
                              play('clickPen')
                              setRenaming(null)
                            }
                            if (e.key === 'Escape') setRenaming(null)
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          style={{ border: 'none', background: 'transparent', padding: 0 }}
                          onClick={() => { dispatch({ t: 'openFile', fileId: f.id }); play('pageTurn') }}
                        >
                          {f.name}
                        </button>
                      )}
                    </td>
                    <td className="num muted">
                      {sim.dayIndex - f.modifiedDay} {t('files.daysAgo')}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <button type="button" onClick={() => { setRenaming(f.id); setDraft(f.name) }}>
                          {t('files.rename')}
                        </button>
                        <button type="button" className="tag-red"
                          onClick={() => { dispatch({ t: 'redTag', fileId: f.id }); play('clickPen') }}>
                          {t('files.redTag')}
                        </button>
                        {CONTENT.filesystem.folders.length > 0 && (
                          <select
                            aria-label={t('files.tree')}
                            value={f.folderId}
                            onChange={(e) => { dispatch({ t: 'moveFile', fileId: f.id, folderId: e.target.value }); play('paperDrop') }}
                          >
                            {sim.folders.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
