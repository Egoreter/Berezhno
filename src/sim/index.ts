import type { Difficulty, PlayerInput, SimState } from './types'
import { applyInput } from './actions'
import { createInitialState } from './day'
import { myWip } from './workflow'

export * from './types'
export * from './time'
export * as Order from './order'
export * as Focus from './focus'
export * as Fatigue from './fatigue'
export * as Flow from './flow'
export * as Tasks from './tasks'
export * as Metrics from './metrics'
export * as Kaizen from './kaizen'
export { modifiersOf } from './kaizen'
export { createInitialState, endDay, startNextDay, type InitOptions } from './day'
export { availableTemplates, myWip, templateAvailableFor } from './workflow'
export { relieveDue } from './actions'

/**
 * tick(state, null)  — одна игровая минута простоя.
 * tick(state, input) — действие игрока; стоимость действия проживается миром поминутно.
 */
export function tick(state: SimState, input: PlayerInput | null): SimState {
  if (input === null) return state.dayOver ? state : applyInput(state, { t: 'wait', minutes: 1 })
  const next = applyInput(state, input)
  if (input.t === 'startNextDay') return next
  const w = myWip(next)
  return w > next.maxWipToday ? { ...next, maxWipToday: w } : next
}

/** Перепроигрывание записи: seed + лог ввода = идентичное прохождение (ТЗ §17.4). */
export function replay(seed: number, inputs: readonly PlayerInput[], difficulty?: Difficulty): SimState {
  let s = createInitialState({ seed, difficulty: difficulty ?? 'standard' })
  for (const input of inputs) s = tick(s, input)
  return s
}
