import { CONTENT, chapterIndexForDay } from '../content-api'
import { makeRng, seedAllStreams, type Rng, type RngStreamName } from './rng'
import type {
  Difficulty, FileEntry, FolderEntry, Interruption, InterruptionKind,
  MinuteCategory, PlayerInput, RouteDay, RouteStage, SimState, Task,
} from './types'
import { erodeOvernight, entropyFromSave, followStandard, startingOrder, violateStandard } from './order'
import { drainForDay, recoverOvernight, recoverWeekend, startingStamina } from './fatigue'
import {
  applyInterruption, flowMinutesRequired, flowThreshold, isIgnorable,
  morningFocus, regen, reorientationMinutes,
} from './focus'
import { chapterArrivalScale, lambda, type FlowShaping } from './flow'
import { activeTraps, deriveModifiers, buy as buyNode, grant as grantNode, type Modifiers } from './kaizen'
import {
  CATEGORY_OF_ACTION, DRAFT_SLIPS, actionMinutes, currentApprovers, decisionErrors, describeError, errorProbability,
  idealMinutes, isOverdue, planRoute, routeMarksOf, routeOf, slipFields, stepOf, waitingDays, wip,
} from './tasks'
import { buildDayMetrics, kaizenPointsFor } from './metrics'
import { makeTask, pickSource } from './generator'
import { absoluteMinute, afterWorkMinutes, isHardEnd, minuteOfDay, overtimeMinutes } from './time'

export * from './types'
export * from './time'
export * as Order from './order'
export * as Focus from './focus'
export * as Fatigue from './fatigue'
export * as Flow from './flow'
export * as Tasks from './tasks'
export * as Metrics from './metrics'
export * as Kaizen from './kaizen'

/**
 * ТЗ §17.3. Ядро — чистая функция. Никаких побочных эффектов, никакого обращения
 * к системному времени, никакого Math.random. Только seeded PRNG из состояния.
 */

const INTERRUPTION_KINDS: readonly InterruptionKind[] = [
  'chat', 'mail', 'phone', 'colleague', 'urgentTask', 'meeting',
]

/* ─── Инициализация ───────────────────────────────────────────────── */

function emptyRouteDay(): RouteDay {
  return { sent: 0, waitMinutes: 0, wasteMinutes: 0, wasteVisits: {}, insights: 0 }
}

function initialFiles(): { folders: FolderEntry[]; files: FileEntry[]; nextFileSeq: number } {
  const folders: FolderEntry[] = CONTENT.filesystem.folders.map((f) => ({
    id: f.id, parent: f.parent, root: f.root, name: f.name, createdByPlayer: false,
  }))
  let seq = 0
  const files: FileEntry[] = CONTENT.filesystem.files.map((f) => ({
    id: `f${seq++}`,
    name: f.name,
    folderId: f.folder,
    kind: f.kind,
    modifiedDay: -f.modifiedDaysAgo,
    stale: f.stale ?? false,
    isLatest: f.isLatest ?? false,
    tags: f.tags ?? [],
    templateId: f.templateId ?? null,
    regulationId: f.regulationId ?? null,
    redTagged: false,
    redTagDay: null,
    discarded: false,
    createdByPlayer: false,
    namedByStandard: false,
  }))
  return { folders, files, nextFileSeq: seq }
}

export type InitOptions = {
  seed: number
  difficulty?: Difficulty
  chapterIndex?: number
}

export function createInitialState(opts: InitOptions): SimState {
  const { folders, files, nextFileSeq } = initialFiles()
  const stamina = startingStamina()

  const base: SimState = {
    seed: opts.seed,
    rng: seedAllStreams(opts.seed),
    difficulty: opts.difficulty ?? 'standard',

    chapterIndex: opts.chapterIndex ?? chapterIndexForDay(0) ?? 0,
    dayInChapter: 0,
    dayIndex: 0,
    weekday: 1,
    tick: 0,
    dayOver: false,

    order: startingOrder(),
    focus: morningFocus(stamina),
    stamina,
    flowMinutes: 0,
    inFlow: false,
    enteredFlowToday: false,

    tasks: [],
    nextInNumber: 4400,
    nextTaskSeq: 0,
    usedAppealIds: [],
    generatedCitizens: [],

    folders,
    files,
    nextFileSeq,

    interruptions: [],
    nextInterruptionSeq: 0,
    interruptionsToday: 0,
    ignoredToday: 0,
    pileUp: 0,

    colleagues: CONTENT.colleagues.map((c) => ({
      id: c.id,
      competence: c.competence,
      load: 0,
      capacityMinutes: c.capacityMinutes,
      openness: c.openness,
      trust: c.trust,
      order: { ...c.order },
      stamina: c.stamina,
      queue: [],
      accumulatedWaitMinutes: 0,
    })),

    kaizen: { kp: 0, influence: 0, owned: [], unlocks: [], standards: [] },
    standardsFollowed: 0,
    standardsViolated: 0,

    minutes: [],
    history: [],
    gratitudes: [],

    knownRegulations: [],
    lastTaskId: null,
    arrivedToday: 0,
    closedToday: 0,
    reworksToday: 0,
    releasedMinutesToday: 0,
    kpEarnedToday: 0,

    routeInsights: [],
    typicalRoutes: {},
    routeToday: emptyRouteDay(),

    stopwatch: null,

    followPlan: opts.chapterIndex === undefined,
    maxWipToday: 0,
    relievedToday: {},
  }

  return seedInheritedBacklog(base)
}

/** Пролог начинается не с чистого стола: часть дел уже лежит и уже просрочена (ТЗ §4.1). */
function seedInheritedBacklog(state: SimState): SimState {
  const chapter = CONTENT.campaign.chapters[state.chapterIndex]
  const count = chapter?.startingTasks ?? 8
  let s = state
  const rng = makeRng(s.rng.citizens)

  for (let i = 0; i < count; i++) {
    const source = pickSource(s, rng)
    const authoredAge = source.kind === 'authored' ? source.appeal.preRegisteredDaysAgo : undefined
    // Наследство лежит от нескольких дней до почти месяца.
    const ageDays = authoredAge ?? rng.range(1, 24)
    const registeredDay = -Math.ceil(ageDays / 7 * 5)
    const task = makeTask(s, source, registeredDay)
    s = {
      ...s,
      tasks: [...s.tasks, task],
      nextTaskSeq: s.nextTaskSeq + 1,
      nextInNumber: s.nextInNumber + 1,
      usedAppealIds: source.kind === 'authored' ? [...s.usedAppealIds, source.appeal.id] : s.usedAppealIds,
      generatedCitizens: source.kind === 'generated' ? [...s.generatedCitizens, source.citizen] : s.generatedCitizens,
    }
  }
  return { ...s, rng: { ...s.rng, citizens: rng.state() } }
}

/* ─── Вспомогательное ─────────────────────────────────────────────── */

function withRng<T>(state: SimState, stream: RngStreamName, fn: (rng: Rng) => T): [T, SimState] {
  const rng = makeRng(state.rng[stream])
  const value = fn(rng)
  return [value, { ...state, rng: { ...state.rng, [stream]: rng.state() } }]
}

export function modifiersOf(state: SimState): Modifiers {
  return deriveModifiers(state.kaizen.owned, activeTraps(state))
}

function shapingOf(mods: Modifiers, state: SimState): FlowShaping {
  const chapter = CONTENT.campaign.chapters[state.chapterIndex]
  const eventScale = chapter?.crisis ? CONTENT.balance.flow.kEvent.crisis : CONTENT.balance.flow.kEvent.normal
  return { ...mods.shaping, eventScale }
}

function difficultyOf(state: SimState) {
  return CONTENT.balance.difficulty[state.difficulty] ?? CONTENT.balance.difficulty['standard']!
}

function findTask(state: SimState, id: string): Task | undefined {
  return state.tasks.find((t) => t.id === id)
}

function updateTask(state: SimState, id: string, patch: Partial<Task>): SimState {
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }
}

/* ─── Мир: одна минута ────────────────────────────────────────────── */

/** Приход документов, приход прерываний, движение виз. Ровно одна игровая минута. */
function worldMinute(state: SimState, mods: Modifiers): SimState {
  let s = state
  const diff = difficultyOf(s)
  const shaping = shapingOf(mods, s)

  // 1. Входящий поток λ(t). До стола игрока доходит доля потока управления,
  //    заданная главой (ТЗ §16.5): в прологе 11 документов в день, к шестой главе 22.
  const chapterId = CONTENT.campaign.chapters[s.chapterIndex]?.id ?? 'ch6'
  const rate = lambda(s.dayIndex, s.weekday, s.tick, shaping, diff.lambdaScale * chapterArrivalScale(chapterId))
  const [arrives, afterFlow] = withRng(s, 'flow', (rng) => rng.chance(rate))
  s = afterFlow
  if (arrives) {
    const [source, afterCitizens] = withRng(s, 'citizens', (rng) => pickSource(s, rng))
    s = afterCitizens
    const task = makeTask(s, source, s.dayIndex)
    s = {
      ...s,
      tasks: [...s.tasks, task],
      nextTaskSeq: s.nextTaskSeq + 1,
      nextInNumber: s.nextInNumber + 1,
      arrivedToday: s.arrivedToday + 1,
      usedAppealIds: source.kind === 'authored' ? [...s.usedAppealIds, source.appeal.id] : s.usedAppealIds,
      generatedCitizens: source.kind === 'generated' ? [...s.generatedCitizens, source.citizen] : s.generatedCitizens,
    }
  }

  // 2. Прерывания. Плотность следует за мурой (ТЗ §15.1).
  const muraRatio = rate / Math.max(1e-6, CONTENT.balance.flow.lambdaBase * diff.lambdaScale)
  const follow = CONTENT.balance.focus.arrivalFollowsMura
  const muraScale = 1 + (muraRatio - 1) * follow

  for (const kind of INTERRUPTION_KINDS) {
    const baseRate = CONTENT.balance.focus.arrivalPerMinute[kind] ?? 0
    const scale = kind === 'phone' ? mods.phoneInterruptScale : 1
    const p = baseRate * muraScale * scale * (1 + s.pileUp)
    const [hit, afterEvents] = withRng(s, 'events', (rng) => rng.chance(p))
    s = afterEvents
    if (!hit) continue
    const [built, afterBuild] = withRng(s, 'events', (rng) => buildInterruption(s, kind, rng))
    s = afterBuild
    s = {
      ...s,
      interruptions: [...s.interruptions, built],
      nextInterruptionSeq: s.nextInterruptionSeq + 1,
      interruptionsToday: s.interruptionsToday + 1,
    }
    // Неигнорируемое бьёт по фокусу сразу — выбора нет (ТЗ §7.5).
    if (!built.ignorable) s = { ...s, focus: applyInterruption(s.focus, kind, s.stamina) }
  }

  // 3. Маршруты: документ, прошедший последнего согласующего, уходит гражданину.
  const now = absoluteMinute(s.dayIndex, s.tick)
  for (const t of s.tasks) {
    if (t.status === 'waiting' && t.waitUntilMinute !== null && t.waitUntilMinute <= now) s = closeTask(s, t.id)
  }

  return { ...s, tick: s.tick + 1 }
}

function buildInterruption(state: SimState, kind: InterruptionKind, rng: Rng): Interruption {
  const texts = (CONTENT.strings['interruptionText'] as Record<string, string[]> | undefined)?.[kind] ?? ['']
  const isCitizen = kind === 'phone' && rng.chance(CONTENT.balance.focus.phoneIsCitizenChance)
  const waiting = state.tasks.filter((t) => t.status !== 'closed')
  const citizenTask = isCitizen && waiting.length > 0 ? rng.pick(waiting) : null
  return {
    id: `int_${state.nextInterruptionSeq}`,
    kind,
    fromColleagueId: kind === 'colleague' || kind === 'chat' ? rng.pick(['lyuba', 'plotnikov', 'shumskaya']) : null,
    citizenId: citizenTask?.citizenId ?? null,
    text: rng.pick(texts),
    arrivedMinute: state.tick,
    ignorable: isIgnorable(kind),
    causesOverdueIfIgnored: isCitizen,
  }
}

/* ─── Продвижение времени с классификацией минут ──────────────────── */

type AdvanceOpts = {
  minutes: number
  category: MinuteCategory
  detail: string
  taskId?: string | null
  /** Непрерывная работа над задачей восстанавливает фокус. */
  focused?: boolean
  /**
   * Хвост действия, который потерей и является: минуты сверх того, что заняло бы
   * то же самое при порядке на столе. Пишется на полосу дня отдельной категорией.
   */
  waste?: readonly { minutes: number; category: MinuteCategory; detail: string }[]
}

function advance(state: SimState, mods: Modifiers, opts: AdvanceOpts): SimState {
  let s = state
  const work = Math.max(0, Math.round(opts.minutes))
  const tail = (opts.waste ?? [])
    .map((w) => ({ ...w, minutes: Math.max(0, Math.round(w.minutes)) }))
    .filter((w) => w.minutes > 0)
  const n = work + tail.reduce((a, w) => a + w.minutes, 0)

  // Сначала проживается сама работа, потом — её потерянные хвосты.
  const pick = (i: number): { category: MinuteCategory; detail: string } => {
    if (i < work) return { category: opts.category, detail: opts.detail }
    let k = i - work
    for (const w of tail) {
      if (k < w.minutes) return { category: w.category, detail: w.detail }
      k -= w.minutes
    }
    return { category: opts.category, detail: opts.detail }
  }

  let searchMinutes = 0
  for (let i = 0; i < n; i++) {
    if (s.dayOver) break
    const { category, detail } = pick(i)
    if (category === 'M6') searchMinutes += 1
    s = {
      ...s,
      minutes: [
        ...s.minutes,
        {
          tick: s.tick,
          category,
          taskId: opts.taskId ?? null,
          detail,
          focusAt: s.focus,
          staminaAt: s.stamina,
        },
      ],
    }
    s = worldMinute(s, mods)

    if (opts.focused) {
      s = { ...s, focus: regen(s.focus, 1, s.stamina) }
      const threshold = flowThreshold()
      const nextFlowMinutes = s.focus > threshold ? s.flowMinutes + 1 : 0
      const inFlow = nextFlowMinutes >= flowMinutesRequired()
      s = {
        ...s,
        flowMinutes: nextFlowMinutes,
        inFlow,
        enteredFlowToday: s.enteredFlowToday || inFlow,
      }
    } else {
      s = { ...s, flowMinutes: 0, inFlow: false }
    }

    if (isHardEnd(s.tick)) s = endDay(s)
  }

  if (s.stopwatch?.active) {
    s = {
      ...s,
      stopwatch: {
        ...s.stopwatch,
        total: s.stopwatch.total + n,
        search: s.stopwatch.search + searchMinutes,
      },
    }
  }

  return s
}

/**
 * Разложить действие на работу и её потери.
 * Порядок на столе не делает работу — он только съедает минуты сверх неё (ТЗ §7.1).
 */
type WorkSplit = {
  work: number
  total: number
  waste: { minutes: number; category: MinuteCategory; detail: string }[]
}

function splitWork(
  state: SimState,
  mods: Modifiers,
  opts: { base: string; target?: string; scale?: number; methodWasteMinutes?: number },
): WorkSplit {
  const total = actionMinutes(state, mods, opts)
  const ideal = idealMinutes(state, mods, opts)
  const orderWaste = Math.max(0, total - ideal)

  // Делать с нуля то, для чего уже есть шаблон, — излишняя обработка, а не работа.
  const methodWaste = Math.min(Math.max(0, ideal - 1), Math.max(0, Math.round(opts.methodWasteMinutes ?? 0)))

  const waste: WorkSplit['waste'] = []
  if (methodWaste > 0) waste.push({ minutes: methodWaste, category: 'M4', detail: 'reformat' })
  if (orderWaste > 0) waste.push({ minutes: orderWaste, category: 'M6', detail: 'search' })

  return { work: Math.max(1, ideal - methodWaste), total, waste }
}

/** Штраф возвращения в задачу после переключения (ТЗ §7.5). */
function reorientIfSwitched(state: SimState, mods: Modifiers, taskId: string | null): SimState {
  if (!taskId || state.lastTaskId === taskId || state.lastTaskId === null) {
    return { ...state, lastTaskId: taskId ?? state.lastTaskId }
  }
  const task = findTask(state, taskId)
  const complexity = task ? Math.max(2, task.baselineMinutes / 4) : 3
  const penalty = Math.round(reorientationMinutes(complexity, state.order, state.focus))
  if (penalty <= 0) return { ...state, lastTaskId: taskId }
  const after = advance(state, mods, {
    minutes: penalty,
    category: 'M6',
    detail: 'reorientation',
    taskId,
  })
  return { ...after, lastTaskId: taskId }
}

/* ─── Действия игрока ─────────────────────────────────────────────── */

function cost(state: SimState, mods: Modifiers, base: string, target?: string, scale?: number): number {
  return actionMinutes(state, mods, { base, target: target ?? base, scale: scale ?? 1 })
}

function categoryFor(action: string): MinuteCategory {
  return CATEGORY_OF_ACTION[action] ?? 'M6'
}

function isStandardOwned(state: SimState, nodeId: string): boolean {
  return state.kaizen.standards.includes(nodeId)
}

/**
 * Бланк доступен, если открыт своим узлом и годится для этого вида документа.
 * ТЗ §16.4: первый шаблон — «для трёх видов», а не для всех.
 */
export function templateAvailableFor(state: SimState, templateId: string, docKindId: string): boolean {
  const tpl = CONTENT.templateById.get(templateId)
  if (!tpl) return false
  if (!tpl.appliesTo.includes('*') && !tpl.appliesTo.includes(docKindId)) return false
  if (tpl.unlockedFromStart) return true
  return tpl.unlockedBy !== null && state.kaizen.owned.includes(tpl.unlockedBy)
}

/** Бланки, которыми игрок может воспользоваться для этого документа прямо сейчас. */
export function availableTemplates(state: SimState, docKindId: string): string[] {
  return CONTENT.templates
    .filter((t) => templateAvailableFor(state, t.id, docKindId))
    .map((t) => t.id)
}

/** Наведение порядка руками. Числа — из content/balance.json → order.tidy. */
function tidyAction(
  state: SimState,
  mods: Modifiers,
  key: 's1' | 's2' | 's3',
  delta: number,
): SimState {
  const next = advance(state, mods, {
    minutes: CONTENT.balance.order.tidy.minutesPerTidyAction,
    category: 'value',
    detail: 'tidy',
  })
  return { ...next, order: { ...next.order, [key]: Math.min(1, next.order[key] + delta) } }
}

function applyInput(state: SimState, input: PlayerInput): SimState {
  const mods = modifiersOf(state)
  let s = state

  switch (input.t) {
    case 'wait':
      return advance(s, mods, {
        minutes: input.minutes,
        category: s.tasks.some((t) => t.status !== 'closed') ? 'M5' : 'value',
        detail: 'idle',
      })

    case 'scanFeed': {
      const per = cost(s, mods, 'scanFeed')
      return advance(s, mods, {
        minutes: per * Math.max(1, input.pages),
        category: categoryFor('scanFeed'),
        detail: 'scanFeed',
      })
    }

    case 'openTask': {
      const task = findTask(s, input.taskId)
      if (!task) return s
      // Нина засекает «следующий документ» — тот, который игрок откроет первым.
      if (s.stopwatch?.active && s.stopwatch.taskId === null) s = { ...s, stopwatch: { ...s.stopwatch, taskId: task.id } }
      s = reorientIfSwitched(s, mods, input.taskId)
      // Перечитывать уже прочитанное — это не чтение, это лишнее движение.
      if (task.hasRead) {
        const minutes = cost(s, mods, 'readAppeal')
        s = advance(s, mods, { minutes, category: 'M6', detail: 'navigate', taskId: task.id, focused: true })
        return updateTask(s, task.id, { spentMinutes: task.spentMinutes + minutes })
      }
      const split = splitWork(s, mods, { base: 'readAppeal' })
      s = advance(s, mods, {
        minutes: split.work,
        category: 'value',
        detail: 'readAppeal',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })
      return updateTask(s, task.id, {
        hasRead: true,
        status: task.status === 'new' ? 'read' : task.status,
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'takeToWork': {
      const task = findTask(s, input.taskId)
      if (!task || task.status === 'waiting' || task.status === 'closed') return s
      // Ограничение WIP — купленный стандарт. Нарушение бьёт по S5 (ТЗ §9.4).
      if (mods.wipLimit !== null && wip(s) >= mods.wipLimit && isStandardOwned(s, 'b8_wiplimit')) {
        s = violateStandard(s)
      } else if (mods.wipLimit !== null && isStandardOwned(s, 'b8_wiplimit')) {
        s = followStandard(s)
      }
      return updateTask(s, task.id, { status: 'inWork' })
    }

    case 'openFile': {
      const file = s.files.find((f) => f.id === input.fileId)
      const minutes = cost(s, mods, 'findDocument', 'findDocument')
      const wrong = file?.stale === true
      s = advance(s, mods, {
        minutes,
        category: 'M6',
        detail: wrong ? 'openWrongFile' : 'openFile',
      })
      // Открыли мёртвый файл — S3 честно об этом узнаёт.
      return wrong ? { ...s, order: { ...s.order, s3: Math.max(0, s.order.s3 - CONTENT.balance.order.entropy.staleFilePenaltyS3) } } : s
    }

    case 'search': {
      const minutes = cost(s, mods, 'findDocument', 'search')
      return advance(s, mods, {
        minutes,
        category: 'M6',
        detail: input.hits === 0 ? 'searchNoHits' : 'search',
      })
    }

    case 'findBasis': {
      const task = findTask(s, input.taskId)
      if (!task) return s
      s = reorientIfSwitched(s, mods, input.taskId)
      // Первый раз регламент ищется восемь минут. Второй раз — уже знаешь, где он.
      const known = s.knownRegulations.includes(input.regulationId)
      const minutes = cost(s, mods, known ? 'findKnownRegulation' : 'findRegulation', 'findRegulation')
      s = advance(s, mods, {
        minutes, category: 'M6', detail: 'findRegulation', taskId: task.id, focused: true,
      })
      const ref = `${input.regulationId}#${input.clause}`
      return updateTask(
        {
          ...s,
          knownRegulations: known ? s.knownRegulations : [...s.knownRegulations, input.regulationId],
        },
        task.id,
        { basisRef: ref, spentMinutes: task.spentMinutes + minutes },
      )
    }

    case 'compose': {
      const task = findTask(s, input.taskId)
      if (!task) return s
      s = reorientIfSwitched(s, mods, input.taskId)

      const kind = CONTENT.docKindById.get(task.docKindId)
      const requested = input.templateId ? CONTENT.templateById.get(input.templateId) : null
      // Бланк работает, только если он открыт и годится для этого вида документа.
      const tpl = requested && templateAvailableFor(s, requested.id, task.docKindId) ? requested : null
      const hasTemplate = tpl != null && tpl.id !== 'tpl_blank'
      const kindScale = (kind?.baseMinutes ?? 22) / CONTENT.balance.baseMinutes['composeWithoutTemplate']!
      const scale = kindScale * (hasTemplate ? tpl.minutesMultiplier / 0.32 : 1)

      const base = hasTemplate ? 'composeWithTemplate' : 'composeWithoutTemplate'

      // Батчирование: пачка однотипных идёт быстрее, но растит время протекания (ТЗ §7.2, ловушка).
      const sameKindInWork = s.tasks.filter(
        (t) => t.docKindId === task.docKindId && t.composed && t.closedOnDay === null,
      ).length
      const batch = mods.batchDiscount !== null && sameKindInWork > 0 ? mods.batchDiscount : 1

      // Шаблон в руках есть, а набирают с нуля — разница ложится в M4.
      const templateAvailable = kind?.templateId
        ? templateAvailableFor(s, kind.templateId, task.docKindId)
        : false
      const methodWaste = !hasTemplate && templateAvailable
        ? (CONTENT.balance.baseMinutes['composeWithoutTemplate']! - CONTENT.balance.baseMinutes['composeWithTemplate']!) * kindScale
        : 0

      const split = splitWork(s, mods, {
        base, target: 'compose', scale: scale * batch, methodWasteMinutes: methodWaste,
      })

      s = advance(s, mods, {
        minutes: split.work,
        category: 'value',
        detail: hasTemplate ? 'compose' : 'composeNoTemplate',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })

      const errors = [...task.errors]
      if (tpl?.stale) errors.push(describeError('staleTemplate'))

      // Описка в проекте — по p_ошибки (ТЗ §16.3). Она видна на листе, если сверить с карточкой.
      const [slip, afterSlip] = withRng(s, 'errors', (rng) =>
        rng.chance(errorProbability(s, mods)) ? rng.pick(slipFields(task)) : null)
      s = afterSlip
      if (slip) errors.push(describeError(DRAFT_SLIPS[slip]))

      return updateTask(s, task.id, {
        composed: true,
        templateUsedId: input.templateId,
        status: 'inWork',
        errors,
        // Новый проект — новая проверка.
        propsChecked: false,
        fixedSlips: [],
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'checkProps': {
      const task = findTask(s, input.taskId)
      if (!task || task.status === 'waiting' || task.status === 'closed') return s
      s = reorientIfSwitched(s, mods, input.taskId)
      const split = splitWork(s, mods, { base: 'checkProps' })
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'checkProps',
        taskId: task.id, focused: true, waste: split.waste,
      })
      if (isStandardOwned(s, 'a7_checklist')) s = followStandard(s)
      // Проверка по списку ловит все описки в готовом проекте. До проекта ловить нечего.
      const slips = new Set(Object.values(DRAFT_SLIPS))
      const caught = task.composed ? task.errors.filter((e) => slips.has(e.kind)).map((e) => e.kind) : []
      return updateTask(s, task.id, {
        propsChecked: true,
        errors: task.errors.filter((e) => !caught.includes(e.kind)),
        fixedSlips: [...task.fixedSlips, ...caught],
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'markRequest': {
      const task = findTask(s, input.taskId)
      if (!task || task.composed) return s
      // Отметить суть — значит прочитать письмо. Само касание минут не стоит.
      if (!task.hasRead) s = applyInput(s, { t: 'openTask', taskId: task.id })
      return updateTask(s, task.id, { answerSentence: input.sentence })
    }

    case 'fixDraft': {
      const task = findTask(s, input.taskId)
      if (!task || !task.composed || task.status === 'waiting' || task.status === 'closed') return s
      const kind = DRAFT_SLIPS[input.field]
      const hit = task.errors.some((e) => e.kind === kind)
      const split = splitWork(s, mods, { base: 'fixDraftField', target: 'checkProps' })
      // Поймал описку — это проверка. Правил то, что было верно, — лишнее движение.
      s = advance(s, mods, {
        minutes: split.work,
        category: hit ? 'value' : 'M6',
        detail: hit ? 'fixDraft' : 'fixDraftMiss',
        taskId: task.id,
        focused: true,
        waste: split.waste,
      })
      return updateTask(s, task.id, {
        errors: task.errors.filter((e) => e.kind !== kind),
        fixedSlips: hit ? [...task.fixedSlips, kind] : task.fixedSlips,
        spentMinutes: task.spentMinutes + split.total,
      })
    }

    case 'register': {
      const task = findTask(s, input.taskId)
      if (!task) return s
      const split = splitWork(s, mods, { base: 'registerInSed', target: 'register' })
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'register',
        taskId: task.id, focused: true, waste: split.waste,
      })
      return updateTask(s, task.id, { registered: true, spentMinutes: task.spentMinutes + split.total })
    }

    case 'markRoute': {
      const task = findTask(s, input.taskId)
      if (!task || task.status === 'waiting' || task.status === 'closed') return s
      const rest = Object.fromEntries(Object.entries(task.routeMarks).filter(([a]) => a !== input.actor))
      return updateTask(s, task.id, { routeMarks: input.mark ? { ...rest, [input.actor]: input.mark } : rest })
    }

    case 'sendToVisa': {
      const task = findTask(s, input.taskId)
      if (!task || !task.composed || task.status === 'waiting' || task.status === 'closed') return s
      const split = splitWork(s, mods, { base: 'approveOwn', target: 'sendVisa' })
      // Каждый лишний согласующий — экземпляр, строка в листе и звонок «подпишите»: излишняя обработка.
      const extra = planRoute(s, task, mods).kept.filter((st) => st.value === 'waste').length
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'sendVisa', taskId: task.id, focused: true,
        waste: [...split.waste, { minutes: extra * CONTENT.balance.route.extraVisaMinutes, category: 'M4', detail: 'extraVisa' }],
      })
      s = updateTask(s, task.id, { spentMinutes: task.spentMinutes + split.total })
      return dispatchRoute(stopStopwatch(s, task.id), mods, task.id, false)
    }

    case 'signAndSend': {
      // Подписать самому и отправить мимо маршрута: быстро, но все согласующие пропущены.
      const task = findTask(s, input.taskId)
      if (!task || !task.composed || task.status === 'waiting' || task.status === 'closed') return s
      const split = splitWork(s, mods, { base: 'approveOwn', target: 'sign' })
      s = advance(s, mods, {
        minutes: split.work, category: 'value', detail: 'sign',
        taskId: task.id, focused: true, waste: split.waste,
      })
      return dispatchRoute(stopStopwatch(s, task.id), mods, task.id, true)
    }

    case 'defer': {
      const task = findTask(s, input.taskId)
      if (!task || task.status === 'waiting' || task.status === 'closed') return s
      // «Правило двух минут» — тоже стандарт: откладывать мелочь нельзя.
      if (isStandardOwned(s, 'a12_twominutes') && task.baselineMinutes <= 2) s = violateStandard(s)
      return updateTask(s, task.id, { status: 'deferred' })
    }

    case 'saveFile': {
      const standardNaming = isStandardOwned(s, 'a3_naming')
      const looksDefault = /^Документ\d*(\s|\.|$)/i.test(input.name.trim())
      const matchesStandard = /^\d{4}-\d{2}-\d{2}_/.test(input.name.trim())

      if (standardNaming) s = matchesStandard ? followStandard(s) : violateStandard(s)

      const intoStructure = input.folderId !== 'f_desktop' && input.folderId !== 'f_new' && input.folderId !== 'f_new2'
      s = { ...s, order: entropyFromSave(s.order, { defaultName: looksDefault, intoStructure }) }

      const file: FileEntry = {
        id: `f${s.nextFileSeq}`,
        name: input.name,
        folderId: input.folderId,
        kind: input.kind,
        modifiedDay: s.dayIndex,
        stale: false,
        isLatest: true,
        tags: input.taskId ? [input.taskId] : [],
        templateId: null,
        regulationId: null,
        redTagged: false,
        redTagDay: null,
        discarded: false,
        createdByPlayer: true,
        namedByStandard: matchesStandard,
      }
      return { ...s, files: [...s.files, file], nextFileSeq: s.nextFileSeq + 1 }
    }

    case 'renameFile': {
      const tidy = CONTENT.balance.order.tidy
      const matchesStandard = /^\d{4}-\d{2}-\d{2}_/.test(input.name.trim())
      s = tidyAction(s, mods, 's2', matchesStandard ? tidy.renameToStandardS2 : tidy.renameFreeformS2)
      if (isStandardOwned(s, 'a3_naming')) s = matchesStandard ? followStandard(s) : violateStandard(s)
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, name: input.name, namedByStandard: matchesStandard } : f,
        ),
      }
    }

    case 'moveFile': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.moveIntoStructureS1)
      return {
        ...s,
        files: s.files.map((f) => (f.id === input.fileId ? { ...f, folderId: input.folderId } : f)),
      }
    }

    case 'createFolder': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.createFolderS1)
      const folder: FolderEntry = {
        id: `pf${s.folders.length}`,
        parent: input.parentId,
        root: input.root,
        name: input.name,
        createdByPlayer: true,
      }
      return { ...s, folders: [...s.folders, folder] }
    }

    case 'redTag': {
      s = tidyAction(s, mods, 's1', CONTENT.balance.order.tidy.redTagS1)
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, redTagged: true, redTagDay: s.dayIndex } : f,
        ),
      }
    }

    case 'discardTagged': {
      const file = s.files.find((f) => f.id === input.fileId)
      if (!file?.redTagged) return s
      s = tidyAction(s, mods, 's3', CONTENT.balance.order.tidy.discardTaggedS3)
      return {
        ...s,
        files: s.files.map((f) => (f.id === input.fileId ? { ...f, discarded: true } : f)),
        kaizen: { ...s.kaizen, kp: s.kaizen.kp + CONTENT.balance.kaizenPoints.perRedTagClosed },
      }
    }

    case 'restoreTagged':
      return {
        ...s,
        files: s.files.map((f) =>
          f.id === input.fileId ? { ...f, redTagged: false, redTagDay: null } : f,
        ),
      }

    case 'answerInterruption': {
      const int = s.interruptions.find((i) => i.id === input.id)
      if (!int) return s
      const f = CONTENT.balance.focus
      const help = input.help === true && f.helpMinutes[int.kind] !== undefined
      s = { ...s, focus: applyInterruption(s.focus, int.kind, s.stamina) }
      const minutes = (help ? f.helpMinutes[int.kind] : f.answerMinutes[int.kind]) ?? 1
      s = advance(s, mods, { minutes, category: 'M2', detail: 'interruption' })
      s = { ...s, interruptions: s.interruptions.filter((i) => i.id !== input.id) }
      if (!help) return s
      // Помог коллеге — он запомнит: Влияние (ТЗ §9.1). Нашёл дело звонившему — он не станет писать повторно.
      if (int.fromColleagueId) {
        s = {
          ...s,
          kaizen: { ...s.kaizen, influence: s.kaizen.influence + f.helpInfluence },
          colleagues: s.colleagues.map((c) => (c.id === int.fromColleagueId ? { ...c, trust: Math.min(100, c.trust + f.helpTrust) } : c)),
        }
      }
      if (int.citizenId) {
        s = { ...s, tasks: s.tasks.map((t) => (t.citizenId === int.citizenId && t.status !== 'closed' ? { ...t, repeatSent: true } : t)) }
      }
      return s
    }

    case 'ignoreInterruption': {
      const int = s.interruptions.find((i) => i.id === input.id)
      if (!int || !int.ignorable) return s
      // Игнор не бесплатен: копится (ТЗ §7.5).
      s = {
        ...s,
        pileUp: Math.min(
          CONTENT.balance.focus.pileUpMax,
          s.pileUp + CONTENT.balance.focus.ignoredInterruptionPileUp,
        ),
        ignoredToday: s.ignoredToday + 1,
        interruptions: s.interruptions.filter((i) => i.id !== input.id),
      }
      return s
    }

    case 'buyKaizen':
      return buyNode(s, input.nodeId)

    case 'grant':
      return grantNode(s, input.nodeId)

    case 'bonusKp':
      return { ...s, kaizen: { ...s.kaizen, kp: s.kaizen.kp + Math.max(0, Math.round(input.amount)) } }

    case 'startStopwatch':
      return s.stopwatch?.active ? s : { ...s, stopwatch: { active: true, taskId: null, total: 0, search: 0, done: false } }

    case 'relieve':
      return relieve(s, mods, input.actor)

    case 'endDay':
      return endDay(s)

    case 'startNextDay':
      return startNextDay(s)

    default:
      return s
  }
}

/** Документ, который засекала Нина, ушёл — замер окончен. */
function stopStopwatch(state: SimState, taskId: string): SimState {
  const sw = state.stopwatch
  if (!sw?.active || sw.taskId !== taskId) return state
  return { ...state, stopwatch: { ...sw, active: false, done: true } }
}

/** Собственный НЗП: взятое в работу и вернувшееся. То, что лежит на визе, — уже у других. */
export function myWip(state: SimState): number {
  return state.tasks.filter((t) => t.status === 'inWork' || t.status === 'returned').length
}

/** Документы игрока, которые сейчас лежат у согласующего. */
export function relieveDue(state: SimState, actor: string): Task[] {
  const now = absoluteMinute(state.dayIndex, state.tick)
  return state.tasks.filter((t) => t.status === 'waiting' && currentApprovers(t, now).includes(actor))
}

/**
 * Разгрузить согласующего (день 9, узкое место): игрок сам готовит за него типовую часть —
 * тратит свои минуты, а у каждого документа в его очереди этот и все следующие этапы
 * сдвигаются раньше. Нечего разгружать — минуты не тратятся.
 */
function relieve(state: SimState, mods: Modifiers, actor: string): SimState {
  if (relieveDue(state, actor).length === 0) return state
  const d = CONTENT.balance.dept
  let s = advance(state, mods, { minutes: d.relieveMinutes, category: 'value', detail: 'relieve' })
  const now = absoluteMinute(s.dayIndex, s.tick)
  const due = new Set(relieveDue(s, actor).map((t) => t.id))
  s = {
    ...s,
    tasks: s.tasks.map((t) => {
      if (!due.has(t.id) || !t.routeStages || t.waitUntilMinute === null) return t
      const shift = (until: number): number => Math.max(now, until - d.relieveShiftMinutes)
      return {
        ...t,
        routeStages: t.routeStages.map((st) => (st.until > now ? { ...st, until: shift(st.until) } : st)),
        waitUntilMinute: shift(t.waitUntilMinute),
      }
    }),
    relievedToday: { ...s.relievedToday, [actor]: (s.relievedToday[actor] ?? 0) + 1 },
  }
  return s
}

/* ─── Маршрут согласования ────────────────────────────────────────── */

/**
 * Отправить документ: по размеченному маршруту или (direct) мимо всех согласующих.
 * Здесь же — последствия разметки: очки за верно разобранные шаги, обида коллег,
 * мимо которых прошёл документ, типовой маршрут и счётчики для итогов дня.
 */
function dispatchRoute(state: SimState, mods: Modifiers, taskId: string, direct: boolean): SimState {
  let s = state
  const task = findTask(s, taskId)
  if (!task) return s
  const plan = planRoute(s, task, mods)
  const marks = routeMarksOf(s, task)
  const skipped = direct ? [...plan.kept, ...plan.skipped] : plan.skipped

  // Верно разобранный шаг — понимание, а не повторение: очки только за первый раз (ТЗ §7.1).
  const fresh = routeOf(task, mods)
    .filter((st) => marks[st.actor] === st.value)
    .map((st) => `${task.docKindId}:${st.actor}`)
    .filter((key) => !s.routeInsights.includes(key))

  // Коллега, мимо которого прошёл документ, это замечает. Отменённые отделом визы в маршрут не попадают.
  const offended = new Set(skipped.map((st) => st.actor).filter((a) => CONTENT.approverById.get(a)?.colleague))
  const skipTrust = CONTENT.balance.route.skipTrust

  s = {
    ...s,
    routeInsights: [...s.routeInsights, ...fresh],
    colleagues: s.colleagues.map((c) => (offended.has(c.id) ? { ...c, trust: Math.max(0, c.trust - skipTrust) } : c)),
    routeToday: { ...s.routeToday, insights: s.routeToday.insights + fresh.length },
  }
  if (!direct && s.kaizen.unlocks.includes('route.typical')) {
    s = { ...s, typicalRoutes: { ...s.typicalRoutes, [task.docKindId]: { ...marks } } }
    if (isStandardOwned(s, 'b3_routes')) s = followStandard(s)
  }

  const routeSkipped = skipped.map((st) => st.actor)
  if (direct || plan.kept.length === 0) {
    return closeTask(updateTask(s, taskId, { routeSkipped, routeStages: [] }), taskId)
  }

  // Каждая группа начинается, когда закончилась предыдущая. Согласующие работают с 9 до 18.
  const stages: RouteStage[] = []
  let cursor = absoluteMinute(s.dayIndex, s.tick)
  for (const group of plan.groups) {
    cursor = afterWorkMinutes(cursor, Math.max(...group.map((g) => g.minutes)))
    for (const g of group) stages.push({ actor: g.actor, until: cursor })
  }

  const wasteKept = plan.groups.flat().filter((g) => stepOf(task, g.actor)?.value === 'waste')
  const visits = { ...s.routeToday.wasteVisits }
  for (const g of wasteKept) visits[g.actor] = (visits[g.actor] ?? 0) + 1
  s = {
    ...s,
    routeToday: {
      ...s.routeToday,
      sent: s.routeToday.sent + 1,
      waitMinutes: s.routeToday.waitMinutes + plan.total,
      wasteMinutes: s.routeToday.wasteMinutes + wasteKept.reduce((a, g) => a + g.minutes, 0),
      wasteVisits: visits,
    },
  }
  return updateTask(s, taskId, { status: 'waiting', routeStages: stages, routeSkipped, waitUntilMinute: cursor })
}

/* ─── Закрытие документа и ошибки ─────────────────────────────────── */

function closeTask(state: SimState, taskId: string): SimState {
  let s = state
  const task = findTask(s, taskId)
  if (!task) return s

  // Неисправленные описки проекта + ошибки решений: не та суть, не то основание, нет основания.
  // Случай уже сыграл при подготовке ответа — здесь только то, что игрок выбрал сам.
  const errors = [...task.errors, ...decisionErrors(task)]

  let returnOnDay: number | null = null
  if (errors.length > 0) {
    const e = CONTENT.balance.error
    const [delay, afterDelay] = withRng(s, 'errors', (rng) => rng.range(e.returnAfterDaysMin, e.returnAfterDaysMax))
    s = afterDelay
    returnOnDay = s.dayIndex + delay
  }

  const inTime = !isOverdue(task, s.dayIndex)
  // Высвобожденные минуты — разница между тем, как было, и тем, как стало (ТЗ §9.2).
  // Переделка съедает эту разницу, а не увеличивает её.
  const released = Math.max(0, task.baselineMinutes - task.spentMinutes)

  s = updateTask(s, taskId, {
    status: 'closed',
    waitUntilMinute: null,
    closedOnDay: s.dayIndex,
    closedInTime: inTime,
    errors,
    returnOnDay,
  })

  return {
    ...s,
    closedToday: s.closedToday + 1,
    releasedMinutesToday: s.releasedMinutesToday + released,
  }
}

/* ─── Конец дня и следующий день ──────────────────────────────────── */

export function endDay(state: SimState): SimState {
  if (state.dayOver) return state
  let s = { ...state, dayOver: true }

  const kp = kaizenPointsFor({
    releasedMinutes: s.releasedMinutesToday,
    lossesClassified: s.routeToday.insights,
    citizensClosedInTime: s.tasks.filter((t) => t.closedOnDay === s.dayIndex && t.closedInTime).length,
    redTagsClosed: 0,
    reworks: s.reworksToday,
  })
  const mods = modifiersOf(s)
  const influence = Math.floor(mods.kpPassiveIncome)

  const metrics = buildDayMetrics(s, kp, influence)
  s = {
    ...s,
    history: [...s.history, metrics],
    kaizen: { ...s.kaizen, kp: s.kaizen.kp + kp, influence: s.kaizen.influence + influence },
    kpEarnedToday: kp,
  }
  return s
}

export function startNextDay(state: SimState): SimState {
  let s = state
  if (!s.dayOver) s = endDay(s)

  const diff = difficultyOf(s)
  const lastMetrics = s.history[s.history.length - 1]
  const overtime = lastMetrics?.overtimeMinutes ?? 0

  // Мури: расход за прошедший день, затем ночь.
  let stamina = drainForDay(s.stamina, {
    overtimeMinutes: overtime,
    interruptions: s.interruptionsToday,
    wipAtEnd: wip(s),
    closedWithCitizenOverdue: s.tasks.some((t) => t.closedOnDay === s.dayIndex && !t.closedInTime),
    overtimeScale: diff.overtimeScale,
  })
  stamina = recoverOvernight(stamina, minuteOfDay(s.tick))
  const wasFriday = s.weekday === 5
  if (wasFriday) stamina = recoverWeekend(stamina)

  // Наутро — благодарности за дела, закрытые вчера в срок и без ошибок. Немного сил возвращают.
  // Кому повезёт, решает номер документа, а не бросок: потоки ГПСЧ не сдвигаются.
  const cit = CONTENT.balance.citizens
  const thanked = s.tasks.filter((t) =>
    t.closedOnDay === s.dayIndex && t.closedInTime && t.errors.length === 0 &&
    (Math.imul(t.inNumber, 2654435761) >>> 0) % 1000 < cit.gratitudeChancePerGoodClose * 1000)
  stamina = Math.min(1, stamina + thanked.length * cit.gratitudeStamina)

  // S5 эродирует, если день прошёл без применения стандартов (ТЗ §7.4).
  const order = erodeOvernight(s.order, s.standardsFollowed > 0)

  const dayIndex = s.dayIndex + 1
  const weekday = (dayIndex % 5) + 1

  // Возвраты: ошибка, совершённая 1–3 дня назад, приходит сегодня (ТЗ §16.3).
  // baselineMinutes — «как было бы», свойство документа. Переделка его не раздувает:
  // она добавляется к фактически потраченному, а не к норме (иначе брак приносил бы очки).
  // Ошибки снимаются: документ вернулся с перечнем замечаний, переделка начинается с чистого листа,
  // и новый бросок решает, будет ли она такой же неудачной.
  const tasks = s.tasks.map((t) =>
    t.returnOnDay === dayIndex && t.status === 'closed'
      ? {
          ...t,
          status: 'returned' as const,
          closedOnDay: null,
          closedInTime: false,
          composed: false,
          propsChecked: false,
          returnReasons: t.errors.map((e) => e.kind),
          // Кого зря вычеркнули из маршрута — тот возвращается в него без отметки.
          routeMarks: Object.fromEntries(Object.entries(t.routeMarks).filter(([a]) =>
            !(t.routeSkipped.includes(a) && stepOf(t, a)?.value !== 'waste'))),
          routeStages: null,
          // Основание не по теме выбирается заново; верное остаётся.
          basisRef: t.errors.some((e) => e.kind === 'wrongBasis') ? null : t.basisRef,
          answerSentence: null,
          fixedSlips: [],
          errors: [],
          isRework: true,
          reworkCount: t.reworkCount + 1,
          returnOnDay: null,
        }
      : t,
  )

  // Эскалация граждан (ТЗ §11.2)
  const escalated = escalate({ ...s, tasks, dayIndex }, diff.escalationScale)

  // Кампания: глава задаётся планом дней. Песочница (глава задана явно): по старой длине глав.
  const chapter = CONTENT.campaign.chapters[s.chapterIndex]
  const planned = s.followPlan ? chapterIndexForDay(dayIndex) : null
  const dayInChapter = s.dayInChapter + 1
  const advanceChapter = planned !== null
    ? planned !== s.chapterIndex
    : !s.followPlan && chapter !== undefined && dayInChapter >= chapter.days
  const chapterIndex = planned ?? (advanceChapter
    ? Math.min(s.chapterIndex + 1, CONTENT.campaign.chapters.length - 1)
    : s.chapterIndex)

  return {
    ...escalated,
    chapterIndex,
    dayInChapter: advanceChapter ? 0 : dayInChapter,
    maxWipToday: myWip(escalated),
    relievedToday: {},
    dayIndex,
    weekday,
    tick: 0,
    dayOver: false,
    stamina,
    focus: morningFocus(stamina),
    order,
    flowMinutes: 0,
    inFlow: false,
    enteredFlowToday: false,
    minutes: [],
    interruptions: [],
    interruptionsToday: 0,
    ignoredToday: 0,
    pileUp: escalated.pileUp * CONTENT.balance.focus.pileUpOvernightDecay,
    arrivedToday: 0,
    closedToday: 0,
    reworksToday: escalated.tasks.filter((t) => t.status === 'returned').length,
    releasedMinutesToday: 0,
    kpEarnedToday: 0,
    standardsFollowed: 0,
    standardsViolated: 0,
    lastTaskId: null,
    stopwatch: null,
    routeToday: emptyRouteDay(),
    gratitudes: [...escalated.gratitudes, ...thanked.map((t) => t.id)],
  }
}

/**
 * Эскалация (ТЗ §11.2):
 *   день 15–29  повторное обращение — тот же человек, тон жёстче
 *   день 30+    жалоба в вышестоящий орган
 * Каждое — ровно один раз на дело. Человек не пишет одно и то же каждый день.
 */
function escalate(state: SimState, escalationScale: number): SimState {
  let s = state
  const c = CONTENT.balance.citizens
  const mods = modifiersOf(s)
  const repeatDay = Math.round(c.repeatAppealDay * escalationScale)
  const complaintDay = Math.round(c.complaintDay * escalationScale)

  const spawn = (task: Task, docKindId: string): void => {
    const citizen = CONTENT.citizenById.get(task.citizenId)
      ?? s.generatedCitizens.find((g) => g.id === task.citizenId)
      ?? { id: task.citizenId, name: task.citizenId, age: 0, portraitSet: 'p_unknown', authored: false }
    const source = {
      kind: 'generated' as const,
      citizen,
      body: task.body,
      subject: task.subject,
      docKindId,
      processError: null,
      keyPhrases: task.keyPhrases,
    }
    const next = makeTask(s, source, s.dayIndex)
    s = {
      ...s,
      tasks: [...s.tasks, { ...next, legalDeadlineDays: task.legalDeadlineDays }],
      nextTaskSeq: s.nextTaskSeq + 1,
      nextInNumber: s.nextInNumber + 1,
    }
  }

  for (const task of s.tasks) {
    if (task.status === 'closed') continue
    const days = waitingDays(task, s.dayIndex)

    if (!task.complaintSent && days >= complaintDay) {
      // Автоуведомление гражданина не отменяет жалобу, только повторные обращения.
      s = updateTask(s, task.id, { complaintSent: true, repeatSent: true })
      spawn(task, 'doc_zhaloba_povtornaya')
      continue
    }

    if (!task.repeatSent && days >= repeatDay) {
      const [fires, next] = withRng(s, 'citizens', (rng) => rng.chance(mods.repeatAppealScale))
      s = updateTask(next, task.id, { repeatSent: true })
      if (fires) spawn(task, task.docKindId)
    }
  }
  return s
}

/* ─── Публичная точка входа (ТЗ §17.3) ────────────────────────────── */

/**
 * tick(state, null)  — одна игровая минута простоя.
 * tick(state, input) — действие игрока; стоимость действия проживается миром поминутно.
 */
export function tick(state: SimState, input: PlayerInput | null): SimState {
  if (input === null) {
    if (state.dayOver) return state
    return advance(state, modifiersOf(state), {
      minutes: 1,
      category: state.tasks.some((t) => t.status !== 'closed') ? 'M5' : 'value',
      detail: 'idle',
    })
  }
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

export { overtimeMinutes }
