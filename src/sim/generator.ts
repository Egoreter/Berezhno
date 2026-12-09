import { CONTENT, type AppealDef, type CitizenDef } from '../content-api'
import type { Rng } from './rng'
import type { SimState, Task } from './types'
import { baselineMinutes } from './tasks'

/**
 * ТЗ §12.3. Обращение — всегда лицо: имя, возраст, портрет, одна конкретная нужда.
 * Сначала расходуются прописанные вручную, потом собираются из блоков.
 */

export type GeneratedCitizen = CitizenDef

function pickName(rng: Rng): { name: string; male: boolean } {
  const g = CONTENT.generator
  const male = rng.chance(0.45)
  const surname = rng.pick(g.surnames)
  // Фамилия согласуется с полом: Ерофеев → Ерофеева, Тыртышный → Тыртышная, Черных не меняется.
  const adjusted = male
    ? surname.endsWith('а') ? surname.slice(0, -1) : surname
    : /(ов|ев|ёв|ин)$/.test(surname) ? `${surname}а` : surname.endsWith('ый') ? `${surname.slice(0, -2)}ая` : surname
  const first = male ? rng.pick(g.namesM) : rng.pick(g.namesF)
  const patronymic = male ? rng.pick(g.patronymicsM) : rng.pick(g.patronymicsF)
  return { name: `${adjusted} ${first} ${patronymic}`, male }
}

export function generateCitizen(rng: Rng, dayIndex: number): GeneratedCitizen {
  const { name, male } = pickName(rng)
  const age = rng.range(19, 88)
  const stageBucket = rng.int(6) + 1
  return {
    id: `gen_${dayIndex}_${rng.int(1_000_000).toString(36)}`,
    name,
    age,
    birthYear: 2026 - age,
    portraitSet: `p_${male ? 'm' : 'f'}_${stageBucket}`,
    authored: false,
    address: `${rng.pick(CONTENT.generator.streets)}, д. ${rng.range(1, 74)}${rng.chance(0.75) ? `, кв. ${rng.range(1, 180)}` : ''}`,
    channel: rng.pick(CONTENT.generator.channels),
  }
}

/** Текст собирается из блоков и обязан читаться как настоящий (ТЗ §12.3). */
export function generateBody(rng: Rng): {
  body: string
  subject: string
  docKindId: string
  processError: string | null
  keyPhrases: string[]
} {
  const g = CONTENT.generator
  const opening = rng.pick(g.openings)
  const problem = rng.pick(g.problems)
  const circumstance = rng.pick(g.circumstances)
  const done = rng.pick(g.done)
  const closing = rng.pick(g.closings)
  const processError = rng.chance(0.35) ? rng.pick(g.processErrors) : null

  const parts = [opening, problem.text, circumstance, done, closing.text].filter(Boolean)
  return {
    body: parts.join(' '),
    subject: problem.subject,
    docKindId: problem.docKindId,
    processError,
    // Суть — сама проблема. Вежливое «прошу рассмотреть» в начале и в конце — не она.
    keyPhrases: [problem.text],
  }
}

export type NewTaskSource =
  | { kind: 'authored'; appeal: AppealDef; citizen: CitizenDef }
  | { kind: 'generated'; citizen: GeneratedCitizen; body: string; subject: string; docKindId: string; processError: string | null; keyPhrases: readonly string[] }

/** Следующее прописанное обращение по сюжету, если такое есть и его черёд. */
function nextAuthored(state: SimState): AppealDef | null {
  const used = new Set(state.usedAppealIds)
  const candidates = CONTENT.appeals.filter((a) => !used.has(a.id))
  if (candidates.length === 0) return null

  // Сквозные линии идут по шагам и не обгоняют сами себя.
  const byStoryline = new Map<string, number>()
  for (const a of CONTENT.appeals) {
    if (!used.has(a.id)) continue
    const c = CONTENT.citizenById.get(a.citizenId)
    if (c?.storyline) byStoryline.set(c.storyline, Math.max(byStoryline.get(c.storyline) ?? 0, a.storylineStep ?? 0))
  }

  for (const a of candidates) {
    const c = CONTENT.citizenById.get(a.citizenId)
    if (!c?.storyline) return a
    const done = byStoryline.get(c.storyline) ?? 0
    if ((a.storylineStep ?? 1) === done + 1) return a
  }
  return candidates.find((a) => !CONTENT.citizenById.get(a.citizenId)?.storyline) ?? null
}

export function pickSource(state: SimState, rng: Rng): NewTaskSource {
  // Прописанные вручную идут чаще в начале кампании — там сюжет, а не фон.
  const authoredChance = state.chapterIndex <= 1 ? 0.55 : 0.3
  if (rng.chance(authoredChance)) {
    const appeal = nextAuthored(state)
    const citizen = appeal ? CONTENT.citizenById.get(appeal.citizenId) : undefined
    if (appeal && citizen) return { kind: 'authored', appeal, citizen }
  }
  const citizen = generateCitizen(rng, state.dayIndex)
  const gen = generateBody(rng)
  return { kind: 'generated', citizen, ...gen }
}

export function makeTask(state: SimState, source: NewTaskSource, registeredDay: number): Task {
  const seq = state.nextTaskSeq
  const inNumber = state.nextInNumber

  const common = {
    id: `task_${seq}`,
    inNumber,
    registeredDay,
    status: 'new' as const,
    hasRead: false,
    basisRef: null,
    composed: false,
    templateUsedId: null,
    propsChecked: false,
    registered: false,
    answerSentence: null,
    errors: [],
    fixedSlips: [],
    returnReasons: [],
    reworkCount: 0,
    returnOnDay: null,
    isRework: false,
    repeatSent: false,
    complaintSent: false,
    routeIndex: 0,
    routeMarks: {},
    routeStages: null,
    routeSkipped: [],
    waitUntilMinute: null,
    spentMinutes: 0,
    closedOnDay: null,
    closedInTime: false,
  }

  if (source.kind === 'authored') {
    const { appeal, citizen } = source
    const kind = CONTENT.docKindById.get(appeal.docKindId)
    return {
      ...common,
      docKindId: appeal.docKindId,
      citizenId: citizen.id,
      appealId: appeal.id,
      subject: appeal.subject,
      body: appeal.body,
      requiredDocs: appeal.requiredDocs,
      keyPhrases: appeal.keyPhrases,
      legalDeadlineDays: appeal.legalDeadlineDays,
      baselineMinutes: baselineMinutes({ base: 'composeWithoutTemplate', scale: (kind?.baseMinutes ?? 22) / 22 }),
    }
  }

  const kind = CONTENT.docKindById.get(source.docKindId)
  return {
    ...common,
    docKindId: source.docKindId,
    citizenId: source.citizen.id,
    appealId: null,
    subject: source.subject,
    body: source.body,
    requiredDocs: [],
    keyPhrases: source.keyPhrases,
    legalDeadlineDays: CONTENT.balance.citizens.legalDeadlineDays,
    baselineMinutes: baselineMinutes({ base: 'composeWithoutTemplate', scale: (kind?.baseMinutes ?? 22) / 22 }),
  }
}

/** Реестр граждан, встреченных в прохождении: прописанные + сгенерированные. */
export function citizenLookup(state: SimState): Map<string, CitizenDef> {
  const map = new Map<string, CitizenDef>(CONTENT.citizens.map((c) => [c.id, c]))
  for (const c of state.generatedCitizens) map.set(c.id, c)
  return map
}
