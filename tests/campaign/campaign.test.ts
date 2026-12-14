import { describe, expect, it } from 'vitest'
import { CONTENT, type DayDef, type GoalDef } from '../../src/content-api'
import { createInitialState, startNextDay, tick, endDay, myWip, Tasks, type SimState, type Task } from '../../src/sim'
import { evaluateGoal, evaluateGoals, starsOf, type GoalContext } from '../../src/campaign/goals'
import {
  initialProgress, phasesOf, nextPhase, totalStars, rankOf, mergeResult, rewardsEarned, debriefTier,
  type DayResult,
} from '../../src/campaign/progress'
import { scorePractice, initialOrder } from '../../src/lessons/scoring'
import { compactSim, packSave, unpackSave, SAVE_VERSION } from '../../src/net/save'

const day = (n: number): DayDef => CONTENT.days[n - 1]!
const goal = (type: GoalDef['type'], params: GoalDef['params'] = {}): GoalDef =>
  ({ id: 'g', kind: 'main', type, params, text: 'цель' })
const ctx = (sim: SimState, over: Partial<GoalContext> = {}): GoalContext =>
  ({ sim, final: false, minigames: {}, lessonScore: null, ...over })

/** Закрыть задачу «как надо» через публичный ввод: суть, основание, проект, проверка, подпись. */
function closeCleanly(s0: SimState, task: Task): SimState {
  let s = tick(s0, { t: 'openTask', taskId: task.id })
  const kind = CONTENT.docKindById.get(task.docKindId)!
  const sentence = task.keyPhrases.length > 0
    ? s.tasks.find((x) => x.id === task.id)!.body.split(/(?<=[.!?])\s+/).findIndex((x) => task.keyPhrases.some((k) => x.includes(k)))
    : 0
  s = tick(s, { t: 'markRequest', taskId: task.id, sentence: Math.max(0, sentence) })
  if (kind.legalBasis) s = tick(s, { t: 'findBasis', taskId: task.id, regulationId: kind.legalBasis, clause: kind.basisClauses[0] ?? '1.1' })
  s = tick(s, { t: 'compose', taskId: task.id, templateId: null })
  s = tick(s, { t: 'checkProps', taskId: task.id })
  return tick(s, { t: 'signAndSend', taskId: task.id })
}

/* ─── План дней в ядре ───────────────────────────────────────────── */

describe('кампания в ядре', () => {
  it('двенадцать дней, по одному навыку на день, навыки не повторяются', () => {
    expect(CONTENT.days).toHaveLength(12)
    const skills = CONTENT.days.map((d) => d.skill.id)
    expect(new Set(skills).size).toBe(12)
  })

  it('у каждого дня есть урок с практикой и от одной до трёх целей, главная — ровно одна', () => {
    for (const d of CONTENT.days) {
      expect(d.lesson.pages.length).toBeGreaterThanOrEqual(2)
      expect(d.goals.filter((g) => g.kind === 'main')).toHaveLength(1)
    }
  })

  it('глава баланса следует плану дней, песочница — старой длине глав', () => {
    let s = createInitialState({ seed: 7 })
    expect(s.followPlan).toBe(true)
    for (let i = 1; i < 12; i++) {
      s = startNextDay(s)
      const expected = CONTENT.campaign.chapters.findIndex((c) => c.id === CONTENT.days[i]!.chapter)
      expect(s.chapterIndex).toBe(expected)
    }
    const sandbox = startNextDay(createInitialState({ seed: 7, chapterIndex: 3 }))
    expect(sandbox.followPlan).toBe(false)
    expect(sandbox.chapterIndex).toBe(3)
  })

  it('grant открывает узел бесплатно и не тратит минут', () => {
    const s = createInitialState({ seed: 3 })
    const g = tick(s, { t: 'grant', nodeId: 'a4_folders' })
    expect(g.kaizen.owned).toContain('a4_folders')
    expect(g.kaizen.kp).toBe(s.kaizen.kp)
    expect(g.tick).toBe(s.tick)
    expect(g.order.s1).toBeGreaterThan(s.order.s1)
    expect(tick(g, { t: 'grant', nodeId: 'a4_folders' })).toBe(g)
  })

  it('bonusKp добавляет очки, отрицательное — игнорирует', () => {
    const s = createInitialState({ seed: 3 })
    expect(tick(s, { t: 'bonusKp', amount: 6 }).kaizen.kp).toBe(s.kaizen.kp + 6)
    expect(tick(s, { t: 'bonusKp', amount: -5 }).kaizen.kp).toBe(s.kaizen.kp)
  })

  it('секундомер Нины привязывается к следующему открытому документу и останавливается на отправке', () => {
    let s = tick(createInitialState({ seed: 11 }), { t: 'startStopwatch' })
    expect(s.stopwatch).toMatchObject({ active: true, taskId: null, done: false })
    const task = s.tasks[0]!
    s = closeCleanly(s, task)
    expect(s.stopwatch?.taskId).toBe(task.id)
    expect(s.stopwatch?.done).toBe(true)
    expect(s.stopwatch?.active).toBe(false)
    expect(s.stopwatch!.total).toBeGreaterThan(0)
  })

  it('максимум собственного НЗП за день запоминается и сбрасывается утром', () => {
    let s = createInitialState({ seed: 5 })
    for (const t of s.tasks.slice(0, 4)) s = tick(s, { t: 'takeToWork', taskId: t.id })
    expect(myWip(s)).toBe(4)
    expect(s.maxWipToday).toBe(4)
    const next = startNextDay(s)
    expect(next.maxWipToday).toBe(myWip(next))
  })

  it('отложенный черновик занимает место до передачи на визу, а просто прочитанное письмо — нет', () => {
    let s = createInitialState({ seed: 5 })
    const taskId = s.tasks[0]!.id
    s = tick(s, { t: 'openTask', taskId })
    s = tick(s, { t: 'defer', taskId })
    expect(myWip(s)).toBe(0)
    s = tick(s, { t: 'compose', taskId, templateId: null })
    s = tick(s, { t: 'defer', taskId })
    expect(myWip(s)).toBe(1)
    expect(Tasks.wip(s)).toBe(1)
    s = tick(s, { t: 'takeToWork', taskId: s.tasks[1]!.id })
    expect(s.maxWipToday).toBe(2)
    s = tick(s, { t: 'sendToVisa', taskId })
    expect(myWip(s)).toBe(1)
    expect(Tasks.wip(s)).toBe(2)
  })

  it('стандарт отдела учитывает начало ответа из СЭД ровно один раз, как и с доски', () => {
    const start = tick(createInitialState({ seed: 5 }), { t: 'grant', nodeId: 'b8_wiplimit' })
    const taskId = start.tasks[0]!.id
    const direct = tick(start, { t: 'compose', taskId, templateId: null })
    const taken = tick(start, { t: 'takeToWork', taskId })
    expect(direct.standardsFollowed).toBe(1)
    expect(tick(taken, { t: 'compose', taskId, templateId: null }).standardsFollowed).toBe(1)
    const paused = tick(taken, { t: 'defer', taskId })
    expect(myWip(paused)).toBe(1)
    expect(tick(paused, { t: 'takeToWork', taskId }).standardsFollowed).toBe(1)
    const full = start.tasks.slice(1, 7).reduce((s, task) => tick(s, { t: 'takeToWork', taskId: task.id }), start)
    expect(tick(full, { t: 'compose', taskId, templateId: null }).standardsViolated).toBe(1)
  })

  it('разгрузить согласующего: минуты игрока тратятся, ожидание у документов в его очереди сокращается', () => {
    let s = createInitialState({ seed: 21 })
    const task = s.tasks.find((t) => CONTENT.docKindById.get(t.docKindId)?.route[0]?.actor === 'plotnikov')
      ?? s.tasks[0]!
    s = tick(s, { t: 'openTask', taskId: task.id })
    s = tick(s, { t: 'compose', taskId: task.id, templateId: null })
    s = tick(s, { t: 'sendToVisa', taskId: task.id })
    const sent = s.tasks.find((t) => t.id === task.id)!
    const actor = sent.routeStages![0]!.actor
    const before = sent.waitUntilMinute!
    const r = tick(s, { t: 'relieve', actor })
    expect(r.tick).toBeGreaterThan(s.tick)
    expect(r.tasks.find((t) => t.id === task.id)!.waitUntilMinute!).toBeLessThan(before)
    expect(r.relievedToday[actor]).toBe(1)
    // У того, у кого ничего не лежит, разгружать нечего — минуты не тратятся.
    expect(tick(s, { t: 'relieve', actor: 'nobody' })).toBe(s)
  })
})

/* ─── Цели дня ───────────────────────────────────────────────────── */

describe('цели дня', () => {
  it('закрытые дела, суть и чистота считаются по закрытым сегодня', () => {
    let s = createInitialState({ seed: 4 })
    const t0 = s.tasks[0]!
    expect(evaluateGoal(goal('closed', { min: 1 }), ctx(s)).done).toBe(false)
    s = closeCleanly(s, t0)
    const closed = evaluateGoal(goal('closed', { min: 1 }), ctx(s))
    expect(closed.done).toBe(true)
    expect(closed.progress).toBe('1/1')
    expect(evaluateGoal(goal('essence', { min: 1 }), ctx(s)).done).toBe(true)
  })

  it('ответ без отмеченной сути не засчитывается в «суть»', () => {
    let s = createInitialState({ seed: 4 })
    const t0 = s.tasks[0]!
    s = tick(s, { t: 'openTask', taskId: t0.id })
    s = tick(s, { t: 'compose', taskId: t0.id, templateId: null })
    s = tick(s, { t: 'signAndSend', taskId: t0.id })
    expect(evaluateGoal(goal('closed', { min: 1 }), ctx(s)).done).toBe(true)
    expect(evaluateGoal(goal('essence', { min: 1 }), ctx(s)).done).toBe(false)
  })

  it('«не больше» решается только в конце дня и проваливается сразу при нарушении', () => {
    let s = createInitialState({ seed: 5 })
    const g = goal('wipMax', { max: 3 })
    expect(evaluateGoal(g, ctx(s))).toMatchObject({ done: false, pending: true, failed: false })
    for (const t of s.tasks.slice(0, 4)) s = tick(s, { t: 'takeToWork', taskId: t.id })
    expect(evaluateGoal(g, ctx(s)).failed).toBe(true)
    const ok = createInitialState({ seed: 5 })
    expect(evaluateGoal(g, ctx(endDay(ok), { final: true })).done).toBe(true)
  })

  it('высокая доля ценности без единого закрытого дела не даёт звезду или победу в свободной смене', () => {
    // Убираем потери на поиск: даже для цели 45 % ограничением должно быть именно закрытие.
    const sim = { ...createInitialState({ seed: 5 }), order: { s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 } }
    const read = tick(sim, { t: 'openTask', taskId: sim.tasks[0]!.id })
    const finished = closeCleanly(sim, sim.tasks[0]!)
    expect(endDay(read).history[0]!.va).toBeGreaterThanOrEqual(0.45)
    expect(endDay(finished).history[0]!.va).toBeGreaterThanOrEqual(0.45)
    const goals = [...CONTENT.days.flatMap((d) => d.goals), ...CONTENT.progression.freeChallenges].filter((g) => g.type === 'va')
    expect(goals).toHaveLength(4)
    for (const g of goals) {
      expect(evaluateGoal(g, ctx(read, { final: true }))).toMatchObject({ done: false, failed: true })
      expect(evaluateGoal(g, ctx(read)).progress).toContain('нет закрытых дел')
      expect(evaluateGoal(g, ctx(finished, { final: true })).done).toBe(true)
    }
  })

  it('дни 6 и 7: за уход без единого закрытого дела нет звезды за соблюдение лимита', () => {
    const sim = createInitialState({ seed: 5 })
    const worked = closeCleanly(sim, sim.tasks[0]!)
    for (const n of [6, 7]) {
      const g = day(n).goals.find((x) => x.type === 'overtimeMax' || x.type === 'wipMax')!
      expect(evaluateGoal(g, ctx(sim))).toMatchObject({ done: false, pending: true })
      expect(evaluateGoal(g, ctx(endDay(sim), { final: true }))).toMatchObject({ done: false, failed: true })
      expect(evaluateGoal(g, ctx(endDay(worked), { final: true })).done).toBe(true)
    }
  })

  it('мини-игра и урок: порог по счёту, не сыграно — ожидает', () => {
    const s = createInitialState({ seed: 1 })
    const g = goal('minigame', { id: 'vsm', min: 0.7 })
    expect(evaluateGoal(g, ctx(s)).pending).toBe(true)
    expect(evaluateGoal(g, ctx(s, { minigames: { vsm: 0.69 } })).done).toBe(false)
    expect(evaluateGoal(g, ctx(s, { minigames: { vsm: 0.7 } })).done).toBe(true)
    expect(evaluateGoal(goal('lesson', { min: 1 }), ctx(s, { lessonScore: 1 })).done).toBe(true)
  })

  it('секундомер, разгрузка, красные ярлыки и порядок', () => {
    let s = createInitialState({ seed: 9 })
    expect(evaluateGoal(goal('stopwatch'), ctx(s)).done).toBe(false)
    s = { ...s, stopwatch: { active: false, taskId: 'x', total: 30, search: 8, done: true } }
    expect(evaluateGoal(goal('stopwatch'), ctx(s)).done).toBe(true)
    s = { ...s, relievedToday: { plotnikov: 1 } }
    expect(evaluateGoal(goal('relieved', { actor: 'plotnikov', min: 1 }), ctx(s)).done).toBe(true)
    expect(evaluateGoal(goal('relieved', { actor: 'arkhiv', min: 1 }), ctx(s)).done).toBe(false)
    const stale = s.files.filter((f) => f.stale).slice(0, 2)
    for (const f of stale) s = tick(s, { t: 'redTag', fileId: f.id })
    expect(evaluateGoal(goal('redTags', { min: 2 }), ctx(s)).done).toBe(stale.length >= 2)
    expect(evaluateGoal(goal('order', { key: 's1', min: 0 }), ctx(s)).done).toBe(true)
  })

  it('звёзды — число выполненных целей; все цели всех дней вычисляются без исключений', () => {
    const s = createInitialState({ seed: 2 })
    for (const d of CONTENT.days) {
      const st = evaluateGoals(d.goals, ctx(endDay(s), { final: true }))
      expect(st).toHaveLength(d.goals.length)
      expect(starsOf(st)).toBe(st.filter((x) => x.done).length)
    }
  })
})

/* ─── Фазы дня и прогресс ────────────────────────────────────────── */

describe('ход дня и прогресс', () => {
  it('обычный день: планёрка → урок → (утро) → работа → (вечер) → итоги → кайдзен → календарь', () => {
    expect(phasesOf(day(2))).toEqual(['briefing', 'lesson', 'work', 'debrief', 'kaizen', 'map'])
    expect(phasesOf(day(4))).toEqual(['briefing', 'lesson', 'morning', 'work', 'debrief', 'kaizen', 'map'])
    expect(phasesOf(day(3))).toEqual(['briefing', 'lesson', 'work', 'evening', 'debrief', 'kaizen', 'map'])
  })

  it('в первый день кайдзен-часа нет; финал — без рабочего дня и с эпилогом', () => {
    expect(phasesOf(day(1))).not.toContain('kaizen')
    expect(phasesOf(day(12))).toEqual(['briefing', 'lesson', 'evening', 'debrief', 'epilogue', 'map'])
    expect(nextPhase(day(12), 'debrief')).toBe('epilogue')
    expect(nextPhase(day(4), 'lesson')).toBe('morning')
    expect(nextPhase(day(4), 'map')).toBe('briefing')
  })

  it('лучший результат дня сохраняется при переигровке', () => {
    const a: DayResult = { stars: 2, goals: { g1: true, g2: true, g3: false }, va: 0.31, closed: 4, lessonScore: 1, minigames: {}, rewards: [] }
    const b: DayResult = { ...a, stars: 1, va: 0.4, goals: { g1: true, g2: false, g3: false } }
    expect(mergeResult(a, b).stars).toBe(2)
    expect(mergeResult(a, b).va).toBe(0.4)
    expect(mergeResult(undefined, b)).toEqual(b)
  })

  it('ранг растёт со звёздами и знает следующий порог', () => {
    const p = initialProgress()
    expect(totalStars(p)).toBe(0)
    const r0 = rankOf(0)
    expect(r0.title).toBe(CONTENT.progression.ranks[0]!.title)
    expect(r0.next?.minStars).toBe(CONTENT.progression.ranks[1]!.minStars)
    const top = rankOf(36)
    expect(top.next).toBeNull()
  })

  it('награды дня: по мини-игре и по звёздам', () => {
    const d4 = day(4)
    expect(rewardsEarned(d4, 0, { sort5s: 0.8 }).map((r) => r.grant)).toContain('a4_folders')
    expect(rewardsEarned(d4, 3, { sort5s: 0.5 })).toHaveLength(0)
    expect(rewardsEarned(day(7), 2, {}).map((r) => r.grant)).toContain('b8_wiplimit')
    expect(rewardsEarned(day(7), 1, {})).toHaveLength(0)
  })

  it('слова наставника по звёздам', () => {
    expect(debriefTier(3)).toBe('high')
    expect(debriefTier(2)).toBe('mid')
    expect(debriefTier(1)).toBe('low')
    expect(debriefTier(0)).toBe('low')
  })
})

/* ─── Практика урока ─────────────────────────────────────────────── */

describe('практика урока', () => {
  it('выбор: доля верных ответов', () => {
    const p = day(1).lesson.practice
    if (p.type !== 'choose') throw new Error('день 1 — выбор')
    const right = p.items.map((i) => i.answer)
    expect(scorePractice(p, { type: 'choose', picks: right }).score).toBe(1)
    const r = scorePractice(p, { type: 'choose', picks: [right[0]!, null, (right[2]! + 1) % 4] })
    expect(r.correct).toEqual([true, false, false])
    expect(r.score).toBeCloseTo(1 / 3)
  })

  it('сортировка и расчёт', () => {
    const sort = day(3).lesson.practice
    if (sort.type !== 'sort') throw new Error('день 3 — сортировка')
    expect(scorePractice(sort, { type: 'sort', picks: sort.items.map((i) => i.bucket) }).score).toBe(1)
    const calc = day(7).lesson.practice
    if (calc.type !== 'calc') throw new Error('день 7 — расчёт')
    expect(scorePractice(calc, { type: 'calc', values: [3, 1] }).score).toBe(1)
    expect(scorePractice(calc, { type: 'calc', values: [3, 2] }).score).toBe(0.5)
  })

  it('порядок: перемешан детерминированно и не совпадает с ответом; оценка — по наибольшей общей подпоследовательности', () => {
    const p = day(2).lesson.practice
    if (p.type !== 'order') throw new Error('день 2 — порядок')
    const start = initialOrder(p.steps.length, 2)
    expect(start).toEqual(initialOrder(p.steps.length, 2))
    expect(start).not.toEqual([...start].sort((a, b) => a - b))
    expect(scorePractice(p, { type: 'order', order: [0, 1, 2, 3, 4] }).score).toBe(1)
    expect(scorePractice(p, { type: 'order', order: [1, 0, 2, 3, 4] }).score).toBeCloseTo(0.8)
  })
})

/* ─── Сохранение ─────────────────────────────────────────────────── */

describe('сохранение', () => {
  it('поминутная запись хранится только для последнего дня', () => {
    let s = createInitialState({ seed: 6 })
    for (let i = 0; i < 3; i++) { s = endDay(s); s = startNextDay(s) }
    s = endDay(s)
    const c = compactSim(s)
    expect(c.history.slice(0, -1).every((h) => h.minutes.length === 0)).toBe(true)
    expect(c.history.at(-1)!.minutes.length).toBe(s.history.at(-1)!.minutes.length)
  })

  it('упаковка и распаковка возвращают то же состояние; чужая версия отвергается', () => {
    const sim = createInitialState({ seed: 8 })
    const progress = initialProgress()
    const packed = packSave({ sim, dayStart: sim, progress })
    const back = unpackSave(packed)
    expect(back?.progress).toEqual(progress)
    expect(back?.sim.tasks.length).toBe(sim.tasks.length)
    expect(unpackSave({ ...packed, v: SAVE_VERSION + 1 })).toBeNull()
    expect(unpackSave('мусор')).toBeNull()
  })
})

/* ─── Ход дня в сторе (регрессии ревью) ──────────────────────────── */

describe('стор кампании', () => {
  it('повторный переход из уже пройденной фазы ничего не делает', async () => {
    const { useCampaign } = await import('../../src/state/campaign')
    const c = useCampaign.getState()
    c.newCampaign()
    useCampaign.getState().startDay()
    expect(useCampaign.getState().progress.phase).toBe('briefing')
    useCampaign.getState().advance('work')
    expect(useCampaign.getState().progress.phase).toBe('briefing')
    useCampaign.getState().advance('briefing')
    useCampaign.getState().advance('briefing')
    expect(useCampaign.getState().progress.phase).toBe('lesson')
  })

  it('бонус за зачёт — и после неудачной первой попытки, но один раз', async () => {
    const { useCampaign } = await import('../../src/state/campaign')
    const { useGame } = await import('../../src/state/store')
    useCampaign.getState().newCampaign()
    useCampaign.getState().startDay()
    const kp0 = useGame.getState().sim.kaizen.kp
    useCampaign.getState().recordLesson(0.5)
    useCampaign.getState().recordLesson(1)
    useCampaign.getState().recordLesson(1)
    expect(useGame.getState().sim.kaizen.kp).toBe(kp0 + CONTENT.progression.lessonPassKp)
  })
})
