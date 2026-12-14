import { CONTENT, dayAt, type MinigameId } from '../content-api'
import { applyOrderDelta } from './order'
import type { SimState, Task } from './types'

function morningOf(s: SimState, id: MinigameId): boolean {
  return !s.dayOver && s.tick === 0 && dayAt(s.dayIndex)?.mechanics.morning === id
}

export function installDevices(s: SimState, ids: string[]): SimState {
  if (!morningOf(s, 'pokayoke') || s.devices !== undefined || !Array.isArray(ids) || !ids.length) return s
  const { devices, budget } = CONTENT.minigames.pokayoke
  const selected = devices.filter((d) => ids.includes(d.id))
  // Неизвестный или повторный id делает недействительной всю заявку.
  if (selected.length !== ids.length || selected.reduce((sum, d) => sum + d.cost, 0) > budget) return s
  return { ...s, devices: [...ids] }
}

/** Каждая правильно разложенная вещь — сортировка (S1) и своё место (S2).
 * Узел «Структура папок» за прохождение по-прежнему выдаёт кампания в итогах. */
export function sortDesk(s: SimState, score: number): SimState {
  if (!morningOf(s, 'sort5s') || s.deskScore !== undefined || !Number.isFinite(score) || score < 0 || score > 1) return s
  const correct = Math.round(score * CONTENT.minigames.sort5s.items.length)
  const tidy = CONTENT.balance.order.tidy
  const sorted = applyOrderDelta(s.order, 's1', correct * tidy.moveIntoStructureS1)
  return { ...s, deskScore: score, order: applyOrderDelta(sorted, 's2', correct * tidy.renameToStandardS2) }
}

const box = CONTENT.minigames.heijunka

export function planWeek(s: SimState, placement: Record<string, number>): SimState {
  if (!morningOf(s, 'heijunka') || s.weekPlan !== undefined) return s
  if (!placement || typeof placement !== 'object' || Array.isArray(placement)) return s
  if (Object.keys(placement).length !== box.cards.length) return s
  for (const { id } of box.cards) {
    const slot = placement[id]
    if (!Object.hasOwn(placement, id) || slot === undefined || !Number.isInteger(slot) || slot < 0 || slot >= box.days.length) return s
  }
  return { ...s, weekPlan: { ...placement }, weekWave: { start: s.dayIndex, nextCard: 0, held: [] } }
}

/** Карточки по порядку привязываются к первым реальным входящим недели, не к
 * дополнительной генерации. Позднее своего слота дело попадает на стол сразу. */
export function deliverIncoming(s: SimState, task: Task): SimState {
  const wave = s.weekWave
  const card = wave && box.cards[wave.nextCard]
  if (wave && card && s.weekPlan) {
    const slot = s.weekPlan[card.id]!
    const nextCard = wave.nextCard + 1
    if (wave.start + slot > s.dayIndex) {
      return { ...s, weekWave: { ...wave, nextCard, held: [...wave.held, { slot, task }] } }
    }
    s = { ...s, weekWave: { ...wave, nextCard } }
  }
  return { ...s, tasks: [...s.tasks, task], arrivedToday: s.arrivedToday + 1 }
}

/** Переносится только выдача. Срок и время ожидания идут с исходной регистрации. */
export function releasePlanned(s: SimState): SimState {
  const wave = s.weekWave
  if (!wave) return s
  const today = s.dayIndex - wave.start
  const due = wave.held.filter((entry) => entry.slot <= today).map((entry) => entry.task)
  const held = wave.held.filter((entry) => entry.slot > today)
  return {
    ...s,
    weekWave: today >= box.days.length - 1 ? undefined : { ...wave, held },
    tasks: due.length ? [...s.tasks, ...due].sort((a, b) => a.inNumber - b.inNumber) : s.tasks,
    arrivedToday: s.arrivedToday + due.length,
  }
}
