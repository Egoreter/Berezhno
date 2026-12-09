import { describe, expect, it } from 'vitest'
import { CONTENT } from '../../src/content-api'
import { lcsLength, seededOrder } from '../../src/minigames/shared'
import {
  scoreSort, buildEpisodes, scoreObservation, evaluateBox, scoreVsm, mapTotals, futureState,
  checkWhy, scoreInvestigation, pokayokeCoverage, pokayokeCost, bestPokayoke, scorePokayoke,
} from '../../src/minigames/logic'
import {
  buildDossier, strengthOf, startDefense, playCard, skipQuestion, defenseScore, outcomeOf,
  type DossierInput,
} from '../../src/minigames/defense'
import type { MinuteRecord } from '../../src/sim'

const MG = CONTENT.minigames

describe('общие инструменты', () => {
  it('наибольшая общая подпоследовательность', () => {
    expect(lcsLength(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'])).toBe(4)
    expect(lcsLength(['a', 'b', 'c', 'd'], ['b', 'a', 'c', 'd'])).toBe(3)
    expect(lcsLength(['a', 'b'], [])).toBe(0)
  })

  it('перемешивание детерминировано и не оставляет порядок нетронутым', () => {
    const a = seededOrder(10, 42)
    expect(a).toEqual(seededOrder(10, 42))
    expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(a).not.toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})

describe('5S-спринт', () => {
  it('всё по местам — 1; не разложенное считается ошибкой', () => {
    const all = Object.fromEntries(MG.sort5s.items.map((i) => [i.id, i.zone]))
    expect(scoreSort(MG.sort5s, all).score).toBe(1)
    const half = Object.fromEntries(MG.sort5s.items.slice(0, 7).map((i) => [i.id, i.zone]))
    const r = scoreSort(MG.sort5s, half)
    expect(r.score).toBeCloseTo(7 / MG.sort5s.items.length)
    expect(r.wrong.some((w) => w.got === null)).toBe(true)
  })
})

describe('наблюдение', () => {
  const rec = (tick: number, category: MinuteRecord['category'], detail: string): MinuteRecord =>
    ({ tick, category, detail, taskId: null, focusAt: 1, staminaAt: 1 })
  const day: MinuteRecord[] = [
    ...Array.from({ length: 10 }, (_, i) => rec(i, 'M6', 'search')),
    ...Array.from({ length: 20 }, (_, i) => rec(10 + i, 'value', 'compose')),
    ...Array.from({ length: 1 }, (_, i) => rec(30 + i, 'M2', 'interruption')),
    ...Array.from({ length: 6 }, (_, i) => rec(31 + i, 'M2', 'interruption')),
    ...Array.from({ length: 8 }, (_, i) => rec(37 + i, 'M4', 'reformat')),
    ...Array.from({ length: 12 }, (_, i) => rec(45 + i, 'value', 'readAppeal')),
  ]

  it('эпизоды — склеенные отрезки не короче порога, разных категорий, по времени', () => {
    const eps = buildEpisodes(day, { count: 4, minMinutes: 3 })
    expect(eps).toHaveLength(4)
    expect(new Set(eps.map((e) => e.category)).size).toBeGreaterThanOrEqual(3)
    expect(eps.map((e) => e.from)).toEqual([...eps.map((e) => e.from)].sort((a, b) => a - b))
    expect(eps.every((e) => e.minutes >= 3)).toBe(true)
  })

  it('счёт — доля верно названных', () => {
    const eps = buildEpisodes(day, { count: 4, minMinutes: 3 })
    const tags = Object.fromEntries(eps.map((e, i) => [e.id, i === 0 ? 'M8' as const : e.category]))
    expect(scoreObservation(eps, tags)).toEqual({ score: 0.75, correct: 3 })
  })
})

describe('ящик хейдзунка', () => {
  const def = MG.heijunka
  /** Раскладка по сроку: каждое дело — в свой последний день. Сроки соблюдены, но волна к пятнице. */
  const byDeadline = Object.fromEntries(def.cards.map((c) => [c.id, c.deadline]))
  /** Всё в понедельник — как просила Шумская. */
  const allMonday = Object.fromEntries(def.cards.map((c) => [c.id, 0]))

  it('не разложенное и просроченное снижают счёт', () => {
    const r = evaluateBox(def, {})
    expect(r.unplaced).toHaveLength(def.cards.length)
    expect(r.score).toBe(0)
    const late = evaluateBox(def, Object.fromEntries(def.cards.map((c) => [c.id, def.days.length - 1])))
    expect(late.late.length).toBeGreaterThan(0)
  })

  it('всё в понедельник — перегрузка; ровная раскладка лучше раскладки по сроку', () => {
    const mon = evaluateBox(def, allMonday)
    expect(mon.overload[0]).toBeGreaterThan(0)
    const greedy = levelGreedy()
    const lev = evaluateBox(def, greedy)
    expect(lev.late).toHaveLength(0)
    expect(lev.overload.every((x) => x === 0)).toBe(true)
    expect(lev.score).toBeGreaterThan(evaluateBox(def, byDeadline).score)
    expect(lev.score).toBeGreaterThan(mon.score)
    expect(lev.score).toBeGreaterThanOrEqual(0.75)
  })

  /** Жадно: по сроку, в наименее загруженный допустимый день. */
  function levelGreedy(): Record<string, number> {
    const loads = def.days.map(() => 0)
    const out: Record<string, number> = {}
    for (const c of [...def.cards].sort((a, b) => a.deadline - b.deadline || b.effort - a.effort)) {
      let best = 0
      for (let d = 0; d <= c.deadline; d++) if (loads[d]! < loads[best]!) best = d
      loads[best]! += c.effort
      out[c.id] = best
    }
    return out
  }
})

describe('карта потока', () => {
  const def = MG.vsm
  const right = def.steps.map((s) => s.id)
  const marks = Object.fromEntries(def.steps.map((s) => [s.id, s.value]))

  it('сумма работы и ожидания по делу Ковалёва: 220 минут на 19 дней', () => {
    const t = mapTotals(def.steps)
    expect(t.processMinutes).toBe(220)
    expect(t.waitDays).toBe(19)
    expect(t.pce).toBeLessThan(0.05)
  })

  it('будущее состояние без потерь короче', () => {
    const f = futureState(def.steps, marks)
    expect(f.waitDays).toBe(12)
    expect(f.processMinutes).toBe(205)
  })

  it('верный порядок и разметка — 1; перестановка соседей стоит немного', () => {
    expect(scoreVsm(def, right, marks).score).toBe(1)
    const swapped = [right[1]!, right[0]!, ...right.slice(2)]
    const r = scoreVsm(def, swapped, marks)
    expect(r.order).toBeCloseTo(0.9)
    expect(r.score).toBeLessThan(1)
    expect(scoreVsm(def, right, {}).classify).toBe(0)
  })
})

describe('пять почему', () => {
  const def = MG.fivewhys

  it('верный ответ без улики не засчитывается, с чужой уликой — тоже', () => {
    const level = def.chain[0]!
    const ok = level.options.findIndex((o) => o.correct)
    expect(checkWhy(def, 0, { option: ok, evidence: level.options[ok]!.evidence }).ok).toBe(true)
    expect(checkWhy(def, 0, { option: ok, evidence: null }).reason).toBe('noEvidence')
    expect(checkWhy(def, 0, { option: ok, evidence: 'e_mood' }).reason).toBe('evidence')
    const wrong = level.options.findIndex((o) => !o.correct)
    expect(checkWhy(def, 0, { option: wrong, evidence: null }).reason).toBe('answer')
  })

  it('с первой попытки и с системными мерами — 1; с ошибками — меньше', () => {
    const perfect = def.chain.map((l) => {
      const i = l.options.findIndex((o) => o.correct)
      return [{ option: i, evidence: l.options[i]!.evidence }]
    })
    const systemic = def.countermeasures.map((c, i) => (c.systemic ? i : -1)).filter((i) => i >= 0)
    expect(scoreInvestigation(def, perfect, systemic)).toBe(1)
    const shaky = perfect.map((a, k) => (k === 0 ? [{ option: 0, evidence: null }, ...a] : a))
    expect(scoreInvestigation(def, shaky, systemic)).toBeLessThan(1)
    expect(scoreInvestigation(def, perfect, [0])).toBeLessThan(1)
  })
})

describe('мастерская пока-ёкэ', () => {
  const def = MG.pokayoke
  const flat = Object.fromEntries(def.errors.map((e) => [e.id, 1]))

  it('плакат почти ничего не закрывает; предотвращение сильнее обнаружения', () => {
    expect(pokayokeCoverage(def, ['d_poster'], flat)).toBeLessThan(0.05)
    const prevent = pokayokeCoverage(def, ['d_date'], flat)
    const detect = pokayokeCoverage(def, ['d_phrase'], flat)
    expect(prevent).toBeGreaterThan(detect)
  })

  it('стоимость и лучший набор в пределах бюджета', () => {
    expect(pokayokeCost(def, ['d_addr', 'd_date'])).toBe(5)
    const best = bestPokayoke(def, flat)
    expect(pokayokeCost(def, best.set)).toBeLessThanOrEqual(def.budget)
    expect(scorePokayoke(def, best.set, flat).score).toBe(1)
    expect(scorePokayoke(def, ['d_double', 'd_checklist', 'd_route'], flat).overBudget).toBe(false)
    expect(scorePokayoke(def, def.devices.map((d) => d.id), flat).overBudget).toBe(true)
  })

  it('частые ошибки весят больше: лучший набор меняется вместе со статистикой', () => {
    const datey = { ...flat, wrongDate: 10 }
    expect(bestPokayoke(def, datey).set).toContain('d_date')
  })
})

describe('защита проекта', () => {
  const def = MG.defense
  const strong: DossierInput = {
    vaFirst: 0.2, vaBest: 0.45, leadFirst: 10, leadLast: 4, reworksFirst: 6, reworksLast: 0,
    overdueFirst: 8, overdueLast: 1, stopwatchDone: true,
    scores: { observation: 1, vsm: 1, fivewhys: 1, pokayoke: 1, dept: 1 },
    relieved: 3, standards: 4, kaizen: 9, inTime: 30, thanks: 6,
  }
  const weak: DossierInput = {
    vaFirst: 0.25, vaBest: 0.26, leadFirst: 0, leadLast: 0, reworksFirst: 0, reworksLast: 2,
    overdueFirst: 3, overdueLast: 5, stopwatchDone: false, scores: {},
    relieved: 0, standards: 0, kaizen: 0, inTime: 1, thanks: 0,
  }

  it('сила карточки — 1…5 по порогам из контента', () => {
    expect(strengthOf(0, [3, 6, 10, 15])).toBe(1)
    expect(strengthOf(6, [3, 6, 10, 15])).toBe(3)
    expect(strengthOf(99, [3, 6, 10, 15])).toBe(5)
    const d = buildDossier(def, strong)
    expect(d['va']!.strength).toBe(5)
    expect(buildDossier(def, weak)['va']!.strength).toBe(1)
  })

  it('сильное досье пробивает все вопросы и даёт стандарт', () => {
    const dossier = buildDossier(def, strong)
    let st = startDefense(def)
    const used = new Set<string>()
    while (!st.over) {
      const q = def.questions[st.qIndex]!
      const card = def.cards.find((c) => q.accepts.includes(c.metric) && !used.has(c.id) && dossier[c.metric]!.strength >= q.armor)
        ?? def.cards.find((c) => !used.has(c.id))!
      used.add(card.id)
      st = playCard(def, dossier, st, card.id).state
    }
    expect(defenseScore(def, st)).toBeGreaterThanOrEqual(0.75)
    expect(outcomeOf(def, st)).toBe('standard')
  })

  it('чужая карточка и пропуск стоят доверия; доверие кончилось — защита окончена', () => {
    const dossier = buildDossier(def, weak)
    let st = startDefense(def)
    const q0 = def.questions[0]!
    const off = def.cards.find((c) => !q0.accepts.includes(c.metric))!
    const r = playCard(def, dossier, st, off.id)
    expect(r.result).toBe('miss')
    expect(r.state.trust).toBe(def.trust - 1)
    expect(r.state.qIndex).toBe(0)
    st = r.state
    while (!st.over) st = skipQuestion(def, st)
    expect(st.trust).toBe(0)
    expect(outcomeOf(def, st)).toBe('reject')
    // Одна карточка — один раз.
    expect(playCard(def, dossier, r.state, off.id).result).toBe('used')
  })
})
