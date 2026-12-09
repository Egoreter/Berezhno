import { CONTENT } from '../content-api'
import type { InterruptionKind, OrderState } from './types'
import { effective } from './order'
import { band } from './fatigue'

/**
 * ТЗ §7.5. Фокус. Стоит не само прерывание, а возвращение в задачу.
 */

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

export function morningFocus(stamina: number): number {
  return clamp01(CONTENT.balance.focus.morningReset * stamina)
}

export function interruptionCost(kind: InterruptionKind): number {
  const c = CONTENT.balance.focus.interruptionCost[kind]
  return c ?? 0
}

export function isIgnorable(kind: InterruptionKind): boolean {
  return CONTENT.balance.focus.ignorable[kind] ?? false
}

/** Прерывание бьёт по фокусу; при низкой выносливости — вдвое сильнее (ТЗ §7.3). */
export function applyInterruption(focus: number, kind: InterruptionKind, stamina: number): number {
  return clamp01(focus - interruptionCost(kind) * band(stamina).focusDrainFactor)
}

/**
 * Штраф возврата: t_реориентации = T_сложность × (1.8 − 0.9 × S2) × (2 − F).
 * Возвращается в минутах и классифицируется как M6.
 */
export function reorientationMinutes(
  taskComplexityMinutes: number,
  order: OrderState,
  focus: number,
): number {
  const r = CONTENT.balance.focus.reorientation
  const s2 = effective(order, 's2')
  const raw = taskComplexityMinutes * (r.intercept - r.s2Slope * s2) * (2 - clamp01(focus))
  return Math.max(0, raw)
}

/** Непрерывная работа над одной задачей восстанавливает фокус, потолок — 1.0 × E. */
export function regen(focus: number, minutes: number, stamina: number): number {
  const ceiling = clamp01(stamina)
  const next = focus + CONTENT.balance.focus.regenPerMinute * minutes
  return Math.min(ceiling, clamp01(next))
}

/** M_фокус = 1 + 0.6 × (1 − F) (ТЗ §16.1). */
export function focusMultiplier(focus: number): number {
  const m = CONTENT.balance.actionMultipliers.focus
  const raw = m.intercept + m.slope * (1 - clamp01(focus))
  return Math.min(m.max, Math.max(m.min, raw))
}

/** Состояние потока (ТЗ §7.5 [ГЛУБИНА]). */
export function flowThreshold(): number {
  return CONTENT.balance.focus.flowState.threshold
}
export function flowMinutesRequired(): number {
  return CONTENT.balance.focus.flowState.minutesRequired
}
export function flowMultiplier(): number {
  return CONTENT.balance.focus.flowState.actionMultiplier
}
