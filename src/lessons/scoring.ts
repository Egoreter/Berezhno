import type { Practice } from '../content-api'
import { lcsLength, seededOrder, round2 } from '../minigames/shared'

/**
 * Проверка практики урока. Четыре вида: выбор, сортировка, порядок, расчёт.
 * Счёт 0…1; зачёт — порог из content/progression.json.
 */

export type PracticeAnswer =
  | { type: 'choose'; picks: readonly (number | null)[] }
  | { type: 'sort'; picks: readonly (string | null)[] }
  /** Индексы шагов (из content) в том порядке, в каком их расставил игрок. */
  | { type: 'order'; order: readonly number[] }
  | { type: 'calc'; values: readonly (number | null)[] }

export type PracticeResult = { score: number; correct: boolean[] }

export function scorePractice(p: Practice, a: PracticeAnswer): PracticeResult {
  if (p.type === 'choose' && a.type === 'choose') {
    const correct = p.items.map((it, i) => a.picks[i] === it.answer)
    return finish(correct)
  }
  if (p.type === 'sort' && a.type === 'sort') {
    const correct = p.items.map((it, i) => a.picks[i] === it.bucket)
    return finish(correct)
  }
  if (p.type === 'calc' && a.type === 'calc') {
    const correct = p.items.map((it, i) => {
      const v = a.values[i]
      return v !== null && v !== undefined && Number.isFinite(v) && Math.abs(v - it.answer) <= it.tolerance
    })
    return finish(correct)
  }
  if (p.type === 'order' && a.type === 'order') {
    const right = p.steps.map((_, i) => i)
    const correct = right.map((v, i) => a.order[i] === v)
    return { score: round2(lcsLength(right, a.order) / right.length), correct }
  }
  return { score: 0, correct: [] }
}

function finish(correct: boolean[]): PracticeResult {
  if (correct.length === 0) return { score: 0, correct }
  return { score: round2(correct.filter(Boolean).length / correct.length), correct }
}

/** С чего начинается упражнение «порядок»: перемешано, одинаково для всех игроков этого дня. */
export function initialOrder(n: number, dayNumber: number): number[] {
  return seededOrder(n, 1000 + dayNumber)
}
