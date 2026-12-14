import { CONTENT, chapterIndexForDay } from '../content-api'
import { makeRng, seedAllStreams, withRng } from './rng'
import type { Difficulty, FileEntry, FolderEntry, RouteDay, SimState, Task } from './types'
import { erodeOvernight, startingOrder } from './order'
import { drainForDay, recoverOvernight, recoverWeekend, startingStamina } from './fatigue'
import { morningFocus } from './focus'
import { modifiersOf } from './kaizen'
import { stepOf, waitingDays, wip } from './tasks'
import { buildDayMetrics, kaizenPointsFor } from './metrics'
import { makeTask, pickSource } from './generator'
import { releasePlanned } from './morning'
import { minuteOfDay } from './time'
import { myWip, updateTask } from './workflow'

export function difficultyOf(state: SimState) {
  return CONTENT.balance.difficulty[state.difficulty] ?? CONTENT.balance.difficulty['standard']!
}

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
  // Считаем новые возвраты, а не весь накопившийся остаток на переделке.
  const returning = new Set(s.tasks.filter((t) => t.returnOnDay === dayIndex && t.status === 'closed'))
  const tasks = s.tasks.map((t) =>
    returning.has(t)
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

  return releasePlanned({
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
    reworksToday: returning.size,
    releasedMinutesToday: 0,
    kpEarnedToday: 0,
    standardsFollowed: 0,
    standardsViolated: 0,
    lastTaskId: null,
    stopwatch: null,
    routeToday: emptyRouteDay(),
    gratitudes: [...escalated.gratitudes, ...thanked.map((t) => t.id)],
  })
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
