import { CONTENT } from '../content-api'
import { Metrics, MINUTE_CATEGORIES, type DayMetrics, type MinuteCategory, type SimState, type Task } from '../sim'

const searchActivities = new Set(['search', 'searchNoHits', 'findRegulation', 'findContact', 'openWrongFile'])

export type Loss = Exclude<MinuteCategory, 'value'>
export type Experiment = {
  category: Loss
  before: number
  previousClosed: number
  caseNumber?: number
  /** Только суммы, а не второй журнал минут. У первого замера нет базы для сравнения. */
  byCategory?: DayMetrics['byCategory']
}

/** Из закрытых дел берём то, где потеряли больше всего минут этой категории.
 * Новое входящее при другом ходе смены может не прийти — его не требуем. */
function exampleCase(day: DayMetrics, category: Loss, completed: readonly Task[]) {
  if (!completed.length || day.minutes.length !== day.totalMinutes) return undefined
  const counts = new Map<string, number>()
  for (const m of day.minutes) {
    if (m.category === category && m.taskId) counts.set(m.taskId, (counts.get(m.taskId) ?? 0) + 1)
  }
  let best: Task | undefined
  let max = 0
  for (const task of completed) {
    const spent = counts.get(task.id) ?? 0
    if (spent > max) { best = task; max = spent }
  }
  return best?.inNumber
}

/** Выбираем только зафиксированные потери. Снимок переживёт откат к утру. */
export function experiments(day: DayMetrics, tasks: readonly Task[] = []): Experiment[] {
  const completed = tasks.filter((task) => task.closedOnDay === day.day && task.registeredDay < day.day)
  return MINUTE_CATEGORIES
    .filter((c): c is Loss => c !== 'value' && day.byCategory[c] > 0)
    .map((category) => ({
      category, before: day.byCategory[category], previousClosed: day.closed,
      caseNumber: exampleCase(day, category, completed),
      byCategory: day.closed ? day.byCategory : undefined,
    }))
    .sort((a, b) => b.before - a.before)
}

/** Считаем минуты на дело: больше ответов не обязательно означает больше потерь на ответ. */
function lossBalance(plan: Experiment, current: DayMetrics['byCategory'], closed: number) {
  if (!plan.byCategory || !plan.previousClosed || !closed) return undefined
  let before = 0
  let after = 0
  let largest = 0
  let growth: { category: Loss; before: number; after: number } | undefined
  for (const category of MINUTE_CATEGORIES) {
    if (category === 'value') continue
    const was = plan.byCategory[category]
    const now = current[category]
    before += was
    after += now
    const delta = now / closed - was / plan.previousClosed
    if (category !== plan.category && delta > largest) {
      largest = delta
      growth = { category, before: was / plan.previousClosed, after: now / closed }
    }
  }
  return { before: before / plan.previousClosed, after: after / closed, growth }
}

/** Изменение проверяем по той же категории, даже если на повторе главная потеря уже другая. */
export function experimentResult(plan: Experiment, sim: SimState) {
  const current = Metrics.tally(sim.minutes)
  const after = current[plan.category]
  const errors = sim.tasks.some((task) => task.closedOnDay === sim.dayIndex && task.errors.length > 0)
  if (sim.closedToday < Math.max(1, plan.previousClosed)) return { after, outcome: 'output' }
  if (errors) return { after, outcome: 'quality' }
  if (plan.caseNumber != null && !sim.tasks.some((task) => task.inNumber === plan.caseNumber && task.closedOnDay === sim.dayIndex)) {
    return { after, outcome: 'different' }
  }
  // Несколько минут чтения нельзя сравнивать с полным циклом работы над ответом.
  if (!plan.previousClosed) return { after, outcome: 'baseline' }
  const balance = lossBalance(plan, current, sim.closedToday)
  const outcome = after >= plan.before ? 'unchanged'
    : balance && balance.after >= balance.before ? 'tradeoff' : 'improved'
  return { after, outcome, balance }
}

/** Причина внутри категории: поиск и возврат после переключения требуют разных мер. */
export function leadingActivity(day: DayMetrics, category: Loss) {
  if (day.minutes.length !== day.totalMinutes) return null
  const counts = new Map<string, number>()
  for (const minute of day.minutes) {
    if (minute.category === category) counts.set(minute.detail, (counts.get(minute.detail) ?? 0) + 1)
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0]
  return top ? { detail: top[0], minutes: top[1] } : null
}

export function breakdown(day: DayMetrics, tasks?: readonly Task[]) {
  const plans = experiments(day, tasks)
  // В старом сохранении полоса прошлых смен уже удалена, это не «ноль минут».
  const search = day.minutes.length === day.totalMinutes
    ? day.minutes.filter((minute) => searchActivities.has(minute.detail)).length : undefined
  return { mainLoss: plans[0]?.category ?? null, plans, search }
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
