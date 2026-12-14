import { CONTENT } from '../content-api'
import { withRng } from './rng'
import type { RouteStage, SimState, Task } from './types'
import { followStandard } from './order'
import type { Modifiers } from './kaizen'
import { decisionErrors, isOverdue, planRoute, routeMarksOf, routeOf, stepOf } from './tasks'
import { absoluteMinute, afterWorkMinutes } from './time'

export function findTask(state: SimState, id: string): Task | undefined {
  return state.tasks.find((t) => t.id === id)
}

export function updateTask(state: SimState, id: string, patch: Partial<Task>): SimState {
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }
}

/**
 * Бланк доступен, если открыт своим узлом и годится для этого вида документа.
 * ТЗ §16.4: первый шаблон — «для трёх видов», а не для всех.
 */
export function templateAvailableFor(state: SimState, templateId: string, docKindId: string): boolean {
  const tpl = CONTENT.templateById.get(templateId)
  if (!tpl) return false
  if (!tpl.appliesTo.includes('*') && !tpl.appliesTo.includes(docKindId)) return false
  if (tpl.unlockedFromStart) return true
  return tpl.unlockedBy !== null && state.kaizen.owned.includes(tpl.unlockedBy)
}

/** Бланки, которыми игрок может воспользоваться для этого документа прямо сейчас. */
export function availableTemplates(state: SimState, docKindId: string): string[] {
  return CONTENT.templates
    .filter((t) => templateAvailableFor(state, t.id, docKindId))
    .map((t) => t.id)
}

export { myWip } from './wip'

/* ─── Маршрут согласования ────────────────────────────────────────── */

/**
 * Отправить документ: по размеченному маршруту или (direct) мимо всех согласующих.
 * Здесь же — последствия разметки: очки за верно разобранные шаги, обида коллег,
 * мимо которых прошёл документ, типовой маршрут и счётчики для итогов дня.
 */
export function dispatchRoute(state: SimState, mods: Modifiers, taskId: string, direct: boolean): SimState {
  let s = state
  const task = findTask(s, taskId)
  if (!task) return s
  const plan = planRoute(s, task, mods)
  const marks = routeMarksOf(s, task)
  const skipped = direct ? [...plan.kept, ...plan.skipped] : plan.skipped

  // Верно разобранный шаг — понимание, а не повторение: очки только за первый раз (ТЗ §7.1).
  const fresh = routeOf(task, mods)
    .filter((st) => marks[st.actor] === st.value)
    .map((st) => `${task.docKindId}:${st.actor}`)
    .filter((key) => !s.routeInsights.includes(key))

  // Коллега, мимо которого прошёл документ, это замечает. Отменённые отделом визы в маршрут не попадают.
  const offended = new Set(skipped.map((st) => st.actor).filter((a) => CONTENT.approverById.get(a)?.colleague))
  const skipTrust = CONTENT.balance.route.skipTrust

  s = {
    ...s,
    routeInsights: [...s.routeInsights, ...fresh],
    colleagues: s.colleagues.map((c) => (offended.has(c.id) ? { ...c, trust: Math.max(0, c.trust - skipTrust) } : c)),
    routeToday: { ...s.routeToday, insights: s.routeToday.insights + fresh.length },
  }
  if (!direct && s.kaizen.unlocks.includes('route.typical')) {
    s = { ...s, typicalRoutes: { ...s.typicalRoutes, [task.docKindId]: { ...marks } } }
    if (s.kaizen.standards.includes('b3_routes')) s = followStandard(s)
  }

  const routeSkipped = skipped.map((st) => st.actor)
  if (direct || plan.kept.length === 0) {
    return closeTask(updateTask(s, taskId, { routeSkipped, routeStages: [] }), taskId)
  }

  // Каждая группа начинается, когда закончилась предыдущая. Согласующие работают с 9 до 18.
  const stages: RouteStage[] = []
  let cursor = absoluteMinute(s.dayIndex, s.tick)
  for (const group of plan.groups) {
    cursor = afterWorkMinutes(cursor, Math.max(...group.map((g) => g.minutes)))
    for (const g of group) stages.push({ actor: g.actor, until: cursor })
  }

  const wasteKept = plan.groups.flat().filter((g) => stepOf(task, g.actor)?.value === 'waste')
  const visits = { ...s.routeToday.wasteVisits }
  for (const g of wasteKept) visits[g.actor] = (visits[g.actor] ?? 0) + 1
  s = {
    ...s,
    routeToday: {
      ...s.routeToday,
      sent: s.routeToday.sent + 1,
      waitMinutes: s.routeToday.waitMinutes + plan.total,
      wasteMinutes: s.routeToday.wasteMinutes + wasteKept.reduce((a, g) => a + g.minutes, 0),
      wasteVisits: visits,
    },
  }
  return updateTask(s, taskId, { status: 'waiting', routeStages: stages, routeSkipped, waitUntilMinute: cursor })
}

/* ─── Закрытие документа и ошибки ─────────────────────────────────── */

export function closeTask(state: SimState, taskId: string): SimState {
  let s = state
  const task = findTask(s, taskId)
  if (!task) return s

  // Неисправленные описки проекта + ошибки решений: не та суть, не то основание, нет основания.
  // Случай уже сыграл при подготовке ответа — здесь только то, что игрок выбрал сам.
  const errors = [...task.errors, ...decisionErrors(task)]

  let returnOnDay: number | null = null
  if (errors.length > 0) {
    const e = CONTENT.balance.error
    const [delay, afterDelay] = withRng(s, 'errors', (rng) => rng.range(e.returnAfterDaysMin, e.returnAfterDaysMax))
    s = afterDelay
    returnOnDay = s.dayIndex + delay
  }

  const inTime = !isOverdue(task, s.dayIndex)
  // Высвобожденные минуты — разница между тем, как было, и тем, как стало (ТЗ §9.2).
  // Переделка съедает эту разницу, а не увеличивает её.
  const released = Math.max(0, task.baselineMinutes - task.spentMinutes)

  s = updateTask(s, taskId, {
    status: 'closed',
    waitUntilMinute: null,
    closedOnDay: s.dayIndex,
    closedInTime: inTime,
    errors,
    returnOnDay,
  })

  return {
    ...s,
    closedToday: s.closedToday + 1,
    releasedMinutesToday: s.releasedMinutesToday + released,
  }
}
