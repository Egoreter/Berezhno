import { CONTENT } from '../content-api'
import { absoluteMinute, modifiersOf, Tasks, workMinutesBetween, type PlayerInput, type SimState, type Task } from '../sim'
import { citizenName } from '../ui/lookup'
import type { ValueMark } from './logic'

export type FlowStep = {
  id: string
  label: string
  actor: string
  value: ValueMark
  explain: string
  minutes: number | null
}

const editable = (x: Task): boolean => x.status !== 'closed' && x.status !== 'waiting' && x.status !== 'sent'

/** Сначала дело в работе: именно его лист ещё можно поменять. Отправленные доступны для разбора. */
export function routeCases(sim: SimState): Task[] {
  const mods = modifiersOf(sim)
  return sim.tasks.filter((x) => editable(x) ? Tasks.routeOf(x, mods).length > 0 : x.routeStages?.length)
    .sort((a, b) => Number(editable(b)) - Number(editable(a)) || b.spentMinutes - a.spentMinutes)
}

/** Последняя отправка, включая накладные расходы после нажатия кнопки. Старое сохранение может не иметь ленты. */
function sentAt(sim: SimState, id: string): number | null {
  const days = sim.dayOver ? sim.history : [...sim.history, { day: sim.dayIndex, minutes: sim.minutes }]
  for (let d = days.length - 1; d >= 0; d--) {
    const { day, minutes } = days[d]!
    const last = [...minutes].reverse().find((m) => m.taskId === id)
    if (last && minutes.some((m) => m.taskId === id && m.detail === 'sendVisa')) return absoluteMinute(day, last.tick + 1)
  }
  return null
}

/** На одном листе — либо прогноз для текущей очереди, либо сроки виз последней отправки. */
export function buildFlow(sim: SimState, task: Task) {
  const mods = modifiersOf(sim)
  const live = editable(task)
  const route = live ? Tasks.routeOf(task, mods) : (task.routeStages ?? []).map((s) => Tasks.stepOf(task, s.actor)).filter((s) => s !== undefined)
  const start = live ? null : sentAt(sim, task.id)
  const durations = new Map<string, number | null>()
  // Группа одновременных виз имеет общую отметку окончания. Ночь не входит в рабочие минуты.
  let previous = start
  let until = start
  for (const stage of task.routeStages ?? []) {
    if (until !== stage.until) { previous = until; until = stage.until }
    durations.set(stage.actor, previous === null ? null : workMinutesBetween(previous, stage.until))
  }
  const steps: FlowStep[] = route.map((s) => ({
    id: s.actor,
    label: `${CONTENT.approverById.get(s.actor)?.name ?? s.actor} · ${s.action}`,
    actor: s.does,
    value: s.value,
    explain: s.does,
    minutes: live ? Tasks.approvalMinutes(sim, mods, s.actor) : durations.get(s.actor) ?? null,
  }))
  const current = live ? Tasks.planRoute(sim, task, mods) : null
  const verified = Object.fromEntries(steps.map((s) => [s.id, s.value]))
  const revised = live ? Tasks.planRoute(sim, { ...task, routeMarks: verified }, mods) : null
  const actions: PlayerInput[] = live ? steps.map((s) => ({ t: 'markRoute', taskId: task.id, actor: s.id, mark: s.value })) : []
  return {
    steps, actions, orderWeight: CONTENT.minigames.vsm.orderWeight,
    caseTitle: `№ ${task.inNumber} · ${citizenName(sim, task.citizenId)} · ${task.subject}`,
    total: current?.total ?? (start !== null && until !== null ? workMinutesBetween(start, until) : null),
    skipped: new Set(current?.skipped.map((s) => s.actor)),
    revised: revised?.total ?? null,
  }
}
