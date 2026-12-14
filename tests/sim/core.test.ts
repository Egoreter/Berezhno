import { describe, expect, it } from 'vitest'
import { CONTENT } from '../../src/content-api'
import {
  createInitialState, replay, tick, startNextDay,
  Flow, Focus, Fatigue, Kaizen, Order, Tasks, Metrics,
  type SimState,
} from '../../src/sim'
import { makeRng, seedStream } from '../../src/sim/rng'
import { playDays, replayLog } from './bots'

/** Одинаковая дневная работа при любом наборе узлов — для замеров баланса. */
function workloadMinutes(owned: string[], seeds: number[] = [3, 11, 19]): number {
  let total = 0
  for (const seed of seeds) {
    let s = createInitialState({ seed, chapterIndex: 5 })
    s = { ...s, kaizen: { ...s.kaizen, kp: 9999, influence: 9999 } }
    for (const id of owned) s = tick(s, { t: 'buyKaizen', nodeId: id })
    const start = s.tick
    for (const t0 of s.tasks.slice(0, 6)) {
      const kind = CONTENT.docKindById.get(t0.docKindId)!
      s = tick(s, { t: 'openTask', taskId: t0.id })
      s = tick(s, { t: 'takeToWork', taskId: t0.id })
      if (kind.legalBasis) s = tick(s, { t: 'findBasis', taskId: t0.id, regulationId: kind.legalBasis, clause: '1.1' })
      const tpl = s.kaizen.unlocks.includes('template.basic') ? kind.templateId ?? null : null
      s = tick(s, { t: 'compose', taskId: t0.id, templateId: tpl })
      s = tick(s, { t: 'checkProps', taskId: t0.id })
      s = tick(s, { t: 'register', taskId: t0.id })
      s = tick(s, { t: 'signAndSend', taskId: t0.id })
    }
    total += s.tick - start
  }
  return total
}

/* ─── Контент (ТЗ §17.2) ─────────────────────────────────────────── */

describe('content', () => {
  it('загружается и проходит Zod-схемы', () => {
    expect(CONTENT.balance.time.minutesPerDay).toBe(480)
    expect(CONTENT.strings['locale']).toBe('ru')
  })

  it('дерево кайдзена — 42 узла в четырёх ветках (ТЗ §9.3)', () => {
    expect(CONTENT.kaizenNodes).toHaveLength(42)
    const counts = { workplace: 0, process: 0, people: 0, system: 0 }
    for (const n of CONTENT.kaizenNodes) counts[n.branch] += 1
    expect(counts).toEqual({ workplace: 12, process: 12, people: 10, system: 8 })
  })

  it('KP нельзя потратить на людей, ВЛ — на свой стол (ТЗ §9.1)', () => {
    for (const n of CONTENT.kaizenNodes) {
      if (n.branch === 'workplace') expect(n.costInfluence).toBe(0)
      if (n.branch === 'people' || n.branch === 'system') expect(n.costKP).toBe(0)
    }
  })

  it('три узла — ловушки (ТЗ §9.4)', () => {
    const traps = CONTENT.kaizenNodes.filter((n) => n.trap)
    expect(traps.map((n) => n.id).sort()).toEqual(['a8_kanban', 'b10_batching', 'c6_delegate'])
  })

  it('у каждого вида документа есть ровно три возвратных реквизита (ТЗ §12.2)', () => {
    for (const k of CONTENT.docKinds) expect(k.requiredProps.length).toBe(3)
  })
})

/* ─── Детерминизм (ТЗ §17.4) ─────────────────────────────────────── */

describe('детерминизм', () => {
  it('один seed даёт одну и ту же последовательность', () => {
    const a = makeRng(seedStream(12345, 'flow'))
    const b = makeRng(seedStream(12345, 'flow'))
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next())
  })

  it('потоки независимы: разные имена — разные последовательности', () => {
    const flow = makeRng(seedStream(999, 'flow'))
    const errors = makeRng(seedStream(999, 'errors'))
    const a = Array.from({ length: 50 }, () => flow.next())
    const b = Array.from({ length: 50 }, () => errors.next())
    expect(a).not.toEqual(b)
  })

  it('значения лежат в [0,1) и распределены не вырожденно', () => {
    const rng = makeRng(seedStream(7, 'citizens'))
    let sum = 0
    for (let i = 0; i < 20000; i++) {
      const v = rng.next()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      sum += v
    }
    expect(sum / 20000).toBeGreaterThan(0.48)
    expect(sum / 20000).toBeLessThan(0.52)
  })

  it('seed + лог ввода воспроизводит прохождение тик в тик (ТЗ §17.4)', () => {
    const { state, log } = playDays(4242, 'careful', 3)
    const again = replayLog(4242, log)

    expect(again.dayIndex).toBe(state.dayIndex)
    expect(again.tick).toBe(state.tick)
    expect(again.order).toEqual(state.order)
    expect(again.focus).toBeCloseTo(state.focus, 12)
    expect(again.stamina).toBeCloseTo(state.stamina, 12)
    expect(again.tasks.length).toBe(state.tasks.length)
    expect(again.kaizen.owned).toEqual(state.kaizen.owned)
    expect(again.history.map((d) => d.va)).toEqual(state.history.map((d) => d.va))
    expect(JSON.stringify(again.rng)).toBe(JSON.stringify(state.rng))
  })

  it('поминутная запись совпадает тик в тик', () => {
    const { state, log } = playDays(31337, 'rush', 2)
    const again = replayLog(31337, log)
    const a = state.history[0]!.minutes.map((m) => `${m.tick}:${m.category}:${m.detail}`)
    const b = again.history[0]!.minutes.map((m) => `${m.tick}:${m.category}:${m.detail}`)
    expect(b).toEqual(a)
  })

  it('replay() из публичного API воспроизводит пролог по логу', () => {
    const inputs = [
      { t: 'scanFeed', pages: 3 },
      { t: 'wait', minutes: 12 },
    ] as const
    const a = replay(2024, [...inputs])
    const b = replay(2024, [...inputs])
    expect(JSON.stringify(a.minutes)).toBe(JSON.stringify(b.minutes))
    expect(a.tick).toBe(b.tick)
  })

  it('ядро не трогает системное время и Math.random', () => {
    const before = Math.random
    let called = false
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(Math as any).random = () => { called = true; return 0.5 }
    try {
      let s = createInitialState({ seed: 5 })
      for (let i = 0; i < 480; i++) s = tick(s, null)
      expect(called).toBe(false)
    } finally {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(Math as any).random = before
    }
  })
})

/* ─── Формулы (ТЗ §16) ───────────────────────────────────────────── */

describe('формулы баланса', () => {
  it('M_порядок в диапазоне 0.8…2.2 и падает с ростом S2 (ТЗ §16.1)', () => {
    const low = Tasks.orderMultiplier({ s1: 0, s2: 0, s3: 0, s4: 0, s5: 0 })
    const high = Tasks.orderMultiplier({ s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 })
    expect(low).toBeCloseTo(2.2, 6)
    expect(high).toBeCloseTo(0.8, 6)
    expect(high).toBeLessThan(low)
  })

  it('S_эфф = S × (0.55 + 0.45 × S5): идеальный порядок без дисциплины ≈ половина (ТЗ §7.4)', () => {
    const perfectNoDiscipline = Order.effective({ s1: 1, s2: 1, s3: 1, s4: 1, s5: 0 }, 's2')
    expect(perfectNoDiscipline).toBeCloseTo(0.55, 6)
    const perfect = Order.effective({ s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 }, 's2')
    expect(perfect).toBeCloseTo(1, 6)
  })

  it('M_фокус в диапазоне 1.0…1.6 (ТЗ §16.1)', () => {
    expect(Focus.focusMultiplier(1)).toBeCloseTo(1.0, 6)
    expect(Focus.focusMultiplier(0)).toBeCloseTo(1.6, 6)
  })

  it('M_усталость в диапазоне 1.0…1.5 (ТЗ §16.1)', () => {
    expect(Fatigue.fatigueMultiplier(1)).toBeCloseTo(1.0, 6)
    expect(Fatigue.fatigueMultiplier(0)).toBeCloseTo(1.5, 6)
  })

  it('штраф возврата растёт при низком фокусе и падает при высоком S2 (ТЗ §7.5)', () => {
    const messy = { s1: 0, s2: 0, s3: 0, s4: 0, s5: 1 }
    const tidy = { s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 }
    expect(Focus.reorientationMinutes(10, messy, 0.2)).toBeGreaterThan(Focus.reorientationMinutes(10, tidy, 0.2))
    expect(Focus.reorientationMinutes(10, tidy, 0.2)).toBeGreaterThan(Focus.reorientationMinutes(10, tidy, 1.0))
  })

  it('ошибка возможна всегда: p не опускается ниже минимума (ТЗ §16.3)', () => {
    const s = createInitialState({ seed: 1 })
    const perfect: SimState = {
      ...s,
      focus: 1, stamina: 1,
      order: { s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 },
    }
    const p = Tasks.errorProbability(perfect, { ...Kaizen.NEUTRAL_MODIFIERS, errorDelta: -10 })
    expect(p).toBe(CONTENT.balance.error.min)
  })

  /**
   * ТЗ противоречит сам себе в двух местах, и противоречие разрешено в пользу ощущения:
   *   §16.6 п.3 — ни одно улучшение не даёт больше 18 % прироста;
   *   §16.4 + §4.2 + §16.6 п.2 — «Шаблон типового ответа: 22 → 7 мин», первое улучшение
   *   обязано окупиться в тот же день, иначе игрок не поверит в петлю.
   * Шаблон оставлен сильным (так требует пролог главы 1), остальные узлы держат потолок.
   */
  it('кроме первого шаблона, ни одно улучшение не даёт больше 18 % за день (ТЗ §16.6, п.3)', () => {
    const base = workloadMinutes([])
    const offenders: string[] = []
    for (const n of CONTENT.kaizenNodes) {
      if (n.id === 'a1_template' || n.requires.length > 0 || n.requiresTrust) continue
      const gain = (base - workloadMinutes([n.id])) / base
      if (gain > 0.18) offenders.push(`${n.id}: ${(gain * 100).toFixed(1)} %`)
    }
    expect(offenders).toEqual([])
  })

  it('первое улучшение окупается заметно — иначе игрок не поверит в петлю (ТЗ §4.2)', () => {
    const base = workloadMinutes([])
    const gain = (base - workloadMinutes(['a1_template'])) / base
    expect(gain).toBeGreaterThan(0.1)
  })

  it('шаблон работает только для трёх видов документов (ТЗ §16.4)', () => {
    const tpl = CONTENT.templateById.get('tpl_otvet_typovoy')!
    expect(tpl.appliesTo).toHaveLength(3)
    expect(tpl.unlockedBy).toBe('a1_template')
  })
})

/* ─── Мура (ТЗ §7.2) ─────────────────────────────────────────────── */

describe('мура: λ(t)', () => {
  const shaping = Flow.NEUTRAL_SHAPING

  it('понедельник тяжелее среды', () => {
    expect(Flow.kDay(1, shaping)).toBeGreaterThan(Flow.kDay(3, shaping))
  })

  it('утренний вал и обеденный провал', () => {
    expect(Flow.kHour(0, shaping)).toBeCloseTo(2.1, 6)   // 09:00
    expect(Flow.kHour(180, shaping)).toBeCloseTo(0.3, 6) // 12:00
    expect(Flow.kHour(420, shaping)).toBeCloseTo(1.6, 6) // 16:00
  })

  it('около 29 документов в средний день (ТЗ §7.2)', () => {
    const tuesday = Flow.expectedArrivals(1, 2, shaping, 1)
    expect(tuesday).toBeGreaterThan(24)
    expect(tuesday).toBeLessThan(34)
  })

  it('выравнивание потока сглаживает понедельник', () => {
    const flat = { ...shaping, kDayFlatten: 0.6 }
    expect(Flow.kDay(1, flat)).toBeLessThan(Flow.kDay(1, shaping))
    expect(Flow.kDay(1, flat)).toBeGreaterThan(1)
  })

  it('часы приёма срезают пики по часам', () => {
    const hours = { ...shaping, kHourFlatten: 0.2 }
    expect(Flow.kHour(0, hours)).toBeLessThan(Flow.kHour(0, shaping))
  })
})

/* ─── Мури (ТЗ §7.3) ─────────────────────────────────────────────── */

describe('мури: выносливость', () => {
  it('переработка и прерывания тратят E', () => {
    const e = Fatigue.drainForDay(1.0, {
      overtimeMinutes: 120, interruptions: 20, wipAtEnd: 14,
      closedWithCitizenOverdue: true, overtimeScale: 1,
    })
    // 0.04×2 + 0.03×2 + 0.06 + 0.05 = 0.25
    expect(e).toBeCloseTo(0.75, 6)
  })

  it('уход до 18:00 восстанавливает больше, чем ночь после 19:30', () => {
    expect(Fatigue.recoverOvernight(0.5, 17 * 60)).toBeGreaterThan(Fatigue.recoverOvernight(0.5, 20 * 60))
  })

  it('плохая пятница урезает выходные вдвое', () => {
    const bad = Fatigue.recoverWeekend(0.35) - 0.35
    const ok = Fatigue.recoverWeekend(0.6) - 0.6
    expect(bad).toBeCloseTo(ok / 2, 6)
  })

  it('низкая E замедляет и повышает ошибку', () => {
    expect(Fatigue.band(0.9).actionMultiplier).toBe(1)
    expect(Fatigue.band(0.2).actionMultiplier).toBeGreaterThan(1.4)
    expect(Fatigue.band(0.2).errorDelta).toBeGreaterThan(0.2)
  })
})

/* ─── Один день (Веха 1) ─────────────────────────────────────────── */

describe('веха 1: день проходится от начала до конца', () => {
  it('простой прогон 480 тиков закрывает день и строит полосу', () => {
    let s = createInitialState({ seed: 77 })
    for (let i = 0; i < 480; i++) s = tick(s, null)
    s = tick(s, { t: 'endDay' })

    expect(s.dayOver).toBe(true)
    expect(s.history).toHaveLength(1)
    const day = s.history[0]!
    expect(day.minutes.length).toBe(480)
    expect(day.totalMinutes).toBe(480)
    const sum = Object.values(day.byCategory).reduce((a, b) => a + b, 0)
    expect(sum).toBe(480)
  })

  it('в прологе на столе уже лежит наследство, и часть просрочена (ТЗ §4.1)', () => {
    const s = createInitialState({ seed: 3 })
    expect(s.tasks.length).toBe(CONTENT.campaign.chapters[0]!.startingTasks)
    expect(s.tasks.some((t) => t.registeredDay < 0)).toBe(true)
    expect(s.tasks.some((t) => Tasks.waitingDays(t, 0) >= 20)).toBe(true)
  })

  it('дело Селиверстовой уже лежит и ждёт 28-й день (ТЗ §4.1)', () => {
    const s = createInitialState({ seed: 3 })
    const t = s.tasks.find((x) => x.citizenId === 'cit_selivestrova')
    expect(t).toBeDefined()
    expect(Tasks.waitingDays(t!, 0)).toBeGreaterThanOrEqual(27)
  })

  it('каждая минута классифицирована ровно в одну категорию (ТЗ §7.1)', () => {
    const { state } = playDays(11, 'careful', 1)
    const day = state.history[0]!
    for (const m of day.minutes) expect(day.byCategory[m.category]).toBeGreaterThan(0)
    expect(day.valueMinutes).toBe(day.byCategory.value)
    expect(day.va).toBeCloseTo(day.valueMinutes / day.totalMinutes, 9)
  })

  it('экспорт метрик в CSV (ТЗ §17.6)', () => {
    const { state } = playDays(11, 'careful', 2)
    const csv = Metrics.toCsv(state.history)
    expect(csv.split('\n')).toHaveLength(3)
    expect(csv).toContain('va;')
  })
})

/* ─── Порядок и энтропия (Веха 2) ────────────────────────────────── */

describe('веха 2: порядок и дисциплина', () => {
  it('сохранение с именем по умолчанию роняет S2 — беспорядок создаёт игрок (столп 2)', () => {
    let s = createInitialState({ seed: 8 })
    const before = s.order.s2
    s = tick(s, { t: 'saveFile', name: 'Документ1.doc', folderId: 'f_desktop', taskId: null, kind: 'answer' })
    expect(s.order.s2).toBeLessThan(before)
  })

  it('нарушение купленного стандарта бьёт по S5 вдвое сильнее соблюдения (ТЗ §7.4)', () => {
    let s = createInitialState({ seed: 8 })
    s = { ...s, kaizen: { ...s.kaizen, owned: ['a1_template', 'a3_naming'], standards: ['a3_naming'] } }

    const follow = tick(s, { t: 'saveFile', name: '2026-09-08_ответ_4401_Ковалёв.doc', folderId: 'f_work', taskId: null, kind: 'answer' })
    const violate = tick(s, { t: 'saveFile', name: 'ответ окончательный.doc', folderId: 'f_work', taskId: null, kind: 'answer' })

    expect(follow.order.s5).toBeGreaterThan(s.order.s5)
    expect(violate.order.s5).toBeLessThan(s.order.s5)
    const gain = follow.order.s5 - s.order.s5
    const loss = s.order.s5 - violate.order.s5
    expect(loss).toBeCloseTo(gain * 2 + 0.01, 3)
  })

  it('S5 эродирует за день без применения стандартов (ТЗ §7.4)', () => {
    let s = createInitialState({ seed: 8 })
    const before = s.order.s5
    for (let i = 0; i < 480; i++) s = tick(s, null)
    s = startNextDay(s)
    expect(s.order.s5).toBeCloseTo(before + CONTENT.balance.order.s5.dailyErosion, 6)
  })

  it('к третьему дню поиск ощутимо быстрее, чем в первый — без объяснений в интерфейсе', () => {
    const N = Kaizen.NEUTRAL_MODIFIERS
    const messy = createInitialState({ seed: 19, chapterIndex: 1 })
    const searchDay1 = Tasks.actionMinutes(messy, N, { base: 'findDocument' })

    // Тот же поиск после «Стандарта именования» и «Структуры папок».
    let tidy = { ...messy, kaizen: { ...messy.kaizen, kp: 100 } }
    tidy = tick(tidy, { t: 'buyKaizen', nodeId: 'a1_template' })
    tidy = tick(tidy, { t: 'buyKaizen', nodeId: 'a3_naming' })
    tidy = tick(tidy, { t: 'buyKaizen', nodeId: 'a4_folders' })
    expect(tidy.kaizen.owned).toHaveLength(3)
    const searchDay3 = Tasks.actionMinutes(tidy, N, { base: 'findDocument' })

    expect(searchDay3).toBeLessThan(searchDay1)
    expect(searchDay3 / searchDay1).toBeLessThan(0.8)
  })

  it('первое улучшение окупается в тот же день (ТЗ §16.6, п.2)', () => {
    let s = createInitialState({ seed: 21, chapterIndex: 1 })
    const covered = CONTENT.templateById.get('tpl_otvet_typovoy')!.appliesTo
    const task = s.tasks.find((t) => covered.includes(t.docKindId))
      ?? s.tasks.find((t) => CONTENT.docKindById.get(t.docKindId)?.templateId === 'tpl_otvet_typovoy')!
    const kind = CONTENT.docKindById.get(task.docKindId)!

    const without = tick(s, { t: 'compose', taskId: task.id, templateId: null }).tick
    s = { ...s, kaizen: { ...s.kaizen, kp: 20 } }
    s = tick(s, { t: 'buyKaizen', nodeId: 'a1_template' })
    const withTpl = tick(s, { t: 'compose', taskId: task.id, templateId: kind.templateId ?? null }).tick

    expect(withTpl).toBeLessThan(without)
    expect(without - withTpl).toBeGreaterThan(CONTENT.balance.kaizenPoints.perTenMinutesSaved * 10)
  })

  it('красный ярлык: списание даёт очки, возврат — нет (ТЗ §8.3)', () => {
    let s = createInitialState({ seed: 8 })
    const file = s.files.find((f) => f.stale)!
    s = tick(s, { t: 'redTag', fileId: file.id })
    expect(s.files.find((f) => f.id === file.id)!.redTagged).toBe(true)
    const kpBefore = s.kaizen.kp
    s = tick(s, { t: 'discardTagged', fileId: file.id })
    expect(s.kaizen.kp).toBe(kpBefore + CONTENT.balance.kaizenPoints.perRedTagClosed)
  })
})

/* ─── Фокус и прерывания (Веха 3) ────────────────────────────────── */

describe('веха 3: фокус, прерывания, давление', () => {
  it('прерывание стоит фокуса, а возврат — минут', () => {
    const s = createInitialState({ seed: 4 })
    const after = Focus.applyInterruption(s.focus, 'phone', s.stamina)
    expect(after).toBeLessThan(s.focus)
    expect(s.focus - after).toBeCloseTo(CONTENT.balance.focus.interruptionCost['phone']!, 6)
  })

  it('телефон и срочное поручение дороже сообщения в «Связи»', () => {
    expect(Focus.interruptionCost('urgentTask')).toBeGreaterThan(Focus.interruptionCost('phone'))
    expect(Focus.interruptionCost('phone')).toBeGreaterThan(Focus.interruptionCost('chat'))
  })

  it('коллегу в дверях и совещание игнорировать нельзя (ТЗ §7.5)', () => {
    expect(Focus.isIgnorable('chat')).toBe(true)
    expect(Focus.isIgnorable('colleague')).toBe(false)
    expect(Focus.isIgnorable('meeting')).toBe(false)
  })

  it('переключение между задачами стоит времени реориентации (ТЗ §7.5)', () => {
    let s = createInitialState({ seed: 4 })
    const [a, b] = s.tasks
    s = tick(s, { t: 'openTask', taskId: a!.id })
    const afterFirst = s.tick
    const straight = tick(s, { t: 'openTask', taskId: a!.id }).tick - afterFirst
    const switched = tick(s, { t: 'openTask', taskId: b!.id }).tick - afterFirst
    expect(switched).toBeGreaterThan(straight)
  })

  it('поток требует 20 минут подряд выше порога, не меньше (ТЗ §7.5)', () => {
    const start = { ...createInitialState({ seed: 6 }), focus: 0.95, stamina: 1 }
    const task = start.tasks[0]!

    let s = start
    for (let i = 0; i < 3; i++) s = tick(s, { t: 'openTask', taskId: task.id })
    expect(s.tick).toBeLessThan(CONTENT.balance.focus.flowState.minutesRequired)
    expect(s.inFlow).toBe(false)

    for (let i = 0; i < 2; i++) s = tick(s, { t: 'openTask', taskId: task.id })
    expect(s.flowMinutes).toBeGreaterThanOrEqual(CONTENT.balance.focus.flowState.minutesRequired)
    expect(s.inFlow).toBe(true)
    expect(s.enteredFlowToday).toBe(true)
  })

  it('прерывание выбивает из потока', () => {
    let s = { ...createInitialState({ seed: 6 }), focus: 0.95, stamina: 1, inFlow: true, flowMinutes: 40 }
    s = tick(s, { t: 'wait', minutes: 1 })
    expect(s.inFlow).toBe(false)
  })

  it('аврал выигрывает сегодня и проигрывает в четверг (столп 3, ТЗ §16.6 п.1)', () => {
    const rush = playDays(2026, 'rush', 5).state.history
    const careful = playDays(2026, 'careful', 5).state.history

    const closedBy = (h: typeof rush, day: number): number =>
      h.slice(0, day).reduce((a, d) => a + d.closed, 0)

    // День первый, пока усталость не накопилась: быстрый клик впереди.
    expect(rush[0]!.closed).toBeGreaterThan(careful[0]!.closed)

    // К четвёртому дню спираль разворачивается и обгон кончается.
    expect(closedBy(rush, 4)).toBeLessThan(closedBy(careful, 4))
    expect(closedBy(rush, 5)).toBeLessThan(closedBy(careful, 5))

    // И к концу недели «только кликать» не выигрывает — это условие вехи 3.
    expect(rush[4]!.closed).toBeLessThan(careful[4]!.closed)
  })

  it('спираль аврала: усталость падает, переделки растут (столп 3)', () => {
    const rush = playDays(2026, 'rush', 5).state.history
    const careful = playDays(2026, 'careful', 5).state.history

    expect(rush[3]!.staminaEnd).toBeLessThan(0.3)
    expect(careful[3]!.staminaEnd).toBeGreaterThan(0.7)
    expect(rush[3]!.reworks).toBeGreaterThan(careful[3]!.reworks)
  })

  it('потолок VA% — 68 %, идеала не существует (ТЗ §16.6, п.5)', () => {
    const careful = playDays(2026, 'careful', 5).state.history
    for (const d of careful) expect(d.va).toBeLessThanOrEqual(CONTENT.balance.targets.vaCeiling)
  })

  it('на стол приходит примерно столько документов, сколько задаёт глава (ТЗ §16.5)', () => {
    const target = CONTENT.balance.targets.byChapter.find((c) => c.chapter === 'ch1')!
    let total = 0
    const days = 10
    for (let seed = 0; seed < days; seed++) {
      let s = createInitialState({ seed: 500 + seed, chapterIndex: 1 })
      for (let i = 0; i < CONTENT.balance.time.minutesPerDay; i++) s = tick(s, null)
      total += s.arrivedToday
    }
    const perDay = total / days
    // Разброс широк намеренно: мура — это и есть неравномерность.
    expect(perDay).toBeGreaterThan(target.docsPerDay * 0.6)
    expect(perDay).toBeLessThan(target.docsPerDay * 1.8)
  })

  it('эскалация: обращение старше 15 дней порождает повторное (ТЗ §11.2)', () => {
    let s = createInitialState({ seed: 55 })
    const before = s.tasks.length
    for (let d = 0; d < 6; d++) {
      for (let i = 0; i < 20; i++) s = tick(s, null)
      s = startNextDay(s)
    }
    expect(s.tasks.length).toBeGreaterThan(before)
  })
})

/* ─── Разбор обращения (ТЗ §8.1) ─────────────────────────────────── */

describe('разбор обращения', () => {
  /** Довести дело до отправки: суть, основание, ответ, по желанию — проверка. */
  function finish(s: SimState, taskId: string, opts: { sentence?: number; clause?: string; check?: boolean; route?: boolean }): SimState {
    const task = s.tasks.find((x) => x.id === taskId)!
    const kind = CONTENT.docKindById.get(task.docKindId)!
    s = tick(s, { t: 'openTask', taskId })
    if (opts.sentence !== undefined) s = tick(s, { t: 'markRequest', taskId, sentence: opts.sentence })
    if (kind.legalBasis && opts.clause) s = tick(s, { t: 'findBasis', taskId, regulationId: kind.legalBasis, clause: opts.clause })
    s = tick(s, { t: 'compose', taskId, templateId: null })
    if (opts.check) s = tick(s, { t: 'checkProps', taskId })
    if (!opts.route) return tick(s, { t: 'signAndSend', taskId })
    for (const st of kind.route) s = tick(s, { t: 'markRoute', taskId, actor: st.actor, mark: st.value })
    return tick(s, { t: 'sendToVisa', taskId })
  }
  /** Ждать, пока документ пройдёт маршрут. */
  function untilClosed(s: SimState, taskId: string): SimState {
    for (let i = 0; i < 6000 && s.tasks.find((x) => x.id === taskId)!.status === 'waiting'; i++) {
      s = s.dayOver ? startNextDay(s) : tick(s, null)
    }
    return s
  }
  const errorsOf = (s: SimState, id: string): string[] => s.tasks.find((x) => x.id === id)!.errors.map((e) => e.kind)

  it('в каждом письме есть хотя бы одна фраза-просьба', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const task of createInitialState({ seed, chapterIndex: seed % 3 }).tasks) {
        expect(Tasks.requestSentences(task).length, task.body).toBeGreaterThan(0)
      }
    }
  })

  it('Селиверстова просит справку, а не порядок субсидии', () => {
    const appeal = CONTENT.appealById.get('ap_selivestrova_2')!
    const task = { ...createInitialState({ seed: 3 }).tasks[0]!, body: appeal.body, keyPhrases: appeal.keyPhrases }
    const sentences = Tasks.sentencesOf(task.body)
    expect(sentences[0]).toContain('порядок оформления субсидии')
    expect(Tasks.asksFor(task, 0)).toBe(false)
    expect(Tasks.asksFor(task, 1)).toBe(true)
    expect(Tasks.asksFor(task, null)).toBe(false)
  })

  it('ответ без отмеченной сути и с основанием не по теме возвращается', () => {
    const s0 = createInitialState({ seed: 3 })
    const task = s0.tasks.find((x) => CONTENT.docKindById.get(x.docKindId)!.basisClauses.length > 0)!
    const kind = CONTENT.docKindById.get(task.docKindId)!
    const wrong = CONTENT.regulationById.get(kind.legalBasis!)!.clauses.find((c) => !kind.basisClauses.includes(c.num))
    const s = finish(s0, task.id, { clause: wrong?.num ?? kind.basisClauses[0], check: true })
    expect(errorsOf(s, task.id)).toContain('wrongQuestion')
    if (wrong) expect(errorsOf(s, task.id)).toContain('wrongBasis')
  })

  it('суть, верное основание, проверка и верный маршрут — чистый ответ', () => {
    const s0 = createInitialState({ seed: 3 })
    for (const task of s0.tasks.slice(0, 4)) {
      const kind = CONTENT.docKindById.get(task.docKindId)!
      let s = finish(s0, task.id, { sentence: Tasks.requestSentences(task)[0], clause: kind.basisClauses[0], check: true, route: true })
      s = untilClosed(s, task.id)
      expect(errorsOf(s, task.id)).toEqual([])
    }
  })

  it('описка видна в проекте: проверка её ловит, щелчок мимо — только тратит минуту', () => {
    let s = createInitialState({ seed: 3 })
    s = { ...s, focus: 0, stamina: 0.1 }
    let task = s.tasks[0]!
    // Найти проект с опиской: при пустой голове она почти неизбежна.
    for (const t0 of s.tasks) {
      const next = tick(s, { t: 'compose', taskId: t0.id, templateId: null })
      if (next.tasks.find((x) => x.id === t0.id)!.errors.length > 0) { s = next; task = t0; break }
    }
    const slip = s.tasks.find((x) => x.id === task.id)!.errors[0]!.kind
    const field = (Object.keys(Tasks.DRAFT_SLIPS) as (keyof typeof Tasks.DRAFT_SLIPS)[]).find((f) => Tasks.DRAFT_SLIPS[f] === slip)!
    const other = (['addressee', 'date'] as const).find((f) => f !== field)!

    const before = s.tick
    const missed = tick(s, { t: 'fixDraft', taskId: task.id, field: other })
    expect(missed.tick).toBeGreaterThan(before)
    expect(errorsOf(missed, task.id)).toContain(slip)

    const fixed = tick(s, { t: 'fixDraft', taskId: task.id, field })
    expect(errorsOf(fixed, task.id)).not.toContain(slip)
    expect(fixed.tasks.find((x) => x.id === task.id)!.fixedSlips).toContain(slip)

    const checked = tick(s, { t: 'checkProps', taskId: task.id })
    expect(errorsOf(checked, task.id)).toEqual([])
  })

  it('вернувшийся документ показывает причину возврата', () => {
    let s = createInitialState({ seed: 3 })
    const task = s.tasks[0]!
    s = finish(s, task.id, {})
    for (let d = 0; d < 4; d++) s = startNextDay(s)
    const back = s.tasks.find((x) => x.id === task.id)!
    expect(back.reworkCount).toBeGreaterThan(0)
    expect(back.returnReasons).toContain('wrongQuestion')
  })

  it('одно замечание считается возвратом один раз, даже если дело осталось в очереди', () => {
    const sim = createInitialState({ seed: 3 })
    const task = sim.tasks[0]!
    let s = finish(sim, task.id, {})
    for (let d = 0; d < 5; d++) s = startNextDay(s)
    expect(s.tasks.find((x) => x.id === task.id)?.status).toBe('returned')
    expect(s.history.reduce((n, d) => n + d.reworks, 0)).toBe(1)
    expect(s.reworksToday).toBe(0)
  })

  it('помочь коллеге дольше, чем отмахнуться, но даёт Влияние', () => {
    const base = createInitialState({ seed: 3 })
    const int = { id: 'int_t', kind: 'colleague' as const, fromColleagueId: 'lyuba', citizenId: null, text: '', arrivedMinute: 0, ignorable: false, causesOverdueIfIgnored: false }
    const s = { ...base, interruptions: [int] }
    const brief = tick(s, { t: 'answerInterruption', id: 'int_t' })
    const help = tick(s, { t: 'answerInterruption', id: 'int_t', help: true })
    expect(help.tick).toBeGreaterThan(brief.tick)
    expect(help.kaizen.influence).toBe(base.kaizen.influence + CONTENT.balance.focus.helpInfluence)
    expect(brief.kaizen.influence).toBe(base.kaizen.influence)
  })

  it('найденное по звонку дело не порождает повторного обращения', () => {
    const base = createInitialState({ seed: 3 })
    const task = base.tasks[0]!
    const int = { id: 'int_p', kind: 'phone' as const, fromColleagueId: null, citizenId: task.citizenId, text: '', arrivedMinute: 0, ignorable: true, causesOverdueIfIgnored: true }
    const s = tick({ ...base, interruptions: [int] }, { t: 'answerInterruption', id: 'int_p', help: true })
    expect(s.tasks.find((x) => x.id === task.id)!.repeatSent).toBe(true)
  })

  it('аккуратная неделя приносит благодарности, аврал — нет', () => {
    const careful = playDays(2026, 'careful', 4).state
    const rush = playDays(2026, 'rush', 4).state
    expect(careful.gratitudes.length).toBeGreaterThan(0)
    expect(rush.gratitudes.length).toBeLessThan(careful.gratitudes.length)
  })
})

/* ─── Лист согласования (ТЗ §7.1 M2/M4, §9.3 ветка B) ─────────────── */

describe('лист согласования', () => {
  const withKind = (docKindId: string): { s: SimState; id: string } => {
    const s = createInitialState({ seed: 3 })
    const task = { ...s.tasks[0]!, docKindId, composed: true, propsChecked: true }
    return { s: { ...s, tasks: [task, ...s.tasks.slice(1)] }, id: task.id }
  }
  const mods = Kaizen.NEUTRAL_MODIFIERS
  const markAll = (s: SimState, id: string, pick: (v: string) => string | null): SimState => {
    for (const st of CONTENT.docKindById.get(s.tasks.find((x) => x.id === id)!.docKindId)!.route) {
      const mark = pick(st.value)
      if (mark) s = tick(s, { t: 'markRoute', taskId: id, actor: st.actor, mark: mark as 'value' | 'required' | 'waste' })
    }
    return s
  }

  it('в каждом маршруте есть кто-то нужный, а в маршрутах ответов — и лишние', () => {
    for (const k of CONTENT.docKinds) {
      expect(k.route.some((st) => st.value !== 'waste'), k.id).toBe(true)
      expect(k.route.some((st) => st.value === 'waste'), k.id).toBe(true)
    }
  })

  it('убрать потери — короче ожидание; убрать нужного — нельзя безнаказанно', () => {
    const { s, id } = withKind('doc_spravka_sostav')
    const asIs = Tasks.planRoute(s, s.tasks[0]!, mods).total
    const lean = markAll(s, id, (v) => v)
    expect(Tasks.planRoute(lean, lean.tasks[0]!, mods).total).toBeLessThan(asIs * 0.75)

    const sent = untilClosedRoute(tick(lean, { t: 'sendToVisa', taskId: id }), id)
    expect(sent.tasks.find((x) => x.id === id)!.errors.map((e) => e.kind)).not.toContain('missingApproval')

    const greedy = markAll(s, id, () => 'waste')
    const closed = untilClosedRoute(tick(greedy, { t: 'sendToVisa', taskId: id }), id)
    expect(closed.tasks.find((x) => x.id === id)!.errors.map((e) => e.kind)).toContain('missingApproval')
  })

  it('документ на маршруте закрывается сам, когда его подписал последний', () => {
    const { s, id } = withKind('doc_spravka_sostav')
    let next = tick(markAll(s, id, (v) => v), { t: 'sendToVisa', taskId: id })
    expect(next.tasks.find((x) => x.id === id)!.status).toBe('waiting')
    next = untilClosedRoute(next, id)
    expect(next.tasks.find((x) => x.id === id)!.status).toBe('closed')
  })

  it('без «Параллельного согласования» — по цепочке, с ним — быстрее', () => {
    const { s, id } = withKind('doc_otvet_spil')
    const chain = Tasks.planRoute(s, s.tasks[0]!, mods)
    const par = { ...s, kaizen: { ...s.kaizen, unlocks: [...s.kaizen.unlocks, 'route.parallel'] } }
    expect(chain.groups.every((g) => g.length === 1)).toBe(true)
    expect(Tasks.planRoute(par, par.tasks[0]!, mods).total).toBeLessThan(chain.total)
    void id
  })

  it('за верно разобранный шаг — очки один раз; коллега, мимо которого прошёл документ, обижается', () => {
    const { s, id } = withKind('doc_spravka_sostav')
    const before = s.colleagues.find((c) => c.id === 'plotnikov')!.trust
    const next = tick(markAll(s, id, (v) => v), { t: 'sendToVisa', taskId: id })
    expect(next.routeToday.insights).toBe(CONTENT.docKindById.get('doc_spravka_sostav')!.route.length)
    expect(next.colleagues.find((c) => c.id === 'plotnikov')!.trust).toBe(before - CONTENT.balance.route.skipTrust)
    // Второй такой же документ новых очков не даёт: понимание уже есть.
    const again = { ...next, tasks: next.tasks.map((t, i) => (i === 1 ? { ...t, docKindId: 'doc_spravka_sostav', composed: true } : t)) }
    const id2 = again.tasks[1]!.id
    const after = tick(markAll(again, id2, (v) => v), { t: 'sendToVisa', taskId: id2 })
    expect(after.routeToday.insights).toBe(next.routeToday.insights)
  })

  it('«Сокращение визы» убирает привычные визы из маршрута для всех', () => {
    const { s } = withKind('doc_spravka_sostav')
    const cut = Kaizen.deriveModifiers(['b5_cutvisa'])
    expect(Tasks.routeOf(s.tasks[0]!, cut).some((st) => st.value === 'waste')).toBe(false)
    expect(Tasks.routeOf(s.tasks[0]!, mods).some((st) => st.value === 'waste')).toBe(true)
  })

  it('помочь коллеге — и он начинает доверять', () => {
    const base = createInitialState({ seed: 3 })
    const int = { id: 'int_h', kind: 'chat' as const, fromColleagueId: 'plotnikov', citizenId: null, text: '', arrivedMinute: 0, ignorable: true, causesOverdueIfIgnored: false }
    const s = tick({ ...base, interruptions: [int] }, { t: 'answerInterruption', id: 'int_h', help: true })
    expect(s.colleagues.find((c) => c.id === 'plotnikov')!.trust)
      .toBe(base.colleagues.find((c) => c.id === 'plotnikov')!.trust + CONTENT.balance.focus.helpTrust)
  })

  function untilClosedRoute(s: SimState, id: string): SimState {
    for (let i = 0; i < 6000 && s.tasks.find((x) => x.id === id)!.status === 'waiting'; i++) {
      s = s.dayOver ? startNextDay(s) : tick(s, null)
    }
    return s
  }
})
