import { CONTENT, type DayDef } from '../content-api'
import type { Intervention } from './department'
import type { Decision } from './choices'
import type { Experiment } from './reflection'

/**
 * Прогресс кампании: где игрок в дне, что он сделал за прошедшие дни, какой у него ранг.
 * Хранится в сохранении рядом с состоянием симуляции.
 */

export type Phase = 'map' | 'briefing' | 'lesson' | 'morning' | 'work' | 'evening' | 'debrief' | 'kaizen' | 'epilogue'

type LessonHistory = {
  /** В сохранениях первой версии известен только лучший балл. */
  lessonFirst?: number | null
  lessonAttempts?: number
}

export type DayResult = LessonHistory & {
  decision?: Decision
  trialLimit?: number
  minutes?: number
  peakWip?: number
  leadDays?: number
  routePlan?: { sent: number; waitMinutes: number }
  stars: number
  goals: Record<string, boolean>
  va: number
  closed: number
  lessonScore: number | null
  minigames: Record<string, number>
  /** Тексты полученных наград — для календаря. */
  rewards: string[]
}

export type Ending = 'standard' | 'pilot' | 'reject'

/** Снимок на момент разбора, до изменения маршрута и очередей следующих дней. */
export type FlowEvidence = {
  inNumber: number
  worked: number
  wait: number | null
  revised: number | null
  applied: boolean
  score: number
}

export type Progress = LessonHistory & {
  flowEvidence?: FlowEvidence
  decision?: Decision
  trialLimit?: number
  intervention?: Intervention
  previousAttempt?: DayResult
  experiment?: Experiment
  version: 1
  /** Индекс текущего дня — совпадает с sim.dayIndex. */
  day: number
  phase: Phase
  /** Счёт практики сегодняшнего урока. */
  lessonScore: number | null
  /** Счёт мини-игр сегодняшнего дня; «dept» — узкое место, найденное на доске отдела. */
  minigames: Record<string, number>
  /** События дня, которые уже показаны: сцена не повторяется после перезагрузки. */
  shownEvents: string[]
  /** Лучший результат по номеру дня (1…12). */
  results: Record<string, DayResult>
  /** Накопленные за кампанию результаты мини-игр — для досье защиты. */
  bestScores: Record<string, number>
  ending: Ending | null
  finished: boolean
  /** Награды сегодняшнего дня уже начислены — повторный вход в итоги их не удваивает. */
  settled: boolean
}

export function initialProgress(): Progress {
  return {
    version: 1,
    day: 0,
    phase: 'map',
    lessonFirst: null,
    lessonAttempts: 0,
    lessonScore: null,
    minigames: {},
    shownEvents: [],
    results: {},
    bestScores: {},
    ending: null,
    finished: false,
    settled: false,
  }
}

/** Порядок фаз дня. Утренняя и вечерняя мини-игры — только если они есть в дне. */
export function phasesOf(day: DayDef): Phase[] {
  if (day.kind === 'finale') {
    return ['briefing', 'lesson', ...(day.mechanics.evening ? ['evening' as const] : []), 'debrief', 'epilogue', 'map']
  }
  return [
    'briefing',
    'lesson',
    ...(day.mechanics.morning ? ['morning' as const] : []),
    'work',
    ...(day.mechanics.evening ? ['evening' as const] : []),
    'debrief',
    ...(day.mechanics.hide.includes('kaizen') ? [] : ['kaizen' as const]),
    'map',
  ]
}

export function nextPhase(day: DayDef, phase: Phase): Phase {
  const list = phasesOf(day)
  if (phase === 'map') return list[0]!
  const i = list.indexOf(phase)
  return i < 0 || i >= list.length - 1 ? 'map' : list[i + 1]!
}

export function totalStars(p: Progress): number {
  return Object.values(p.results).reduce((a, r) => a + r.stars, 0)
}

export type Rank = { title: string; minStars: number; next: { title: string; minStars: number } | null }

export function rankOf(stars: number): Rank {
  const ranks = [...CONTENT.progression.ranks].sort((a, b) => a.minStars - b.minStars)
  let i = 0
  for (let k = 0; k < ranks.length; k++) if (stars >= ranks[k]!.minStars) i = k
  const cur = ranks[i]!
  const next = ranks[i + 1] ?? null
  return { title: cur.title, minStars: cur.minStars, next }
}

/** Переигровка оставляет лучшее: звёзды и цели — по максимуму, цифры — последнего прохождения. */
export function mergeResult(prev: DayResult | undefined, next: DayResult): DayResult {
  if (!prev) return next
  if (next.stars >= prev.stars) return next
  return { ...next, stars: prev.stars, goals: prev.goals, rewards: prev.rewards }
}

export type Reward = DayDef['rewards'][number]

/** Какие награды дня заработаны: по мини-игре (порог счёта) и по звёздам. */
export function rewardsEarned(day: DayDef, stars: number, minigames: Readonly<Record<string, number>>): Reward[] {
  return day.rewards.filter((r) => {
    if (r.when.stars !== undefined && stars < r.when.stars) return false
    if (r.when.minigame !== undefined) {
      const score = minigames[r.when.minigame]
      if (score === undefined || score < (r.when.minScore ?? 0)) return false
    }
    return true
  })
}

export function debriefTier(stars: number): 'high' | 'mid' | 'low' {
  if (stars >= 3) return 'high'
  if (stars === 2) return 'mid'
  return 'low'
}

/** Лучшие счета мини-игр за кампанию: защита берёт лучшее, что игрок показал. */
export function mergeBestScores(best: Readonly<Record<string, number>>, today: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = { ...best }
  for (const [k, v] of Object.entries(today)) out[k] = Math.max(out[k] ?? 0, v)
  return out
}
