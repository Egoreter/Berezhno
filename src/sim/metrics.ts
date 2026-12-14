import { CONTENT } from '../content-api'
import { MINUTE_CATEGORIES, type DayMetrics, type MinuteCategory, type MinuteRecord, type SimState } from './types'
import { overtimeMinutes } from './time'
import { isOverdue, waitingDays, wip } from './tasks'

/**
 * ТЗ §13.3, §9.2. Полоса дня по девяти категориям и начисление Кайдзен-очков.
 */

export function emptyByCategory(): Record<MinuteCategory, number> {
  const out = {} as Record<MinuteCategory, number>
  for (const c of MINUTE_CATEGORIES) out[c] = 0
  return out
}

export function tally(minutes: readonly MinuteRecord[]): Record<MinuteCategory, number> {
  const out = emptyByCategory()
  for (const m of minutes) out[m.category] += 1
  return out
}

export function valueShare(minutes: readonly MinuteRecord[]): number {
  if (minutes.length === 0) return 0
  let value = 0
  for (const m of minutes) if (m.category === 'value') value += 1
  return value / minutes.length
}

/**
 * KP = floor(высвобожденные/10 + 2×классифицировано + 3×граждан_в_срок + 5×ярлыков − 4×переделок)
 * Очки даёт не количество работы, а разница между тем, как было, и тем, как стало.
 */
export type KpInput = {
  releasedMinutes: number
  lossesClassified: number
  citizensClosedInTime: number
  redTagsClosed: number
  reworks: number
}

export function kaizenPointsFor(i: KpInput): number {
  const k = CONTENT.balance.kaizenPoints
  const raw =
    i.releasedMinutes * k.perTenMinutesSaved +
    k.perLossClassified * i.lossesClassified +
    k.perCitizenClosedInTime * i.citizensClosedInTime +
    k.perRedTagClosed * i.redTagsClosed +
    k.perRework * i.reworks
  return Math.max(0, Math.floor(raw))
}

/** Среднее время протекания по закрытым за день делам, в календарных днях. */
export function leadTimeAvg(state: SimState): number {
  const closedToday = state.tasks.filter((t) => t.closedOnDay === state.dayIndex)
  if (closedToday.length === 0) return 0
  const sum = closedToday.reduce((acc, t) => acc + waitingDays(t, t.closedOnDay ?? state.dayIndex), 0)
  return sum / closedToday.length
}

export function overdueCount(state: SimState): number {
  return state.tasks.filter((t) => isOverdue(t, state.dayIndex)).length
}

export function buildDayMetrics(state: SimState, kpEarned: number, influenceEarned: number): DayMetrics {
  const byCategory = tally(state.minutes)
  const total = state.minutes.length
  const value = byCategory.value
  const chapter = CONTENT.campaign.chapters[state.chapterIndex]

  return {
    day: state.dayIndex,
    weekday: state.weekday,
    chapterId: chapter?.id ?? 'free',
    minutes: state.minutes,
    byCategory,
    totalMinutes: total,
    valueMinutes: value,
    va: total > 0 ? value / total : 0,
    wipEnd: wip(state),
    reworks: state.reworksToday,
    reliefs: Object.values(state.relievedToday).reduce((sum, count) => sum + count, 0),
    closed: state.closedToday,
    arrived: state.arrivedToday,
    overdueCitizens: overdueCount(state),
    interruptions: state.interruptionsToday,
    ignoredInterruptions: state.ignoredToday,
    overtimeMinutes: overtimeMinutes(state.tick),
    kpEarned,
    influenceEarned,
    releasedMinutes: state.releasedMinutesToday,
    leadTimeAvgDays: leadTimeAvg(state),
    staminaEnd: state.stamina,
    orderEnd: { ...state.order },
    enteredFlow: state.enteredFlowToday,
    route: state.routeToday,
  }
}

/** Спарклайн за всю игру по одной метрике (ТЗ §13.3). */
export function series(history: readonly DayMetrics[], pick: (d: DayMetrics) => number): number[] {
  return history.map(pick)
}

/** Экспорт журнала метрик в CSV (ТЗ §17.6). */
export function toCsv(history: readonly DayMetrics[]): string {
  const head = [
    'day', 'weekday', 'chapter', 'va', 'value_minutes', 'total_minutes', 'wip_end',
    'rework', 'closed', 'arrived', 'overdue', 'interruptions', 'overtime_min',
    'kp', 'influence', 'released_min', 'lead_time_days', 'stamina',
    ...MINUTE_CATEGORIES.map((c) => `min_${c}`),
  ].join(';')

  const rows = history.map((d) =>
    [
      d.day + 1, d.weekday, d.chapterId, d.va.toFixed(4), d.valueMinutes, d.totalMinutes,
      d.wipEnd, d.reworks, d.closed, d.arrived, d.overdueCitizens, d.interruptions,
      d.overtimeMinutes, d.kpEarned, d.influenceEarned, Math.round(d.releasedMinutes),
      d.leadTimeAvgDays.toFixed(2), d.staminaEnd.toFixed(3),
      ...MINUTE_CATEGORIES.map((c) => d.byCategory[c]),
    ].join(';'),
  )

  return [head, ...rows].join('\n')
}
