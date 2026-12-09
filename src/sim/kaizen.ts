import { CONTENT, type KaizenNodeDef } from '../content-api'
import type { SimState } from './types'
import { applyOrderDelta } from './order'
import { NEUTRAL_SHAPING, type FlowShaping } from './flow'

/**
 * ТЗ §9. Дерево кайдзена. Эффекты узлов собираются в один набор множителей,
 * который читает всё остальное ядро. Ни одного числа здесь — всё из content/.
 */

export type Modifiers = {
  /** target → произведение множителей. Отсутствие ключа = 1. */
  multipliers: Readonly<Record<string, number>>
  /** target → прибавка в минутах (проверочный лист стоит +1 мин). */
  addMinutes: Readonly<Record<string, number>>
  errorDelta: number
  shaping: FlowShaping
  unlocks: ReadonlySet<string>
  wipLimit: number | null
  batchDiscount: number | null
  leadTimePenalty: number
  delegateShare: number
  repeatAppealScale: number
  phoneInterruptScale: number
  routeStepsRemoved: number
  internalDeadlineBuffer: number
  kpPassiveIncome: number
  bottleneckRelief: number
  wipDecay: number
}

export const NEUTRAL_MODIFIERS: Modifiers = {
  multipliers: {},
  addMinutes: {},
  errorDelta: 0,
  shaping: NEUTRAL_SHAPING,
  unlocks: new Set<string>(),
  wipLimit: null,
  batchDiscount: null,
  leadTimePenalty: 1,
  delegateShare: 0,
  repeatAppealScale: 1,
  phoneInterruptScale: 1,
  routeStepsRemoved: 0,
  internalDeadlineBuffer: 0,
  kpPassiveIncome: 0,
  bottleneckRelief: 0,
  wipDecay: 0,
}

const cache = new Map<string, Modifiers>()

/** Собрать модификаторы из списка купленных узлов. Чистая функция от owned. */
export function deriveModifiers(owned: readonly string[], activeTraps: readonly string[] = []): Modifiers {
  const key = `${[...owned].sort().join(',')}|${[...activeTraps].sort().join(',')}`
  const hit = cache.get(key)
  if (hit) return hit

  const multipliers: Record<string, number> = {}
  const addMinutes: Record<string, number> = {}
  const unlocks = new Set<string>()
  const m: Modifiers = {
    ...NEUTRAL_MODIFIERS,
    multipliers,
    addMinutes,
    unlocks,
    shaping: { ...NEUTRAL_SHAPING },
  }

  const applyEffect = (e: KaizenNodeDef['effects'][number]): void => {
    switch (e.type) {
      case 'multiplier':
        multipliers[e.target] = (multipliers[e.target] ?? 1) * e.value
        break
      case 'addMinutes':
        addMinutes[e.target] = (addMinutes[e.target] ?? 0) + e.value
        break
      case 'errorDelta':
        m.errorDelta += e.value
        break
      case 'unlock':
        unlocks.add(e.what)
        break
      case 'flowShaping':
        switch (e.param) {
          case 'lambdaScale': m.shaping.lambdaScale *= e.value; break
          case 'kDayFlatten': m.shaping.kDayFlatten = Math.max(m.shaping.kDayFlatten, e.value); break
          case 'kHourFlatten': m.shaping.kHourFlatten = Math.max(m.shaping.kHourFlatten, e.value); break
          case 'wipLimit': m.wipLimit = e.value; break
          case 'batchDiscount': m.batchDiscount = e.value; break
          case 'leadTimePenalty': m.leadTimePenalty *= e.value; break
          case 'delegateShare': m.delegateShare += e.value; break
          case 'repeatAppealScale': m.repeatAppealScale *= e.value; break
          case 'phoneInterruptScale': m.phoneInterruptScale *= e.value; break
          case 'routeSteps': m.routeStepsRemoved += Math.abs(e.value); break
          case 'internalDeadlineBuffer': m.internalDeadlineBuffer += e.value; break
          case 'kpPassiveIncome': m.kpPassiveIncome += e.value; break
          case 'bottleneckRelief': m.bottleneckRelief += e.value; break
          case 'wipDecay': m.wipDecay += e.value; break
          default: break
        }
        break
      // orderDelta / colleagueDelta / departmentOrderDelta применяются разово при покупке
      default:
        break
    }
  }

  for (const id of owned) {
    const node = CONTENT.kaizenById.get(id)
    if (!node) continue
    for (const e of node.effects) applyEffect(e)
    // Ловушка срабатывает только когда её условие выполнено (ТЗ §9.4). Игра не предупреждает.
    if (node.trap && activeTraps.includes(id)) applyEffect(node.trap.effect)
  }

  const frozen: Modifiers = { ...m, multipliers, addMinutes, unlocks }
  cache.set(key, frozen)
  return frozen
}

export function mult(mods: Modifiers, target: string): number {
  return mods.multipliers[target] ?? 1
}
export function extraMinutes(mods: Modifiers, target: string): number {
  return mods.addMinutes[target] ?? 0
}

/** Узел показывается в дереве, только когда его глава наступила (ТЗ §9.5). */
const chapterOfNode = new Map<string, number>()
CONTENT.campaign.chapters.forEach((ch, i) => {
  for (const id of ch.kaizenNodesAvailable ?? []) {
    if (!chapterOfNode.has(id)) chapterOfNode.set(id, i)
  }
})

export type BuyCheck =
  | { ok: true }
  | { ok: false; reason: 'unknown' | 'owned' | 'chapter' | 'requires' | 'trust' | 'cost' }

export function canBuy(state: SimState, nodeId: string): BuyCheck {
  const node = CONTENT.kaizenById.get(nodeId)
  if (!node) return { ok: false, reason: 'unknown' }
  if (state.kaizen.owned.includes(nodeId)) return { ok: false, reason: 'owned' }

  const gate = chapterOfNode.get(nodeId)
  if (gate !== undefined && state.chapterIndex < gate) return { ok: false, reason: 'chapter' }

  for (const r of node.requires) {
    if (!state.kaizen.owned.includes(r)) return { ok: false, reason: 'requires' }
  }
  if (node.requiresTrust) {
    const c = state.colleagues.find((x) => x.id === node.requiresTrust!.colleagueId)
    if (!c || c.trust < node.requiresTrust.min) return { ok: false, reason: 'trust' }
  }
  if (state.kaizen.kp < node.costKP || state.kaizen.influence < node.costInfluence) {
    return { ok: false, reason: 'cost' }
  }
  return { ok: true }
}

/** Покупка. Разовые эффекты применяются сразу, множители — через deriveModifiers. */
export function buy(state: SimState, nodeId: string): SimState {
  const check = canBuy(state, nodeId)
  if (!check.ok) return state
  const node = CONTENT.kaizenById.get(nodeId)
  if (!node) return state
  return applyNode(state, node, node.costKP, node.costInfluence)
}

/**
 * Награда мини-игры: узел открывается бесплатно, без проверки главы и предпосылок.
 * Навык освоен на практике — значит, улучшение уже внедрено.
 */
export function grant(state: SimState, nodeId: string): SimState {
  const node = CONTENT.kaizenById.get(nodeId)
  if (!node || state.kaizen.owned.includes(nodeId)) return state
  return applyNode(state, node, 0, 0)
}

function applyNode(state: SimState, node: KaizenNodeDef, costKP: number, costInfluence: number): SimState {
  const nodeId = node.id
  let order = state.order
  let colleagues = state.colleagues
  const unlocks = [...state.kaizen.unlocks]

  for (const e of node.effects) {
    if (e.type === 'orderDelta') order = applyOrderDelta(order, e.key, e.value)
    if (e.type === 'unlock') unlocks.push(e.what)
    if (e.type === 'colleagueDelta') {
      colleagues = colleagues.map((c) =>
        c.id === e.colleagueId && e.key === 'competence'
          ? { ...c, competence: Math.min(1, c.competence + e.value) }
          : c,
      )
    }
    if (e.type === 'departmentOrderDelta') {
      const k = e.key as keyof typeof order
      colleagues = colleagues.map((c) => ({
        ...c,
        order: { ...c.order, [k]: Math.min(1, c.order[k] + e.value) },
      }))
    }
  }

  return {
    ...state,
    order,
    colleagues,
    kaizen: {
      kp: state.kaizen.kp - costKP,
      influence: state.kaizen.influence - costInfluence,
      owned: [...state.kaizen.owned, nodeId],
      unlocks,
      standards: node.isStandard ? [...state.kaizen.standards, nodeId] : state.kaizen.standards,
    },
  }
}

/** Ловушки, чьи условия выполнены прямо сейчас. Игроку не сообщается (ТЗ §9.4). */
export function activeTraps(state: SimState): string[] {
  const wip = state.tasks.filter((t) => t.status === 'inWork' || t.status === 'waiting').length
  const hasSop = state.kaizen.owned.includes('b6_sop')
  const out: string[] = []
  for (const id of state.kaizen.owned) {
    const node = CONTENT.kaizenById.get(id)
    if (!node?.trap) continue
    switch (node.trap.condition) {
      case 'always': out.push(id); break
      case 'wipAbove': if (wip > node.trap.threshold) out.push(id); break
      case 'delegateWithoutSop': if (!hasSop) out.push(id); break
      default: break
    }
  }
  return out
}

export function modifiersOf(state: SimState): Modifiers {
  return deriveModifiers(state.kaizen.owned, activeTraps(state))
}
