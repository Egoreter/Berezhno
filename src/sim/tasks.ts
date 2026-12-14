import { CONTENT } from '../content-api'
import type { RouteStepDef } from '../content-api/schema'
import type { DocError, DocErrorKind, DraftField, MinuteCategory, OrderState, RouteMark, SimState, Task } from './types'
import { effective } from './order'
import { focusMultiplier, flowMultiplier } from './focus'
import { fatigueMultiplier, band } from './fatigue'
import { extraMinutes, mult, type Modifiers } from './kaizen'
import { absoluteMinute, calendarDaysBetween } from './time'

/**
 * ТЗ §8.1, §16.1, §16.2, §16.3.
 * Жизненный цикл документа, стоимость действий, ошибки и переделки.
 */

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

/** M_порядок = 2.2 − 1.4 × S2_эфф (ТЗ §16.1). */
export function orderMultiplier(order: OrderState): number {
  const m = CONTENT.balance.actionMultipliers.order
  const raw = m.intercept - m.slope * effective(order, 's2')
  return Math.min(m.max, Math.max(m.min, raw))
}

export type CostOptions = {
  /** Ключ в balance.baseMinutes. */
  base: keyof typeof CONTENT.balance.baseMinutes | string
  /** Цель для множителей дерева кайдзена. */
  target?: string
  /** Множитель поверх базы: шаблон, батч и т.п. */
  scale?: number
  /** Порядок не влияет (например, ожидание чужой визы). */
  ignoreOrder?: boolean
}

/**
 * t_факт = t_база × M_порядок × M_фокус × M_усталость × M_улучшения.
 * Округление вверх до минуты — тик неделим (ТЗ §17.3).
 */
export function actionMinutes(state: SimState, mods: Modifiers, opts: CostOptions): number {
  const base = CONTENT.balance.baseMinutes[opts.base as string] ?? 1
  const target = opts.target ?? (opts.base as string)

  const mOrder = opts.ignoreOrder ? 1 : orderMultiplier(state.order)
  const mFocus = focusMultiplier(state.focus)
  const mFatigue = fatigueMultiplier(state.stamina) * band(state.stamina).actionMultiplier
  const mNodes = mult(mods, target)
  const mFlow = state.inFlow ? flowMultiplier() : 1

  const raw = base * (opts.scale ?? 1) * mOrder * mFocus * mFatigue * mNodes * mFlow
  return Math.max(1, Math.ceil(raw + extraMinutes(mods, target)))
}

/**
 * Сколько заняло бы то же действие при идеальном порядке и свежей голове.
 * Разница между этим и t_факт — не работа, а потеря, и она должна попадать
 * на полосу дня как потеря, а не как ценность (ТЗ §7.1, столп 1).
 */
export function idealMinutes(state: SimState, mods: Modifiers, opts: CostOptions): number {
  const base = CONTENT.balance.baseMinutes[opts.base as string] ?? 1
  const target = opts.target ?? (opts.base as string)
  // Состояние головы — часть работы, а не потеря. Бардак — потеря.
  const mFocus = focusMultiplier(state.focus)
  const mFatigue = fatigueMultiplier(state.stamina) * band(state.stamina).actionMultiplier
  const mNodes = mult(mods, target)
  const mFlow = state.inFlow ? flowMultiplier() : 1
  const raw = base * (opts.scale ?? 1) * mFocus * mFatigue * mNodes * mFlow
  return Math.max(1, Math.ceil(raw + extraMinutes(mods, target)))
}

/** «Как было бы» — для высвобожденных минут в §9.2. Без улучшений и без потока. */
export function baselineMinutes(opts: CostOptions): number {
  const base = CONTENT.balance.baseMinutes[opts.base as string] ?? 1
  const m = CONTENT.balance.actionMultipliers.order
  const startS2 = CONTENT.balance.order.start.s2 * (CONTENT.balance.order.effBase + CONTENT.balance.order.effSlope * CONTENT.balance.order.start.s5)
  const mOrder = opts.ignoreOrder ? 1 : Math.min(m.max, Math.max(m.min, m.intercept - m.slope * startS2))
  return Math.max(1, Math.ceil(base * (opts.scale ?? 1) * mOrder))
}

/* ─── Ошибки (ТЗ §16.3) ───────────────────────────────────────────── */

export function errorProbability(state: SimState, mods: Modifiers): number {
  const e = CONTENT.balance.error
  const p =
    e.base +
    e.focusWeight * (1 - clamp01(state.focus)) +
    e.s4Weight * (1 - effective(state.order, 's4')) +
    e.staminaWeight * (1 - clamp01(state.stamina)) +
    band(state.stamina).errorDelta +
    mods.errorDelta
  return Math.max(e.min, p)
}

/** Только код. Формулировка живёт в content/ui/strings.ru.json → errors.* (ТЗ §17.2). */
export function describeError(kind: DocErrorKind): DocError {
  return { kind }
}

/**
 * Описки в проекте ответа: бросок при подготовке, по p_ошибки. Они видны на листе —
 * их ловит внимательный взгляд или проверка реквизитов. Не заметил — вернётся через 1–3 дня.
 */
export const DRAFT_SLIPS: Readonly<Record<DraftField, DocErrorKind>> = {
  addressee: 'wrongAddressee',
  date: 'wrongDate',
  attachment: 'missingAttachment',
}

/** Устройства, защищающие конкретное поле, а не все реквизиты сразу. */
export const DRAFT_DEVICES: Readonly<Record<DraftField, string>> = {
  addressee: 'd_addr',
  date: 'd_date',
  attachment: 'd_attach',
}

export function slipFields(task: Task): DraftField[] {
  const kind = CONTENT.docKindById.get(task.docKindId)
  return kind?.requiredProps.includes('attachments') ? ['addressee', 'date', 'attachment'] : ['addressee', 'date']
}

/* ─── Суть вопроса и основание (ТЗ §8.1) ──────────────────────────── */

/** Письмо по фразам. Новая фраза — после точки и пробела с заглавной: «д. 14» не рвётся. */
export function sentencesOf(body: string): string[] {
  return body.split(/(?<=[.!?…])\s+(?=[«"(А-ЯЁA-Z])/).filter((x) => x.trim().length > 0)
}

/** Отмеченная фраза — та, в которой человек просит, а не рассказывает обстоятельства. */
export function asksFor(task: Task, sentence: number | null): boolean {
  if (task.keyPhrases.length === 0) return true
  const s = sentence === null ? undefined : sentencesOf(task.body)[sentence]
  if (!s) return false
  return task.keyPhrases.some((k) => s.includes(k) || (s.length > 8 && k.includes(s.trim())))
}

export function requestSentences(task: Task): number[] {
  return sentencesOf(task.body).map((_, i) => i).filter((i) => asksFor(task, i))
}

export function canMarkRequest(state: SimState, task: Task): boolean {
  if (task.status === 'waiting' || task.status === 'closed') return false
  if (!task.composed) return true
  return !!state.devices?.some((id) => id === 'd_phrase' || id === 'd_checklist' || id === 'd_double')
}

/** Основание выбрано и относится к вопросу. Пункт не по теме — тоже возврат. */
export function basisFits(task: Task): boolean {
  if (!task.basisRef) return true
  const kind = CONTENT.docKindById.get(task.docKindId)
  if (!kind || kind.basisClauses.length === 0) return true
  const [reg, clause] = task.basisRef.split('#')
  return reg === kind.legalBasis && kind.basisClauses.includes(clause ?? '')
}

/** Ошибки решений игрока, а не броска: проверяются при отправке. */
export function decisionErrors(task: Task): DocError[] {
  const out: DocError[] = []
  const kind = CONTENT.docKindById.get(task.docKindId)
  if (kind?.requiredProps.includes('basis') && !task.basisRef) out.push(describeError('missingProp'))
  if (!basisFits(task)) out.push(describeError('wrongBasis'))
  if (!asksFor(task, task.answerSentence)) out.push(describeError('wrongQuestion'))
  if (task.routeSkipped.some((a) => stepOf(task, a)?.value !== 'waste')) out.push(describeError('missingApproval'))
  return out
}

/* ─── Маршрут согласования (ТЗ §7.1 M2/M4, §18.1) ─────────────────── */

export function stepOf(task: Task, actor: string): RouteStepDef | undefined {
  return CONTENT.docKindById.get(task.docKindId)?.route.find((s) => s.actor === actor)
}

/** Форма и симуляция используют одни ограничения мастерской. */
export function allowsBasis(state: SimState, task: Task, regulation: string, clause: string): boolean {
  if (!state.devices?.includes('d_basis')) return true
  const kind = CONTENT.docKindById.get(task.docKindId)
  return kind?.legalBasis === regulation && kind.basisClauses.includes(clause)
}

export function pinnedStep(state: SimState, task: Task, actor: string): boolean {
  return !!state.devices?.includes('d_route') && stepOf(task, actor)?.value !== 'waste'
}

export function sendBlock(state: SimState, task: Task, mods: Modifiers, direct: boolean): 'attachment' | 'route' | null {
  if (state.devices?.includes('d_attach') && task.errors.some((e) => e.kind === 'missingAttachment')) return 'attachment'
  if (direct && routeOf(task, mods).some((step) => pinnedStep(state, task, step.actor))) return 'route'
  return null
}

/**
 * Маршрут «как принято» для этого документа. Привычные визы, которые отдел отменил
 * («Сокращение визы», «Изменение регламента»), из него уже убраны — по одной на каждое очко routeSteps.
 */
export function routeOf(task: Task, mods: Modifiers): RouteStepDef[] {
  let cut = mods.routeStepsRemoved
  return (CONTENT.docKindById.get(task.docKindId)?.route ?? []).filter((s) => !(s.value === 'waste' && cut-- > 0))
}

/** Разметка игрока поверх типового маршрута (узел b3), если он куплен. */
export function routeMarksOf(state: SimState, task: Task): Readonly<Record<string, RouteMark>> {
  const typical = state.kaizen.unlocks.includes('route.typical') ? state.typicalRoutes[task.docKindId] : undefined
  const marks = typical ? { ...typical, ...task.routeMarks } : task.routeMarks
  if (!state.devices?.includes('d_route') || task.status === 'waiting' || task.status === 'closed') return marks
  // Закрепление действует и на старый шаблон, но уже отправленные визы не переписывает.
  return Object.fromEntries(Object.entries(marks).filter(([actor, mark]) =>
    mark !== 'waste' || stepOf(task, actor)?.value === 'waste'))
}

/**
 * Сколько рабочих минут документ пролежит у согласующего: его обычный срок плюс очередь —
 * всё, что сейчас лежит у него от игрока. Так рождается узкое место.
 */
export function approvalMinutes(state: SimState, mods: Modifiers, actor: string): number {
  const base = CONTENT.approverById.get(actor)?.approvalMinutes ?? 0
  return Math.round((base + queueAt(state, actor) * CONTENT.balance.route.queueMinutesPerDoc) * mult(mods, 'wait'))
}

/** Сколько документов игрока лежит у согласующего прямо сейчас. */
export function queueAt(state: SimState, actor: string): number {
  const now = absoluteMinute(state.dayIndex, state.tick)
  return state.tasks.filter((t) => t.status === 'waiting' && currentApprovers(t, now).includes(actor)).length
}

/** У кого документ сейчас: ближайшая незавершённая группа маршрута. */
export function currentApprovers(task: Task, now: number): string[] {
  const ahead = (task.routeStages ?? []).filter((st) => st.until > now)
  if (ahead.length === 0) return []
  const next = Math.min(...ahead.map((st) => st.until))
  return ahead.filter((st) => st.until === next).map((st) => st.actor)
}

export type RoutePlan = {
  kept: RouteStepDef[]
  skipped: RouteStepDef[]
  /** Группы, которые идут одновременно. Без параллельного согласования в каждой по одному. */
  groups: { actor: string; minutes: number }[][]
  total: number
}

/** Что будет, если отправить сейчас: кто остаётся в маршруте и сколько ждать. */
export function planRoute(state: SimState, task: Task, mods: Modifiers): RoutePlan {
  const marks = routeMarksOf(state, task)
  const route = routeOf(task, mods)
  const kept = route.filter((s) => marks[s.actor] !== 'waste')
  const skipped = route.filter((s) => marks[s.actor] === 'waste')
  // Без «Параллельного согласования» — строго по цепочке (Регламент взаимодействия, п. 2.9).
  const parallel = state.kaizen.unlocks.includes('route.parallel')
  const groups: RoutePlan['groups'] = []
  let open = false
  for (const s of kept) {
    const step = { actor: s.actor, minutes: approvalMinutes(state, mods, s.actor) }
    if (parallel && s.canParallel && open) groups[groups.length - 1]!.push(step)
    else groups.push([step])
    open = parallel && s.canParallel
  }
  const total = groups.reduce((a, g) => a + Math.max(...g.map((x) => x.minutes)), 0)
  return { kept, skipped, groups, total }
}

/* ─── Просрочка граждан (ТЗ §11.2) ────────────────────────────────── */

export function waitingDays(task: Task, currentDayIndex: number): number {
  return Math.max(0, calendarDaysBetween(task.registeredDay, currentDayIndex))
}

export function isOverdue(task: Task, currentDayIndex: number): boolean {
  if (task.status === 'closed') return false
  return waitingDays(task, currentDayIndex) > task.legalDeadlineDays
}

export function openTasks(state: SimState): Task[] {
  return state.tasks.filter((t) => t.status !== 'closed')
}

export { inMyWork, wip } from './wip'

/* ─── Классификация минут (ТЗ §7.1) ───────────────────────────────── */

export const CATEGORY_OF_ACTION: Readonly<Record<string, MinuteCategory>> = {
  wait: 'M5',
  scanFeed: 'M6',
  readAppeal: 'value',
  openFile: 'M6',
  search: 'M6',
  findRegulation: 'M6',
  findContact: 'M6',
  compose: 'value',
  checkProps: 'value',
  register: 'value',
  sendVisa: 'value',
  sign: 'value',
  rework: 'M7',
  transferData: 'M3',
  walk: 'M3',
  tidy: 'value',
  navigate: 'M6',
  reorientation: 'M6',
  interruption: 'M2',
  visaWait: 'M2',
  reformat: 'M4',
  extraCopy: 'M1',
  routineBelowGrade: 'M8',
}
