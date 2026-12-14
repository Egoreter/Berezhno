import { CONTENT } from '../content-api'
import { MINUTE_CATEGORIES, type DayMetrics, type MinuteCategory, type SimState, type Task } from '../sim'

const searchActivities = new Set(['search', 'searchNoHits', 'findRegulation', 'findContact', 'openWrongFile'])

export function breakdown(day: DayMetrics) {
  let mainLoss: MinuteCategory | null = null
  for (const key of MINUTE_CATEGORIES) {
    if (key !== 'value' && day.byCategory[key] > (mainLoss ? day.byCategory[mainLoss] : 0)) mainLoss = key
  }
  // В старом сохранении полоса прошлых смен уже удалена, это не «ноль минут».
  const search = day.minutes.length === day.totalMinutes
    ? day.minutes.filter((minute) => searchActivities.has(minute.detail)).length : undefined
  return { mainLoss, search }
}

/** Из нескольких обращений одного человека продолжаем последнее незавершённое. */
export function casesToFollow(sim: SimState, asOfDay = sim.dayIndex): Task[] {
  const cases: Task[] = []
  for (const id of CONTENT.progression.storyCitizens) {
    const tasks = sim.tasks.filter((task) => task.citizenId === id && task.registeredDay <= asOfDay)
    const latest = tasks.filter((task) => task.status !== 'closed').at(-1) ?? tasks.at(-1)
    if (latest) cases.push(latest)
  }
  return cases
}

export function caseState(sim: SimState, task: Task) {
  if (task.status === 'returned') return 'returned'
  if (task.status === 'closed') {
    if (sim.gratitudes.includes(task.id)) return 'thanks'
    return task.closedInTime ? 'answered' : 'late'
  }
  if (task.complaintSent) return 'complaint'
  if (task.repeatSent) return 'repeat'
  return task.status === 'waiting' ? 'waiting' : 'open'
}
