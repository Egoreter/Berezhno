import { useGame } from '@state/store'
import { Tasks, absoluteMinute, modifiersOf, workMinutesBetween, type RouteMark, type Task } from '@sim/index'
import { CONTENT, t } from '../../content-api'
import { play } from '../../audio/foley'
import { Avatar } from '../Avatar'
import { shortName, workTime } from '../lookup'

/**
 * Лист согласования: маршрут «как принято» и разбор каждого шага по методике добавленной
 * ценности. Что шаг значит на самом деле, игрок выводит сам — из того, что согласующий
 * делает с документом. После отправки — где документ сейчас и сколько ещё ждать.
 */
const MARKS: readonly RouteMark[] = ['value', 'required', 'waste']

export function RouteSheet({ task }: { task: Task }): JSX.Element | null {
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
    <section className="route" data-step="route" tabIndex={-1} aria-label={t('sed.route.title')}>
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
                      <button key={x} type="button" data-mark={x} aria-pressed={m === x} onClick={() => mark(st.actor, x)}
                        disabled={x === 'waste' && Tasks.pinnedStep(sim, task, st.actor)}>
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
