import { CONTENT } from '../content-api'
import type {
  FiveWhysDef, HeijunkaDef, PokayokeDef, Sort5sDef, VsmDef,
} from '../content-api'
import type { MinuteCategory, MinuteRecord } from '../sim'
import { clamp01, lcsLength, round2 } from './shared'

/**
 * Логика мини-игр кампании: чистые функции «ввод игрока → счёт 0…1».
 * Экраны лежат рядом, в src/minigames/*.tsx, и только вызывают это.
 */

/* ─── 5S-спринт (день 4) ──────────────────────────────────────────── */

export type Zone = Sort5sDef['items'][number]['zone']

export function scoreSort(def: Sort5sDef, placed: Readonly<Record<string, Zone>>): {
  score: number
  correct: string[]
  wrong: { id: string; expected: Zone; got: Zone | null }[]
} {
  const correct: string[] = []
  const wrong: { id: string; expected: Zone; got: Zone | null }[] = []
  for (const item of def.items) {
    const got = placed[item.id] ?? null
    if (got === item.zone) correct.push(item.id)
    else wrong.push({ id: item.id, expected: item.zone, got })
  }
  return { score: round2(correct.length / def.items.length), correct, wrong }
}

/* ─── Наблюдение (день 3) ─────────────────────────────────────────── */

export type Episode = { id: string; from: number; minutes: number; category: MinuteCategory; detail: string }

/**
 * Эпизоды для разметки: склеенные отрезки одного занятия не короче порога.
 * Отбор — на разнообразие: по самому длинному отрезку каждой категории по кругу,
 * чтобы в наблюдении было что различать, а не восемь раз «поиск».
 */
export function buildEpisodes(minutes: readonly MinuteRecord[], opts: { count: number; minMinutes: number }): Episode[] {
  const runs: Episode[] = []
  for (const m of minutes) {
    const last = runs[runs.length - 1]
    if (last && last.category === m.category && last.detail === m.detail && last.from + last.minutes === m.tick) last.minutes += 1
    else runs.push({ id: `ep_${m.tick}`, from: m.tick, minutes: 1, category: m.category, detail: m.detail })
  }
  const long = runs.filter((r) => r.minutes >= opts.minMinutes)
  const byCat = new Map<MinuteCategory, Episode[]>()
  for (const r of long) byCat.set(r.category, [...(byCat.get(r.category) ?? []), r])
  const queues = [...byCat.values()]
    .map((list) => [...list].sort((a, b) => b.minutes - a.minutes || a.from - b.from))
    .sort((a, b) => b[0]!.minutes - a[0]!.minutes)

  const picked: Episode[] = []
  while (picked.length < opts.count && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift()
      if (next && picked.length < opts.count) picked.push(next)
    }
  }
  return picked.sort((a, b) => a.from - b.from)
}

export function scoreObservation(
  episodes: readonly Episode[],
  tags: Readonly<Record<string, MinuteCategory>>,
): { score: number; correct: number } {
  if (episodes.length === 0) return { score: 0, correct: 0 }
  const correct = episodes.filter((e) => tags[e.id] === e.category).length
  return { score: round2(correct / episodes.length), correct }
}

/* ─── Ящик хейдзунка (день 6) ─────────────────────────────────────── */

export type BoxEvaluation = {
  loads: number[]
  overload: number[]
  late: string[]
  unplaced: string[]
  evenness: number
  mix: number
  score: number
}

export function evaluateBox(def: HeijunkaDef, placement: Readonly<Record<string, number | null>>): BoxEvaluation {
  const n = def.days.length
  const loads = new Array<number>(n).fill(0)
  const types = Array.from({ length: n }, () => new Set<string>())
  const late: string[] = []
  const unplaced: string[] = []

  for (const card of def.cards) {
    const day = placement[card.id]
    if (day === null || day === undefined || day < 0 || day >= n) { unplaced.push(card.id); continue }
    loads[day]! += card.effort
    types[day]!.add(card.type)
    if (day > card.deadline) late.push(card.id)
  }

  const overload = loads.map((l) => Math.max(0, l - def.capacity))
  const placedShare = (def.cards.length - unplaced.length) / def.cards.length
  if (placedShare === 0) return { loads, overload, late, unplaced, evenness: 0, mix: 0, score: 0 }

  const onTime = 1 - late.length / def.cards.length
  const overloadRatio = clamp01(overload.reduce((a, b) => a + b, 0) / def.capacity)
  const evenness = clamp01(1 - (Math.max(...loads) - Math.min(...loads)) / def.capacity)
  const mix = types.filter((s) => s.size >= 2).length / n
  const w = def.weights
  const score = placedShare * (w.onTime * onTime + w.overload * (1 - overloadRatio) + w.evenness * evenness + w.mix * mix)
  return { loads, overload, late, unplaced, evenness: round2(evenness), mix: round2(mix), score: round2(score) }
}

/* ─── Карта потока (день 8) ───────────────────────────────────────── */

export type VsmStep = VsmDef['steps'][number]
export type ValueMark = VsmStep['value']

export type MapTotals = { processMinutes: number; waitDays: number; leadMinutes: number; pce: number }

/** Время протекания в рабочих минутах: дни ожидания × длина дня + сама работа. */
export function mapTotals(steps: readonly VsmStep[]): MapTotals {
  const processMinutes = steps.reduce((a, s) => a + s.processMinutes, 0)
  const waitDays = steps.reduce((a, s) => a + s.waitDays, 0)
  const leadMinutes = waitDays * CONTENT.balance.time.minutesPerDay + processMinutes
  return { processMinutes, waitDays, leadMinutes, pce: leadMinutes > 0 ? processMinutes / leadMinutes : 0 }
}

/** Будущее состояние: этапы, отмеченные игроком как потеря, из маршрута убраны. */
export function futureState(steps: readonly VsmStep[], marks: Readonly<Record<string, ValueMark | undefined>>): MapTotals {
  return mapTotals(steps.filter((s) => marks[s.id] !== 'waste'))
}

export function scoreVsm(
  def: { orderWeight: number; steps: readonly Pick<VsmStep, 'id' | 'value'>[] },
  order: readonly string[],
  marks: Readonly<Record<string, ValueMark | undefined>>,
): { score: number; order: number; classify: number } {
  const right = def.steps.map((s) => s.id)
  const orderScore = lcsLength(right, order) / right.length
  const classify = def.steps.filter((s) => marks[s.id] === s.value).length / def.steps.length
  const score = def.orderWeight * orderScore + (1 - def.orderWeight) * classify
  return { score: round2(score), order: round2(orderScore), classify: round2(classify) }
}

/* ─── Пять почему (день 10) ───────────────────────────────────────── */

export type WhyAttempt = { option: number; evidence: string | null }
export type WhyCheck = { ok: boolean; reason: 'ok' | 'answer' | 'noEvidence' | 'evidence' }

/** Ответ засчитывается, только если он верный и подкреплён своей уликой. */
export function checkWhy(def: FiveWhysDef, level: number, attempt: WhyAttempt): WhyCheck {
  const option = def.chain[level]?.options[attempt.option]
  if (!option || !option.correct) return { ok: false, reason: 'answer' }
  if (attempt.evidence === null) return { ok: false, reason: 'noEvidence' }
  if (attempt.evidence !== option.evidence) return { ok: false, reason: 'evidence' }
  return { ok: true, reason: 'ok' }
}

export function scoreInvestigation(
  def: FiveWhysDef,
  attempts: readonly (readonly WhyAttempt[])[],
  countermeasures: readonly number[],
): number {
  const chain = def.chain.map((_, level) => {
    const tries = attempts[level] ?? []
    const solved = tries.some((a) => checkWhy(def, level, a).ok)
    if (!solved) return 0
    return checkWhy(def, level, tries[0]!).ok ? 1 : def.retryCredit
  })
  const chainScore = chain.reduce((a, b) => a + b, 0) / def.chain.length
  const systemicTotal = def.countermeasures.filter((c) => c.systemic).length
  const picked = countermeasures.map((i) => def.countermeasures[i]).filter((c) => c !== undefined)
  const systemic = picked.filter((c) => c.systemic).length
  const blame = picked.length - systemic
  const cmScore = systemicTotal > 0 ? clamp01((systemic - blame) / systemicTotal) : 1
  return round2(def.chainWeight * chainScore + (1 - def.chainWeight) * cmScore)
}

/* ─── Мастерская пока-ёкэ (день 11) ───────────────────────────────── */

export type ErrorWeights = Readonly<Record<string, number>>

/** Доля закрытых ошибок с учётом их частоты: каждую закрывает лучший из выбранных уровней. */
export function pokayokeCoverage(def: PokayokeDef, chosen: readonly string[], weights: ErrorWeights): number {
  const devices = def.devices.filter((d) => chosen.includes(d.id))
  let covered = 0
  let total = 0
  for (const e of def.errors) {
    const w = weights[e.id] ?? e.weight
    total += w
    const best = Math.max(0, ...devices.filter((d) => d.fixes.includes(e.id)).map((d) => def.levelWeight[d.level]))
    covered += w * best
  }
  return total > 0 ? covered / total : 0
}

export function pokayokeCost(def: PokayokeDef, chosen: readonly string[]): number {
  return def.devices.filter((d) => chosen.includes(d.id)).reduce((a, d) => a + d.cost, 0)
}

/** Лучший набор в пределах бюджета — перебором: устройств меньше дюжины. */
export function bestPokayoke(def: PokayokeDef, weights: ErrorWeights): { coverage: number; set: string[] } {
  const ids = def.devices.map((d) => d.id)
  let best = { coverage: 0, set: [] as string[], cost: 0 }
  for (let mask = 1; mask < 1 << ids.length; mask++) {
    const set = ids.filter((_, i) => (mask & (1 << i)) !== 0)
    const cost = pokayokeCost(def, set)
    if (cost > def.budget) continue
    const coverage = pokayokeCoverage(def, set, weights)
    if (coverage > best.coverage + 1e-9 || (Math.abs(coverage - best.coverage) < 1e-9 && cost < best.cost)) {
      best = { coverage, set, cost }
    }
  }
  return { coverage: best.coverage, set: best.set }
}

export function scorePokayoke(def: PokayokeDef, chosen: readonly string[], weights: ErrorWeights): {
  score: number
  coverage: number
  best: number
  cost: number
  overBudget: boolean
} {
  const cost = pokayokeCost(def, chosen)
  const coverage = pokayokeCoverage(def, chosen, weights)
  const best = bestPokayoke(def, weights).coverage
  const overBudget = cost > def.budget
  const score = overBudget || best === 0 ? 0 : round2(Math.min(1, coverage / best))
  return { score, coverage: round2(coverage), best: round2(best), cost, overBudget }
}
