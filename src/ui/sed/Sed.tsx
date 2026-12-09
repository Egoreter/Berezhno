import { Fragment, useMemo, useState } from 'react'
import { CONTENT, t } from '../../content-api'
import { useGame } from '@state/store'
import {
  Tasks, absoluteMinute, availableTemplates, dateOf, modifiersOf, workMinutesBetween,
  type DraftField, type RouteMark, type Task,
} from '@sim/index'
import { play } from '../../audio/foley'
import {
  citizenAge, citizenName, errorLabel, formatDate, portraitStage, shortName, statusLabel, workTime, yearsLabel,
} from '../lookup'
import { Avatar } from '../Avatar'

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
  const selectTask = useGame((s) => s.selectTask)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<'all' | 'mine' | 'deadline'>('all')
  const [justFound, setJustFound] = useState<string | null>(null)

  const hasFilters = sim.kaizen.unlocks.includes('sed.filters')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = sim.tasks.filter((x) => x.status !== 'closed')
    if (hasFilters && filter === 'mine') list = list.filter((x) => x.status === 'inWork' || x.status === 'returned')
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

  const visible = rows.slice(page * PAGE, page * PAGE + PAGE)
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
    const next = Math.max(0, Math.min(Math.floor((rows.length - 1) / PAGE), page + delta))
    if (next === page) return
    dispatch({ t: 'scanFeed', pages: 1 })
    play('pageTurn')
    setPage(next)
  }

  const openTask = (task: Task): void => {
    selectTask(task.id)
    dispatch({ t: 'openTask', taskId: task.id })
    play('paperTake')
    useGame.getState().openWindow('doc')
  }

  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div className="bar">
        <label className="sr-only" htmlFor="sed-q">{t('sed.search')}</label>
        <input
          id="sed-q"
          type="text"
          value={query}
          placeholder={t('sed.searchPlaceholder')}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') runSearch() }}
        />
        <button type="button" onClick={runSearch}>{t('sed.search')}</button>
        <span className="hint">{t('sed.filters')}:</span>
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
        <span className="spacer" style={{ flex: 1 }} />
        <span className="hint mono">{unread} {t('sed.unread')}</span>
      </div>

      <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
        {visible.length === 0 ? (
          <p className="empty">{t('sed.nothingFound')}</p>
        ) : (
          <table className="grid">
            <thead>
              <tr>
                <th>{t('sed.colNumber')}</th>
                <th>{t('sed.colDate')}</th>
                <th>{t('sed.colSender')}</th>
                <th>{t('sed.colSubject')}</th>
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
                    tabIndex={0}
                    onClick={() => openTask(task)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTask(task) } }}
                  >
                    <td className="num">{task.inNumber}</td>
                    <td className="num muted">{formatDate(d)}</td>
                    <td className="clip">{citizenName(sim, task.citizenId)}</td>
                    <td className="clip">{task.subject}</td>
                    <td className="muted">{statusLabel(task.status)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="actions">
        <button type="button" onClick={() => turnPage(-1)} disabled={page === 0}>←</button>
        <span className="hint mono">{rows.length === 0 ? 0 : page * PAGE + 1}–{Math.min(rows.length, (page + 1) * PAGE)} / {rows.length}</span>
        <button type="button" onClick={() => turnPage(1)} disabled={(page + 1) * PAGE >= rows.length}>→</button>
      </div>
    </div>
  )
}

/**
 * Карточка документа (ТЗ §8.1, §12.2, §14.7): письмо, которое надо прочитать, и ответ,
 * который надо собрать. Суть — щелчком по фразе письма, основание — пунктом регламента,
 * описки проекта — сверкой с карточкой. Ничего из этого интерфейс не проверяет за игрока.
 */
export function DocumentCard(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const selectedId = useGame((s) => s.selectedTaskId)
  const pulse = useGame((s) => s.pulse)
  const task = sim.tasks.find((x) => x.id === selectedId)

  if (!task) return <p className="empty">{t('sed.nothingFound')}</p>

  const kind = CONTENT.docKindById.get(task.docKindId)
  const reg = kind?.legalBasis ? CONTENT.regulationById.get(kind.legalBasis) : undefined
  const regDay = Math.max(0, task.registeredDay)
  const waited = Tasks.waitingDays(task, sim.dayIndex)
  const templates = availableTemplates(sim, task.docKindId).filter((id) => id !== 'tpl_blank')
  const sentences = Tasks.sentencesOf(task.body)
  const closed = task.status === 'closed'
  const onRoute = task.status === 'waiting'
  const locked = closed || onRoute
  const mods = modifiersOf(sim)
  const routeMarks = Tasks.routeMarksOf(sim, task)
  const routeReady = Tasks.routeOf(task, mods).every((st) => routeMarks[st.actor] !== undefined)
  const name = citizenName(sim, task.citizenId)
  const age = citizenAge(sim, task.citizenId)
  const [basisReg, chosenClause] = task.basisRef?.split('#') ?? [null, null]
  const needsBasis = !!reg && (kind?.requiredProps.includes('basis') ?? false)
  const markable = !task.composed && !locked

  const steps = [
    { id: 'mark', done: task.answerSentence !== null, possible: markable },
    { id: 'basis', done: !!task.basisRef || !needsBasis, possible: !locked },
    { id: 'compose', done: task.composed, possible: !locked },
    { id: 'check', done: task.propsChecked, possible: task.composed && !locked },
    { id: 'route', done: routeReady || locked, possible: !locked },
    { id: 'send', done: locked, possible: task.composed && !locked },
  ]
  const current = steps.find((s) => !s.done && s.possible)?.id ?? null
  const primary = (id: string): string | undefined => (current === id ? 'primary' : undefined)

  const act = (fn: () => void, sound: Parameters<typeof play>[0], key?: string): void => {
    fn()
    play(sound)
    if (key) pulse(key)
  }

  const mark = (i: number): void => {
    if (!markable) return
    act(() => dispatch({ t: 'markRequest', taskId: task.id, sentence: i }), 'clickPen')
  }

  // Как выглядит описка: чужая фамилия, дата входящего вместо сегодняшней, пустое приложение.
  const g = CONTENT.generator
  const wrongName = `${g.surnames[task.inNumber % g.surnames.length]} ${g.namesF[task.inNumber % g.namesF.length]![0]}. ${g.patronymicsM[task.inNumber % g.patronymicsM.length]![0]}.`
  const wrongDate = formatDate(dateOf(regDay === sim.dayIndex ? sim.dayIndex + 1 : regDay))
  const slip = (field: DraftField, right: string, wrong: string): JSX.Element => {
    const k = Tasks.DRAFT_SLIPS[field]
    const fixed = task.fixedSlips.includes(k)
    const isWrong = task.errors.some((e) => e.kind === k)
    return (
      <button
        type="button"
        className="slip"
        disabled={locked || fixed}
        title={t('sed.card.draftFixHint')}
        onClick={() => act(() => dispatch({ t: 'fixDraft', taskId: task.id, field }), 'clickPen')}
      >
        {fixed ? <><s>{wrong}</s> <span className="fix">{right}</span></> : isWrong ? wrong : right}
      </button>
    )
  }

  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <header className="doc-head">
        <Avatar id={task.citizenId} name={name} age={age} mood={portraitStage(waited)} size={64} />
        <div className="who">
          <div className="name">{name}{age > 0 && <span className="muted">, {yearsLabel(age)}</span>}</div>
          <div className="meta">{citizenChannel(sim, task.citizenId)}</div>
          <div className="meta">
            {t('sed.card.waits')} <b>{waited}</b> {t('summary.units.days')} {t('sed.card.of')} {task.legalDeadlineDays}
          </div>
        </div>
      </header>

      <ol className="steps">
        {steps.map((s, i) => (
          // Щелчок по шагу прокручивает к его разделу: лист согласования — в самом низу карточки.
          <li
            key={s.id}
            data-done={s.done}
            data-current={current === s.id}
            tabIndex={0}
            onClick={() => scrollToStep(s.id)}
            onKeyDown={(e) => { if (e.key === 'Enter') scrollToStep(s.id) }}
          >
            <span className="dot">{s.done ? '✓' : i + 1}</span>{t(`sed.steps.${s.id}`)}
          </li>
        ))}
      </ol>

      <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
        {task.status === 'returned' && task.returnReasons.length > 0 && (
          <div className="return-note">
            <b>{t('sed.card.returnedBecause')}:</b> {task.returnReasons.map(errorLabel).join('; ')}
            {task.returnReasons.includes('missingApproval') && (
              <div>
                {t('sed.route.missed')}:{' '}
                {task.routeSkipped
                  .filter((a) => Tasks.stepOf(task, a)?.value !== 'waste')
                  .map((a) => CONTENT.approverById.get(a)?.name ?? a)
                  .join(', ')}
              </div>
            )}
          </div>
        )}

        <article className="sheet" data-step="mark">
          {task.status === 'returned' && <div className="stamp">{t('errors.returnedTitle')}</div>}
          {closed && <div className="stamp">{t('sed.status.closed')}</div>}

          <dl className="req">
            <dt>{t('sed.card.incoming')}</dt>
            <dd className="mono">{task.inNumber} от {formatDate(dateOf(regDay))}</dd>
            <dt>{t('sed.colKind')}</dt>
            <dd>{kind?.title ?? task.docKindId}</dd>
          </dl>

          {markable && <p className="mark-hint">{t('sed.card.markHint')}</p>}
          <div className="body" data-markable={markable}>
            {sentences.map((text, i) => (
              <Fragment key={i}>
                <span
                  className="phrase"
                  data-marked={task.answerSentence === i}
                  role={markable ? 'button' : undefined}
                  tabIndex={markable ? 0 : undefined}
                  onClick={() => mark(i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mark(i) } }}
                >
                  {text}
                </span>{' '}
              </Fragment>
            ))}
          </div>
          <div className="fold" />
        </article>

        {reg && (
          <section className="basis" data-step="basis">
            <div className="section-title">{t('sed.card.basis')} · {reg.shortTitle}</div>
            {!locked && <p className="hint">{t('sed.card.basisHint')}</p>}
            {reg.clauses.map((c) => (
              <button
                key={c.num}
                type="button"
                className="clause"
                aria-pressed={basisReg === reg.id && chosenClause === c.num}
                disabled={locked}
                onClick={() => act(
                  () => dispatch({ t: 'findBasis', taskId: task.id, regulationId: reg.id, clause: c.num }),
                  'pageTurn',
                )}
              >
                <span className="num">п. {c.num}</span>
                <span>{c.text}</span>
              </button>
            ))}
          </section>
        )}

        {task.composed && (
          <article className="sheet draft" data-step="check">
            {task.propsChecked && <div className="stamp ok">{t('sed.card.draftChecked')}</div>}
            <div className="section-title">{t('sed.card.draft')}</div>
            {!locked && <p className="hint">{t('sed.card.draftFixHint')}</p>}
            <dl className="req">
              <dt>{t('sed.card.draftTo')}</dt>
              <dd>{slip('addressee', shortName(name), wrongName)}</dd>
              <dt>{t('sed.card.draftDate')}</dt>
              <dd className="mono">{slip('date', formatDate(dateOf(sim.dayIndex)), wrongDate)}</dd>
              <dt>{t('sed.card.draftQuestion')}</dt>
              <dd>{task.answerSentence !== null ? `«${sentences[task.answerSentence] ?? ''}»` : t('sed.card.notMarked')}</dd>
              <dt>{t('sed.card.draftBasis')}</dt>
              <dd>{chosenClause && reg ? `п. ${chosenClause} · ${reg.shortTitle}` : t('sed.card.basisEmpty')}</dd>
              {Tasks.slipFields(task).includes('attachment') && (
                <>
                  <dt>{t('sed.card.draftAttachment')}</dt>
                  <dd>{slip('attachment', t('sed.card.draftAttachmentValue'), t('sed.card.draftNone'))}</dd>
                </>
              )}
            </dl>
          </article>
        )}

        <RouteSheet task={task} />
      </div>

      <div className="actions">
        <button
          type="button"
          className={templates.length === 0 ? primary('compose') : undefined}
          disabled={task.composed || closed}
          onClick={() => act(() => dispatch({ t: 'compose', taskId: task.id, templateId: null }), 'keyTap')}
        >
          {t('sed.actions.compose')}
        </button>
        {templates.map((id) => (
          <button
            key={id}
            type="button"
            className={primary('compose')}
            disabled={task.composed || closed}
            onClick={() => act(() => dispatch({ t: 'compose', taskId: task.id, templateId: id }), 'paperTake')}
          >
            {CONTENT.templateById.get(id)?.title}
          </button>
        ))}
        <button
          type="button"
          className={primary('check')}
          disabled={!task.composed || task.propsChecked || locked}
          onClick={() => act(() => dispatch({ t: 'checkProps', taskId: task.id }), 'clickPen')}
        >
          {t('sed.actions.checkProps')}
        </button>
        <button
          type="button"
          className={primary('send') ?? (current === 'route' ? undefined : 'go')}
          disabled={!task.composed || locked}
          onClick={() => act(() => dispatch({ t: 'sendToVisa', taskId: task.id }), 'stamp', 'stamp')}
        >
          {t('sed.actions.sendToVisa')}
        </button>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="quiet"
          title={t('sed.route.direct')}
          disabled={!task.composed || locked}
          onClick={() => act(() => dispatch({ t: 'signAndSend', taskId: task.id }), 'stamp', 'stamp')}
        >
          {t('sed.actions.sign')}
        </button>
        {task.status !== 'inWork' && !locked && (
          <button type="button" className="quiet" onClick={() => act(() => dispatch({ t: 'takeToWork', taskId: task.id }), 'drawer')}>
            {t('sed.actions.takeToWork')}
          </button>
        )}
        <button type="button" className="quiet" disabled={locked} onClick={() => act(() => dispatch({ t: 'defer', taskId: task.id }), 'paperDrop')}>
          {t('sed.actions.defer')}
        </button>
      </div>
    </div>
  )
}

/**
 * Лист согласования: маршрут «как принято» и разбор каждого шага по методике добавленной
 * ценности. Что шаг значит на самом деле, игрок выводит сам — из того, что согласующий
 * делает с документом. После отправки — где документ сейчас и сколько ещё ждать.
 */
const MARKS: readonly RouteMark[] = ['value', 'required', 'waste']

function RouteSheet({ task }: { task: Task }): JSX.Element | null {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const mods = modifiersOf(sim)
  const route = Tasks.routeOf(task, mods)
  if (route.length === 0) return null

  const marks = Tasks.routeMarksOf(sim, task)
  const now = absoluteMinute(sim.dayIndex, sim.tick)
  const editable = task.status !== 'waiting' && task.status !== 'closed'
  const sent = !editable && task.routeStages !== null
  const plan = Tasks.planRoute(sim, task, mods)
  const asIs = Tasks.planRoute({ ...sim, typicalRoutes: {} }, { ...task, routeMarks: {} }, mods).total
  const minutesOf = new Map(plan.groups.flat().map((g) => [g.actor, g.minutes]))
  const current = Tasks.currentApprovers(task, now)
  const cutVisaOwned = mods.routeStepsRemoved > 0

  const mark = (actor: string, m: RouteMark): void => {
    dispatch({ t: 'markRoute', taskId: task.id, actor, mark: marks[actor] === m ? null : m })
    play('clickPen')
  }

  return (
    <section className="route" data-step="route">
      <div className="section-title">{t('sed.route.title')} · {t('sed.route.asIs')}</div>
      {editable && (
        <div className="route-method">
          <span>{t('sed.route.method')}</span>
          {MARKS.map((m) => (
            <span key={m} className="legend-mark" data-mark={m}>
              <b>{t(`sed.route.${m}`)}</b> — {t(`sed.route.${m}Hint`)}
            </span>
          ))}
        </div>
      )}

      <ol className="route-steps">
        {route.map((st) => {
          const who = CONTENT.approverById.get(st.actor)
          const m = marks[st.actor]
          const stage = task.routeStages?.find((x) => x.actor === st.actor)
          const state = !sent ? (m === 'waste' ? 'cut' : 'kept')
            : task.routeSkipped.includes(st.actor) ? 'cut'
              : current.includes(st.actor) ? 'now'
                : stage && stage.until <= now ? 'passed' : 'pending'
          const queue = Tasks.queueAt(sim, st.actor)
          return (
            <li key={st.actor} className="route-step" data-state={state}>
              {who?.colleague
                ? <Avatar id={who.id} name={who.name} age={who.age} size={40} />
                : <span className="org" aria-hidden="true">{who?.name.replace(/[^А-ЯЁ]/g, '')[0] ?? '?'}</span>}
              <div className="body">
                <div className="who">
                  <b>{who ? shortName(who.name) : st.actor}</b>
                  <span className="muted"> · {who?.role} · {st.action}</span>
                  {editable && m !== 'waste' && (
                    <span className="eta">~{workTime(minutesOf.get(st.actor) ?? 0)}{queue > 0 && ` · ${t('sed.route.queue')} ${queue}`}</span>
                  )}
                  {sent && <span className="eta">{t(`sed.route.${state === 'cut' ? 'skipped' : state}`)}</span>}
                </div>
                <div className="does">{st.does}</div>
                {editable && (
                  <div className="marks" role="group" aria-label={who?.name}>
                    {MARKS.map((x) => (
                      <button key={x} type="button" data-mark={x} aria-pressed={m === x} onClick={() => mark(st.actor, x)}>
                        {t(`sed.route.${x}`)}
                      </button>
                    ))}
                    {m === 'waste' && who?.colleague && !cutVisaOwned && <span className="hint">{shortName(who.name)} {t('sed.route.offends')}</span>}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <div className="route-total">
        {editable && (
          <>
            {t('sed.route.wait')}: <b>~{workTime(plan.total)}</b>
            {plan.total !== asIs && <span className="muted"> ({t('sed.route.was')} ~{workTime(asIs)})</span>}
          </>
        )}
        {task.status === 'waiting' && task.waitUntilMinute !== null && (
          <>{t('sed.route.left')}: <b>~{workTime(workMinutesBetween(now, task.waitUntilMinute))}</b></>
        )}
      </div>
    </section>
  )
}

function scrollToStep(id: string): void {
  const target = { compose: 'check', send: 'route' }[id] ?? id
  document.querySelector(`[data-tour="doc"] [data-step="${target}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function citizenChannel(sim: ReturnType<typeof useGame.getState>['sim'], id: string): string {
  const authored = CONTENT.citizenById.get(id)
  if (authored?.channel) return authored.channel
  return sim.generatedCitizens.find((c) => c.id === id)?.channel ?? '—'
}
