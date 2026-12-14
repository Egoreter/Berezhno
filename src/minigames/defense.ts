import { CONTENT, t, type DefenseDef } from '../content-api'
import type { FlowEvidence } from '../campaign/progress'

/**
 * Защита проекта (день 12, ТЗ §4.7, §8.10). Устроена как бой: у вопроса — скепсис,
 * у карточки — сила. Сила не покупается: она считается из того, как игрок прошёл свои дни.
 * Сохранение и есть боезапас.
 */

export type DossierInput = {
  vaFirst: number | null
  vaBest: number | null
  leadFirst: number | null
  leadLast: number | null
  flow?: FlowEvidence
  reworksFirst: number
  reworksLast: number
  overdueFirst: number
  overdueLast: number
  stopwatchDone: boolean
  scores: Readonly<Partial<Record<'observation' | 'vsm' | 'fivewhys' | 'pokayoke' | 'dept', number>>>
  relieved: number | null
  standards: number
  kaizen: number
  inTime: number
  thanks: number
}

export type DossierEntry = { strength: number; raw: number }
export type Dossier = Readonly<Record<string, DossierEntry>>

/** 1 + число порогов, которые сырое значение перешагнуло. */
export function strengthOf(raw: number, thresholds: readonly number[]): number {
  return 1 + thresholds.filter((x) => raw >= x).length
}

const pct = (x: number): number => Math.round(x * 100)

/** Сырые значения метрик: проценты, разы, штуки — в тех единицах, в которых заданы пороги. */
function rawMetrics(i: DossierInput): Record<string, number> {
  const s = i.scores
  return {
    va: i.vaFirst !== null && i.vaBest !== null ? Math.max(0, pct(i.vaBest - i.vaFirst)) : 0,
    stopwatch: (i.stopwatchDone ? 50 : 0) + (s.observation ?? 0) * 50,
    vsm: (s.vsm ?? 0) * 100,
    leadTime: i.leadFirst && i.leadLast !== null ? Math.max(0, ((i.leadFirst - i.leadLast) / i.leadFirst) * 100) : 0,
    fivewhys: (s.fivewhys ?? 0) * 100,
    standards: i.standards,
    pokayoke: (s.pokayoke ?? 0) * 100,
    reworks: Math.max(0, i.reworksFirst - i.reworksLast),
    bottleneck: (s.dept ?? 0) * 50 + Math.min(i.relieved ?? 0, 5) * 10,
    kaizen: i.kaizen,
    citizens: i.inTime,
    overdue: Math.max(0, i.overdueFirst - i.overdueLast),
  }
}

export function buildDossier(def: DefenseDef, input: DossierInput): Dossier {
  const raw = rawMetrics(input)
  const out: Record<string, DossierEntry> = {}
  for (const [metric, value] of Object.entries(raw)) {
    out[metric] = { raw: value, strength: strengthOf(value, def.strength[metric] ?? []) }
  }
  return out
}

function flowSummary(flow?: FlowEvidence): string {
  if (!flow) return t('defense.noSheet')
  const unit = t('summary.units.min')
  const work = `№ ${flow.inNumber} · ${t('defense.work')} ${flow.worked} ${unit}`
  if (flow.wait === null) return work
  if (flow.revised === null) return `${work} · ${t('defense.route')} ${flow.wait} ${unit}`
  const status = t(flow.applied ? 'defense.applied' : 'defense.proposed')
  return `${work} · ${t('defense.forecast')} ${flow.wait} → ${flow.revised} ${unit} (${status})`
}

/** Подстановки для текста карточки: «Было {{vaFirst}} %…». */
export function cardVars(input: DossierInput): Record<string, string> {
  const s = input.scores
  return {
    vaFirst: input.vaFirst === null ? '—' : String(pct(input.vaFirst)),
    vaBest: input.vaBest === null ? '—' : String(pct(input.vaBest)),
    stopwatch: input.stopwatchDone ? t('defense.yes') : t('defense.no'),
    observation: String(pct(s.observation ?? 0)),
    flow: flowSummary(input.flow),
    vsm: String(pct(s.vsm ?? 0)),
    leadFirst: input.leadFirst?.toFixed(1) ?? '—',
    leadLast: input.leadLast?.toFixed(1) ?? '—',
    fivewhys: String(pct(s.fivewhys ?? 0)),
    standards: String(input.standards),
    pokayoke: String(pct(s.pokayoke ?? 0)),
    reworksFirst: String(input.reworksFirst),
    reworksLast: String(input.reworksLast),
    bottleneck: (s.dept ?? 0) >= 1 ? t('defense.yes') : t('defense.no'),
    relieved: String(input.relieved ?? '—'),
    kaizen: String(input.kaizen),
    inTime: String(input.inTime),
    thanks: String(input.thanks),
    overdueFirst: String(input.overdueFirst),
    overdueLast: String(input.overdueLast),
  }
}

export function fillTemplate(template: string, vars: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '—')
}

/* ─── Ход защиты ──────────────────────────────────────────────────── */

export type DefenseLogEntry = { questionId: string; cardId: string | null; result: PlayResult }
export type DefenseState = {
  qIndex: number
  trust: number
  pierced: string[]
  used: string[]
  log: DefenseLogEntry[]
  over: boolean
}
export type PlayResult = 'pierce' | 'weak' | 'miss' | 'used' | 'skip' | 'over'

export function startDefense(def: DefenseDef): DefenseState {
  return { qIndex: 0, trust: def.trust, pierced: [], used: [], log: [], over: false }
}

function settle(def: DefenseDef, s: DefenseState): DefenseState {
  return { ...s, over: s.trust <= 0 || s.qIndex >= def.questions.length }
}

/**
 * Карточка о том, о чём спросили, и сильнее скепсиса — вопрос пробит.
 * О том, но слабее — вопрос остаётся без ответа, доверие падает, разговор идёт дальше.
 * Не о том — доверие падает, вопрос остаётся. Каждая карточка — один раз.
 */
export function playCard(def: DefenseDef, dossier: Dossier, state: DefenseState, cardId: string): { state: DefenseState; result: PlayResult } {
  if (state.over) return { state, result: 'over' }
  const card = def.cards.find((c) => c.id === cardId)
  const q = def.questions[state.qIndex]
  if (!card || !q || state.used.includes(cardId)) return { state, result: 'used' }

  const used = [...state.used, cardId]
  const strength = dossier[card.metric]?.strength ?? 1
  let result: PlayResult
  let next: DefenseState
  if (q.accepts.includes(card.metric) && strength >= q.armor) {
    result = 'pierce'
    next = { ...state, used, pierced: [...state.pierced, q.id], qIndex: state.qIndex + 1 }
  } else if (q.accepts.includes(card.metric)) {
    result = 'weak'
    next = { ...state, used, trust: state.trust - 1, qIndex: state.qIndex + 1 }
  } else {
    result = 'miss'
    next = { ...state, used, trust: state.trust - 1 }
  }
  next = { ...next, log: [...state.log, { questionId: q.id, cardId, result }] }
  return { state: settle(def, next), result }
}

/** Промолчать — тоже ответ: доверие падает, вопрос остаётся без ответа. */
export function skipQuestion(def: DefenseDef, state: DefenseState): DefenseState {
  if (state.over) return state
  const q = def.questions[state.qIndex]
  return settle(def, {
    ...state,
    trust: state.trust - 1,
    qIndex: state.qIndex + 1,
    log: [...state.log, { questionId: q?.id ?? '', cardId: null, result: 'skip' }],
  })
}

export function defenseScore(def: DefenseDef, state: DefenseState): number {
  return Math.round((state.pierced.length / def.questions.length) * 100) / 100
}

export type DefenseOutcome = 'standard' | 'pilot' | 'reject'

export function outcomeOf(_def: DefenseDef, state: DefenseState): DefenseOutcome {
  const o = CONTENT.progression.defenseOutcomes
  if (state.pierced.length >= o.standard) return 'standard'
  if (state.pierced.length >= o.pilot) return 'pilot'
  return 'reject'
}
