import { CONTENT } from '../content-api'

/**
 * ТЗ §7.3. Мури — перегрузка. Выносливость копится между днями.
 * Требование: полоски усталости в интерфейсе нет. Совсем.
 */

export type FatigueBand = {
  min: number
  actionMultiplier: number
  errorDelta: number
  focusDrainFactor: number
  dim: number
  blur: number
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

export function startingStamina(): number {
  return CONTENT.balance.fatigue.start
}

/** Полосы отсортированы по убыванию min — берём первую подходящую. */
export function band(stamina: number): FatigueBand {
  const bands = CONTENT.balance.fatigue.bands
  for (const b of bands) if (stamina >= b.min) return b
  return bands[bands.length - 1] as FatigueBand
}

export type DayDrainInput = {
  overtimeMinutes: number
  interruptions: number
  wipAtEnd: number
  closedWithCitizenOverdue: boolean
  overtimeScale: number
}

/** Расход за день (ТЗ §7.3). */
export function drainForDay(stamina: number, i: DayDrainInput): number {
  const d = CONTENT.balance.fatigue.drain
  let e = stamina
  e -= d.perOvertimeHour * (i.overtimeMinutes / 60) * i.overtimeScale
  e -= d.perTenInterruptions * (i.interruptions / 10)
  if (i.wipAtEnd > d.wipOverThreshold.threshold) e -= d.wipOverThreshold.cost
  if (i.closedWithCitizenOverdue) e -= d.citizenOverdueClosing
  return clamp01(e)
}

/** Восстановление за ночь. leaveMinute — абсолютная минута суток ухода. */
export function recoverOvernight(stamina: number, leaveMinuteOfDay: number): number {
  const r = CONTENT.balance.fatigue.recovery
  const gain = leaveMinuteOfDay < 18 * 60 ? r.before18 : leaveMinuteOfDay < 19 * 60 + 30 ? r.before1930 : r.later
  return clamp01(stamina + gain)
}

/** Выходные. Штраф, если пятница закончилась совсем плохо. */
export function recoverWeekend(stamina: number): number {
  const r = CONTENT.balance.fatigue.recovery
  const gain = stamina < r.weekendPenaltyIfFridayBelow ? r.weekend * r.weekendPenaltyFactor : r.weekend
  return clamp01(stamina + gain)
}

/** M_усталость = 1 + 0.5 × (1 − E)^1.5, с потолком из balance.json (ТЗ §16.1). */
export function fatigueMultiplier(stamina: number): number {
  const m = CONTENT.balance.actionMultipliers.fatigue
  const raw = m.intercept + m.slope * Math.pow(1 - clamp01(stamina), m.exponent)
  return Math.min(m.max, Math.max(m.min, raw))
}
