import { CONTENT } from '../content-api'
import type { OrderKey, OrderState, SimState } from './types'

/**
 * ТЗ §7.4. Порядок — не одно число, а пять.
 * S_эфф[i] = S[i] × (0.55 + 0.45 × S5)
 * Идеальный порядок при нулевой дисциплине работает чуть лучше, чем наполовину.
 */

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

export function startingOrder(): OrderState {
  const s = CONTENT.balance.order.start
  return { s1: s.s1, s2: s.s2, s3: s.s3, s4: s.s4, s5: s.s5 }
}

/** Множитель дисциплины. Общий для S1–S4. */
export function disciplineFactor(s5: number): number {
  const { effBase, effSlope } = CONTENT.balance.order
  return effBase + effSlope * clamp01(s5)
}

export function effective(order: OrderState, key: Exclude<OrderKey, 's5'>): number {
  return clamp01(order[key]) * disciplineFactor(order.s5)
}

export function effectiveAll(order: OrderState): Omit<OrderState, 's5'> & { s5: number } {
  return {
    s1: effective(order, 's1'),
    s2: effective(order, 's2'),
    s3: effective(order, 's3'),
    s4: effective(order, 's4'),
    s5: clamp01(order.s5),
  }
}

export function applyOrderDelta(order: OrderState, key: OrderKey, value: number): OrderState {
  return { ...order, [key]: clamp01(order[key] + value) }
}

/** Действие по установленному стандарту. */
export function followStandard(state: SimState): SimState {
  const d = CONTENT.balance.order.s5.perStandardFollowed
  return {
    ...state,
    order: applyOrderDelta(state.order, 's5', d),
    standardsFollowed: state.standardsFollowed + 1,
  }
}

/** Действие, нарушающее стандарт, который игрок сам ввёл. Вдвое дороже соблюдения. */
export function violateStandard(state: SimState): SimState {
  const d = CONTENT.balance.order.s5.perStandardViolated
  return {
    ...state,
    order: applyOrderDelta(state.order, 's5', d),
    standardsViolated: state.standardsViolated + 1,
  }
}

/** Естественная эрозия за день без применения (ТЗ §7.4). */
export function erodeOvernight(order: OrderState, appliedToday: boolean): OrderState {
  if (appliedToday) return order
  return applyOrderDelta(order, 's5', CONTENT.balance.order.s5.dailyErosion)
}

/**
 * Столп 2: беспорядок создаёт сам игрок.
 * Сохранение с именем по умолчанию, файл мимо структуры, мёртвый файл — каждое роняет свою S.
 */
export function entropyFromSave(
  order: OrderState,
  opts: { defaultName: boolean; intoStructure: boolean },
): OrderState {
  const e = CONTENT.balance.order.entropy
  let next = order
  if (opts.defaultName) next = applyOrderDelta(next, 's2', e.defaultNamePenaltyS2)
  if (!opts.intoStructure) next = applyOrderDelta(next, 's1', e.unsortedFilePenaltyS1)
  return next
}

export function entropyFromStaleFile(order: OrderState): OrderState {
  return applyOrderDelta(order, 's3', CONTENT.balance.order.entropy.staleFilePenaltyS3)
}

/** Одно число для арта кабинета (ТЗ §14.4). Не показывается игроку как метрика. */
export function visibleTidiness(order: OrderState): number {
  const e = effectiveAll(order)
  return (e.s1 + e.s2 + e.s3 + e.s4) / 4
}
