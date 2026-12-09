import { CONTENT } from '../content-api'

/**
 * ТЗ §2.3. Игра идёт по рабочим дням. Один игровой день — 480 условных минут.
 * Тик — одна игровая минута (ТЗ §17.3).
 */

/** Календарь стартует в понедельник. Месяцы условные, 30 дней — числа нужны только для k_deadline. */
const DAYS_IN_MONTH = 30
const START_DAY_OF_MONTH = 8
const START_MONTH = 9

export type GameDate = { day: number; month: number; weekday: number }

/** dayIndex — номер отыгрываемого рабочего дня, 0-based. */
export function dateOf(dayIndex: number): GameDate {
  const weekday = (dayIndex % 5) + 1
  const weeksPassed = Math.floor(dayIndex / 5)
  const calendarOffset = dayIndex + weeksPassed * 2
  const raw = START_DAY_OF_MONTH + calendarOffset
  const month = START_MONTH + Math.floor((raw - 1) / DAYS_IN_MONTH)
  const day = ((raw - 1) % DAYS_IN_MONTH) + 1
  return { day, month, weekday }
}

/** Календарных дней между двумя рабочими днями — по этому считается просрочка граждан. */
export function calendarDaysBetween(fromDayIndex: number, toDayIndex: number): number {
  const span = (i: number): number => i + Math.floor(i / 5) * 2
  return span(toDayIndex) - span(fromDayIndex)
}

export function minutesPerDay(): number {
  return CONTENT.balance.time.minutesPerDay
}

/** tick 0 = 09:00. Возвращает минуту суток. */
export function minuteOfDay(tick: number): number {
  return CONTENT.balance.time.dayStartMinute + tick
}

export function formatClock(tick: number): string {
  const m = minuteOfDay(tick)
  const h = Math.floor(m / 60) % 24
  const mm = m % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function hourOfDay(tick: number): number {
  return Math.floor(minuteOfDay(tick) / 60)
}

export function isOvertime(tick: number): boolean {
  return minuteOfDay(tick) >= CONTENT.balance.time.normalEndMinute
}

export function overtimeMinutes(tick: number): number {
  return Math.max(0, minuteOfDay(tick) - CONTENT.balance.time.normalEndMinute)
}

/** После этого момента день закрывается принудительно — дальше уже не работа. */
export function isHardEnd(tick: number): boolean {
  return minuteOfDay(tick) >= CONTENT.balance.time.hardEndMinute
}

export function weekdayName(weekday: number): string {
  const keys = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const
  const key = keys[Math.min(Math.max(weekday - 1, 0), 4)] as string
  const section = CONTENT.strings['dayStart'] as Record<string, string> | undefined
  return section?.[key] ?? key
}

/** Абсолютная минута кампании — для сроков ожидания визы поверх границ дня. */
export function absoluteMinute(dayIndex: number, tick: number): number {
  return dayIndex * CONTENT.balance.time.minutesPerDay * 3 + tick
}

/**
 * Абсолютная минута, когда истекут `minutes` рабочих минут согласующего. Он работает с 9 до 18:
 * что не успел сегодня — доделает утром. Отправленное в переработку ляжет к нему тоже утром.
 */
export function afterWorkMinutes(abs: number, minutes: number): number {
  const day = CONTENT.balance.time.minutesPerDay
  const span = day * 3
  let d = Math.floor(abs / span)
  let t = abs - d * span
  if (t >= day) { d += 1; t = 0 }
  let left = Math.max(0, minutes)
  while (t + left > day) { left -= day - t; d += 1; t = 0 }
  return d * span + t + left
}

/** Сколько рабочих минут осталось между двумя абсолютными. */
export function workMinutesBetween(from: number, to: number): number {
  const day = CONTENT.balance.time.minutesPerDay
  const span = day * 3
  const at = (abs: number): number => Math.floor(abs / span) * day + Math.min(day, abs % span)
  return Math.max(0, at(to) - at(from))
}
