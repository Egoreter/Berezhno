import { CONTENT } from '../content-api'
import { withRng, type Rng } from './rng'
import type { Interruption, InterruptionKind, MinuteCategory, SimState } from './types'
import { applyInterruption, flowMinutesRequired, flowThreshold, isIgnorable, regen, reorientationMinutes } from './focus'
import { chapterArrivalScale, lambda, type FlowShaping } from './flow'
import type { Modifiers } from './kaizen'
import { actionMinutes, idealMinutes } from './tasks'
import { makeTask, pickSource } from './generator'
import { deliverIncoming } from './morning'
import { absoluteMinute, isHardEnd } from './time'
import { closeTask, findTask } from './workflow'
import { difficultyOf, endDay } from './day'

/**
 * ТЗ §17.3. Ядро — чистая функция. Никаких побочных эффектов, никакого обращения
 * к системному времени, никакого Math.random. Только seeded PRNG из состояния.
 */

const INTERRUPTION_KINDS: readonly InterruptionKind[] = [
  'chat', 'mail', 'phone', 'colleague', 'urgentTask', 'meeting',
]

function shapingOf(mods: Modifiers, state: SimState): FlowShaping {
  const chapter = CONTENT.campaign.chapters[state.chapterIndex]
  const eventScale = chapter?.crisis ? CONTENT.balance.flow.kEvent.crisis : CONTENT.balance.flow.kEvent.normal
  return { ...mods.shaping, eventScale }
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
    s = deliverIncoming({
      ...s,
      nextTaskSeq: s.nextTaskSeq + 1,
      nextInNumber: s.nextInNumber + 1,
      usedAppealIds: source.kind === 'authored' ? [...s.usedAppealIds, source.appeal.id] : s.usedAppealIds,
      generatedCitizens: source.kind === 'generated' ? [...s.generatedCitizens, source.citizen] : s.generatedCitizens,
    }, task)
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

export function advance(state: SimState, mods: Modifiers, opts: AdvanceOpts): SimState {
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

export function splitWork(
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
export function reorientIfSwitched(state: SimState, mods: Modifiers, taskId: string | null): SimState {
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

export function cost(state: SimState, mods: Modifiers, base: string, target?: string, scale?: number): number {
  return actionMinutes(state, mods, { base, target: target ?? base, scale: scale ?? 1 })
}
