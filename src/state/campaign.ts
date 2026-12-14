import { create } from 'zustand'
import { CONTENT, dayAt, type DayDef } from '../content-api'
import { createInitialState, Metrics, type SimState } from '../sim'
import { useGame } from './store'
import {
  initialProgress, nextPhase, mergeResult, mergeBestScores, rewardsEarned,
  type DayResult, type FlowEvidence, type Phase, type Progress,
} from '../campaign/progress'
import { evaluateGoals, starsOf } from '../campaign/goals'
import { BOARD_LIMIT, hasKanban } from '../campaign/kanban'
import { departmentLoad, interventionEffect } from '../campaign/department'
import { shiftOptions, type Option } from '../campaign/choices'
import { experiments, type Loss } from '../campaign/reflection'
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
  lastResult: (DayResult & { day: number }) | null

  setUser: (u: User | null) => void
  setMode: (m: Store['mode'], offline?: boolean) => void
  setSaveState: (s: Store['saveState']) => void
  apply: (save: SaveData | null) => void
  snapshot: () => SaveData
  startDay: () => void
  /** Следующая фаза дня. from — фаза, из которой зовут: повторный вызов (двойной щелчок, StrictMode) ничего не делает. */
  advance: (from: Phase) => void
  recordLesson: (score: number) => void
  recordMinigame: (id: string, score: number, flow?: FlowEvidence) => void
  relieveQueue: (actor: string) => void
  decide: (kind: Option['kind']) => void
  setTrialLimit: (limit: number) => void
  markEvent: (id: string) => void
  restartDay: (loss?: Loss) => void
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
    const day = dayAt(save.sim.dayIndex)
    const lastResult = day && save.progress.settled && save.progress.phase === 'debrief'
      ? dayResult(day, save.sim, save.progress) : null
    set({ progress: save.progress, dayStart: save.dayStart, lastResult })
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
        previousAttempt: undefined,
        experiment: undefined,
        decision: undefined,
        trialLimit: undefined,
        intervention: undefined,
        lessonFirst: null,
        lessonAttempts: 0,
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
    set({ progress: {
      ...p,
      lessonScore: Math.max(score, p.lessonScore ?? 0),
      lessonFirst: p.lessonScore === null ? score : p.lessonFirst,
      lessonAttempts: p.lessonAttempts === undefined && p.lessonScore !== null ? undefined : (p.lessonAttempts ?? 0) + 1,
    } })
  },

  recordMinigame: (id, score, flow) =>
    set(({ progress }) => ({ progress: {
      ...progress,
      flowEvidence: id === 'vsm' ? flow : progress.flowEvidence,
      minigames: { ...progress.minigames, [id]: Math.max(score, progress.minigames[id] ?? 0) },
    } })),

  decide: (kind) => {
    const { progress } = get()
    if (progress.phase !== 'work' || progress.decision) return
    const { sim, dispatch, selectTask, openWindow } = useGame.getState()
    const option = shiftOptions(sim).find((item) => item.kind === kind)
    if (!option) return
    if (option.input) dispatch(option.input)
    const after = useGame.getState().sim
    if (option.kind === 'priority') {
      selectTask(option.input.taskId)
      openWindow('doc')
    }
    const saved = option.kind === 'help' ? interventionEffect(sim, after, option.input.actor).saved : undefined
    set({ progress: { ...progress, decision: { ...option, spent: after.tick - sim.tick, saved } } })
  },

  setTrialLimit: (trialLimit) => set((s) => ({ progress: { ...s.progress, trialLimit } })),

  relieveQueue: (actor) => {
    const { sim, dispatch } = useGame.getState()
    if (sim.dayOver || !departmentLoad(sim).some((r) => r.actor === actor && r.actionable)) return
    dispatch({ t: 'relieve', actor })
    const intervention = interventionEffect(sim, useGame.getState().sim, actor)
    set(({ progress }) => ({ progress: {
      ...progress, intervention,
      minigames: { ...progress.minigames, dept: intervention.correct ? 1 : progress.minigames['dept'] ?? 0 },
    } }))
  },

  markEvent: (id) =>
    set((s) => (s.progress.shownEvents.includes(id) ? s : { progress: { ...s.progress, shownEvents: [...s.progress.shownEvents, id] } })),

  restartDay: (loss) => {
    const { dayStart: start, progress } = get()
    if (!start) return
    const day = currentDay()
    const { history, tasks } = useGame.getState().sim
    const report = history.at(-1)
    // Повтор из кабинета сохраняет план. Из итогов — новая база или обычная попытка.
    const experiment = progress.phase !== 'debrief' ? progress.experiment
      : loss && report?.day === start.dayIndex ? experiments(report, tasks).find((x) => x.category === loss) : undefined
    useGame.getState().load(start)
    useGame.getState().prepareDay()
    // Начало дня записано до урока — зачёт практики не должен пропасть вместе с переигранным днём.
    const { lessonScore } = progress
    if (lessonScore !== null && lessonScore >= CONTENT.progression.lessonPass && CONTENT.progression.lessonPassKp > 0) {
      useGame.getState().dispatch({ t: 'bonusKp', amount: CONTENT.progression.lessonPassKp })
    }
    // Урок уже пройден — день начинается с утренней мини-игры или сразу с работы.
    const first = day ? nextPhase(day, 'lesson') : 'work'
    set((s) => ({
      lastResult: null,
      progress: {
        ...s.progress, phase: first, minigames: {}, shownEvents: [], settled: false,
        flowEvidence: day?.mechanics.evening === 'vsm' ? undefined : s.progress.flowEvidence,
        previousAttempt: s.lastResult ?? s.progress.previousAttempt,
        experiment,
        trialLimit: undefined, intervention: undefined, decision: undefined,
      },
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
  const result = dayResult(day, g.sim, progress)
  if (!progress.settled) {
    for (const r of rewardsEarned(day, result.stars, progress.minigames)) {
      if (r.grant) g.dispatch({ t: 'grant', nodeId: r.grant })
      if (r.kp) g.dispatch({ t: 'bonusKp', amount: r.kp })
    }
  }
  const key = String(day.number)
  useCampaign.setState((s) => ({
    lastResult: result,
    progress: {
      ...s.progress,
      settled: true,
      results: { ...s.progress.results, [key]: mergeResult(s.progress.results[key], result) },
      bestScores: mergeBestScores(s.progress.bestScores, progress.minigames),
    },
  }))
}

/** Не подменяем текущую попытку рекордом из календаря при загрузке итогов. */
function dayResult(day: DayDef, sim: SimState, progress: Progress): DayResult & { day: number } {
  const { lessonScore, lessonFirst, lessonAttempts, minigames } = progress
  const statuses = evaluateGoals(day.goals, { sim, final: true, minigames, lessonScore })
  const stars = starsOf(statuses)
  return {
    day: day.number, stars, lessonScore, lessonFirst, lessonAttempts, minigames, decision: progress.decision,
    goals: Object.fromEntries(statuses.map((st) => [st.id, st.done])),
    va: Metrics.valueShare(sim.minutes), closed: sim.closedToday, minutes: sim.minutes.length,
    peakWip: sim.maxWipToday, leadDays: Metrics.leadTimeAvg(sim),
    routePlan: { sent: sim.routeToday.sent, waitMinutes: sim.routeToday.waitMinutes },
    trialLimit: hasKanban(sim) ? progress.trialLimit ?? BOARD_LIMIT : undefined,
    rewards: rewardsEarned(day, stars, minigames).map((r) => r.text),
  }
}

/** Для тестов и офлайн-сборки: чистая кампания без стора. */
export function freshSave(): SaveData {
  const sim = createInitialState({ seed: START_SEED })
  return { sim, dayStart: sim, progress: initialProgress() }
}
