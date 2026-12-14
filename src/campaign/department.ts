import { CONTENT } from '../content-api'
import { absoluteMinute, Tasks, workMinutesBetween, type SimState } from '../sim'

const actors = [...new Set(CONTENT.docKinds.flatMap((kind) => kind.route.map((step) => step.actor)))]

/** Снимок очередей в момент решения. Считаем только текущие визы, без ночей и будущих этапов. */
export function departmentLoad(sim: SimState) {
  const now = absoluteMinute(sim.dayIndex, sim.tick)
  const queues = new Map(actors.map((actor) => [actor, { actor, count: 0, minutes: 0, actionable: false }]))
  for (const task of sim.tasks) {
    if (task.status !== 'waiting') continue
    for (const actor of Tasks.currentApprovers(task, now)) {
      const queue = queues.get(actor)
      const stage = task.routeStages?.find((st) => st.actor === actor)
      if (!queue || !stage) continue
      queue.count++
      queue.minutes += workMinutesBetween(now, stage.until)
      if (stage.until > now + CONTENT.balance.dept.relieveMinutes) queue.actionable = true
    }
  }
  const rows = [...queues.values()]
  const peak = Math.max(0, ...rows.map((row) => row.actionable ? row.minutes : 0))
  return rows.map((row) => ({ ...row, critical: row.actionable && peak > 0 && row.minutes === peak }))
}

/** Сравниваем сроки на одних и тех же делах, а не длину живой очереди спустя полчаса. */
export function interventionEffect(before: SimState, after: SimState, actor: string) {
  const now = absoluteMinute(before.dayIndex, before.tick)
  const deadlines = new Map(after.tasks.map((task) => [task.id, task.waitUntilMinute]))
  let saved = 0
  for (const task of before.tasks) {
    if (task.status !== 'waiting' || !Tasks.currentApprovers(task, now).includes(actor)) continue
    const deadline = deadlines.get(task.id)
    if (deadline != null && task.waitUntilMinute != null) saved += workMinutesBetween(deadline, task.waitUntilMinute)
  }
  const load = departmentLoad(before)
  const row = load.find((r) => r.actor === actor)
  return {
    actor, saved, spent: after.tick - before.tick, correct: saved > 0 && !!row?.critical,
    pressure: row?.minutes ?? 0, peak: load.find((r) => r.critical)?.minutes ?? 0,
  }
}

export type Intervention = ReturnType<typeof interventionEffect>
