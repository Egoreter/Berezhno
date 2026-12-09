import { create } from 'zustand'
import { CONTENT, dayAt, type DayDef } from '../content-api'
import { createInitialState, Metrics, type SimState } from '../sim'
import { useGame } from './store'
import {
  initialProgress, nextPhase, mergeResult, mergeBestScores, rewardsEarned,
  type DayResult, type Phase, type Progress,
} from '../campaign/progress'
import { evaluateGoals, starsOf } from '../campaign/goals'
import type { SaveData } from '../net/save'

/**
 * Ход кампании поверх симуляции: календарь → планёрка → урок → (утро) → день → (вечер)
 * → итоги → кайдзен-час → календарь. Симуляция не знает о фазах — она знает только дни.
 */

export type User = { login: string; displayName: string; role: 'player' | 'admin' }

type Store = {
  progress: Progress
  /** Состояние на начало дня — для «Начать день заново». */
  dayStart: SimState | null
  user: User | null
  /** offline — собранная в один файл версия без сервера: сохранение в браузере. */
  mode: 'loading' | 'auth' | 'ready'
  offline: boolean
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  /** Итоги, посчитанные на входе в фазу итогов: звёзды и награды показываются из них. */
  lastResult: (DayResult & { day: number; rewardTexts: string[] }) | null

  setUser: (u: User | null) => void
  setMode: (m: Store['mode'], offline?: boolean) => void
  setSaveState: (s: Store['saveState']) => void
  apply: (save: SaveData | null) => void
  snapshot: () => SaveData
  startDay: () => void
  /** Следующая фаза дня. from — фаза, из которой зовут: повторный вызов (двойной щелчок, StrictMode) ничего не делает. */
  advance: (from: Phase) => void
  recordLesson: (score: number) => void
  recordMinigame: (id: string, score: number) => void
  markEvent: (id: string) => void
  restartDay: () => void
  newCampaign: () => void
  setEnding: (e: NonNullable<Progress['ending']>) => void
}

const START_SEED = 20260908

export function currentDay(): DayDef | null {
  return dayAt(useGame.getState().sim.dayIndex)
}

/** Фазы свободного режима после кампании: урока и целей нет. */
function nextFreePhase(phase: Phase): Phase {
  const order: Phase[] = ['work', 'debrief', 'kaizen', 'map']
  if (phase === 'map') return 'work'
  return order[order.indexOf(phase) + 1] ?? 'map'
}

export const useCampaign = create<Store>((set, get) => ({
  progress: initialProgress(),
  dayStart: null,
  user: null,
  mode: 'loading',
  offline: false,
  saveState: 'idle',
  lastResult: null,

  setUser: (user) => set({ user }),
  setMode: (mode, offline) => set((s) => ({ mode, offline: offline ?? s.offline })),
  setSaveState: (saveState) => set({ saveState }),

  apply: (save) => {
    if (!save) {
      useGame.getState().restart(START_SEED, 'standard')
      set({ progress: initialProgress(), dayStart: null, lastResult: null })
      return
    }
    useGame.getState().load(save.sim)
    set({ progress: save.progress, dayStart: save.dayStart, lastResult: null })
  },

  snapshot: () => {
    const sim = useGame.getState().sim
    const s = get()
    return { sim, dayStart: s.dayStart ?? sim, progress: s.progress }
  },

  startDay: () => {
    const g = useGame.getState()
    const day = currentDay()
    for (const nodeId of day?.grants ?? []) g.dispatch({ t: 'grant', nodeId })
    const sim = useGame.getState().sim
    set((s) => ({
      dayStart: sim,
      lastResult: null,
      progress: {
        ...s.progress,
        day: sim.dayIndex,
        phase: day ? nextPhase(day, 'map') : nextFreePhase('map'),
        lessonScore: null,
        minigames: {},
        shownEvents: [],
        settled: false,
      },
    }))
    g.prepareDay()
  },

  advance: (from) => {
    const day = currentDay()
    const p = get().progress
    if (p.phase !== from) return
    const next = day ? nextPhase(day, p.phase) : nextFreePhase(p.phase)

    if (next === 'debrief') settleDay(day)
    if (next === 'map') {
      const g = useGame.getState()
      // День закончен: симуляция переходит к следующему, календарь показывает новый.
      if (!g.sim.dayOver) g.finishDay()
      g.nextDay()
      const finished = p.finished || (day?.kind === 'finale')
      set((s) => ({ progress: { ...s.progress, phase: 'map', day: useGame.getState().sim.dayIndex, finished } }))
      return
    }
    set((s) => ({ progress: { ...s.progress, phase: next } }))
  },

  recordLesson: (score) => {
    const p = get().progress
    // Зачёт практики — небольшой бонус очков, один раз за день: в момент, когда счёт впервые дорос до зачёта.
    const pass = CONTENT.progression.lessonPass
    if ((p.lessonScore ?? 0) < pass && score >= pass && CONTENT.progression.lessonPassKp > 0) {
      useGame.getState().dispatch({ t: 'bonusKp', amount: CONTENT.progression.lessonPassKp })
    }
    set((s) => ({ progress: { ...s.progress, lessonScore: Math.max(score, s.progress.lessonScore ?? 0) } }))
  },

  recordMinigame: (id, score) =>
    set((s) => ({ progress: { ...s.progress, minigames: { ...s.progress.minigames, [id]: Math.max(score, s.progress.minigames[id] ?? 0) } } })),

  markEvent: (id) =>
    set((s) => (s.progress.shownEvents.includes(id) ? s : { progress: { ...s.progress, shownEvents: [...s.progress.shownEvents, id] } })),

  restartDay: () => {
    const start = get().dayStart
    if (!start) return
    const day = currentDay()
    useGame.getState().load(start)
    useGame.getState().prepareDay()
    // Начало дня записано до урока — зачёт практики не должен пропасть вместе с переигранным днём.
    const { lessonScore } = get().progress
    if (lessonScore !== null && lessonScore >= CONTENT.progression.lessonPass && CONTENT.progression.lessonPassKp > 0) {
      useGame.getState().dispatch({ t: 'bonusKp', amount: CONTENT.progression.lessonPassKp })
    }
    // Урок уже пройден — день начинается с утренней мини-игры или сразу с работы.
    const first = day ? nextPhase(day, 'lesson') : 'work'
    set((s) => ({
      lastResult: null,
      progress: { ...s.progress, phase: first, minigames: {}, shownEvents: [], settled: false },
    }))
  },

  newCampaign: () => {
    useGame.getState().restart(START_SEED, 'standard')
    set({ progress: initialProgress(), dayStart: null, lastResult: null })
  },

  setEnding: (ending) => set((s) => ({ progress: { ...s.progress, ending } })),
}))

/**
 * Итоги дня: цели с final = true, звёзды, награды. Награды применяются один раз —
 * повторный вход в итоги после перезагрузки страницы ничего не начисляет заново.
 */
function settleDay(day: DayDef | null): void {
  const g = useGame.getState()
  const { progress } = useCampaign.getState()
  if (!day) {
    useCampaign.setState({ lastResult: null })
    return
  }
  const sim = g.sim
  const statuses = evaluateGoals(day.goals, { sim, final: true, minigames: progress.minigames, lessonScore: progress.lessonScore })
  const stars = starsOf(statuses)
  const rewards = rewardsEarned(day, stars, progress.minigames)
  if (!progress.settled) {
    for (const r of rewards) {
      if (r.grant) g.dispatch({ t: 'grant', nodeId: r.grant })
      if (r.kp) g.dispatch({ t: 'bonusKp', amount: r.kp })
    }
  }
  const after = useGame.getState().sim
  const result: DayResult = {
    stars,
    goals: Object.fromEntries(statuses.map((st) => [st.id, st.done])),
    va: Metrics.valueShare(after.minutes),
    closed: after.tasks.filter((x) => x.closedOnDay === after.dayIndex).length,
    lessonScore: progress.lessonScore,
    minigames: progress.minigames,
    rewards: rewards.map((r) => r.text),
  }
  const key = String(day.number)
  useCampaign.setState((s) => ({
    lastResult: { ...result, day: day.number, rewardTexts: result.rewards },
    progress: {
      ...s.progress,
      settled: true,
      results: { ...s.progress.results, [key]: mergeResult(s.progress.results[key], result) },
      bestScores: mergeBestScores(s.progress.bestScores, progress.minigames),
    },
  }))
}

/** Для тестов и офлайн-сборки: чистая кампания без стора. */
export function freshSave(): SaveData {
  const sim = createInitialState({ seed: START_SEED })
  return { sim, dayStart: sim, progress: initialProgress() }
}
