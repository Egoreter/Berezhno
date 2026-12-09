import { t, type GoalDef } from '../content-api'
import { Metrics, overtimeMinutes, type OrderKey, type SimState } from '../sim'

/**
 * Цели дня (docs/PLAN.md). Одна и та же функция считает и живой стикер на мониторе,
 * и итоги дня: в итогах final = true, и решаются цели вида «не больше».
 */

export type GoalContext = {
  sim: SimState
  /** Конец дня: можно решать «не больше» и считать долю ценности по всему дню. */
  final: boolean
  minigames: Readonly<Record<string, number>>
  lessonScore: number | null
}

export type GoalStatus = {
  id: string
  kind: GoalDef['kind']
  text: string
  done: boolean
  /** Ещё не решено: мини-игра не сыграна, «не больше» ждёт конца дня. */
  pending: boolean
  /** Уже не выполнить сегодня. */
  failed: boolean
  progress: string
}

const num = (g: GoalDef, key: string, fallback = 0): number => {
  const v = g.params[key]
  return typeof v === 'number' ? v : fallback
}
const str = (g: GoalDef, key: string): string | null => {
  const v = g.params[key]
  return typeof v === 'string' ? v : null
}
const pct = (x: number): string => `${Math.round(x * 100)} %`

function closedToday(sim: SimState) {
  return sim.tasks.filter((x) => x.closedOnDay === sim.dayIndex)
}

type Eval = { done: boolean; pending?: boolean; failed?: boolean; progress: string }

/** «Набрать не меньше» — выполнимо в любой момент дня. */
function atLeast(have: number, min: number): Eval {
  return { done: have >= min, progress: `${Math.min(have, min)}/${min}` }
}

/** «Не больше» — решается вечером; нарушено — уже провалено. */
function atMost(have: number, max: number, final: boolean, label: string): Eval {
  const failed = have > max
  return { done: final && !failed, pending: !final && !failed, failed, progress: label }
}

const EVALUATORS: Record<GoalDef['type'], (g: GoalDef, c: GoalContext) => Eval> = {
  closed: (g, { sim }) => atLeast(closedToday(sim).length, num(g, 'min', 1)),

  essence: (g, { sim }) => atLeast(
    closedToday(sim).filter((x) => x.answerSentence !== null && !x.errors.some((e) => e.kind === 'wrongQuestion')).length,
    num(g, 'min', 1),
  ),

  clean: (g, { sim }) => atLeast(closedToday(sim).filter((x) => x.errors.length === 0).length, num(g, 'min', 1)),

  va: (g, { sim, final }) => {
    const share = Metrics.valueShare(sim.minutes)
    const min = num(g, 'min')
    // Утром доля ценности скачет на каждой минуте — решаем вечером, но показываем, как идёт.
    return { done: final && share >= min, pending: !final, progress: `${pct(share)} / ${pct(min)}` }
  },

  overtimeMax: (g, { sim, final }) => {
    const ot = overtimeMinutes(sim.tick)
    return atMost(ot, num(g, 'max'), final, `${ot} ${t('summary.units.min')}`)
  },

  stopwatch: (_g, { sim }) => ({
    done: sim.stopwatch?.done === true,
    progress: sim.stopwatch?.done ? t('goals.done') : sim.stopwatch?.active ? t('goals.running') : t('goals.notStarted'),
  }),

  minigame: (g, { minigames, final }) => {
    const id = str(g, 'id') ?? ''
    const score = minigames[id]
    const min = num(g, 'min')
    if (score === undefined) return { done: false, pending: !final, failed: final, progress: t('goals.notPlayed') }
    return { done: score >= min, failed: score < min, progress: `${pct(score)} / ${pct(min)}` }
  },

  redTags: (g, { sim }) => atLeast(sim.files.filter((f) => f.redTagDay === sim.dayIndex).length, num(g, 'min', 1)),

  order: (g, { sim }) => {
    const key = (str(g, 'key') ?? 's1') as OrderKey
    const have = sim.order[key]
    const min = num(g, 'min')
    return { done: have >= min, progress: `${have.toFixed(2)} / ${min.toFixed(2)}` }
  },

  templates: (g, { sim }) => atLeast(
    new Set(sim.minutes.filter((m) => m.detail === 'compose').map((m) => m.taskId)).size,
    num(g, 'min', 1),
  ),

  namedByStandard: (g, { sim }) => atLeast(sim.files.filter((f) => f.namedByStandard && !f.discarded).length, num(g, 'min', 1)),

  wipMax: (g, { sim, final }) => atMost(sim.maxWipToday, num(g, 'max'), final, `${t('goals.maxWip')} ${sim.maxWipToday}`),

  routeInsights: (g, { sim }) => atLeast(sim.routeToday.insights, num(g, 'min', 1)),

  relieved: (g, { sim }) => {
    const actor = str(g, 'actor')
    const have = actor ? sim.relievedToday[actor] ?? 0 : Object.values(sim.relievedToday).reduce((a, b) => a + b, 0)
    return atLeast(have, num(g, 'min', 1))
  },

  flow: (_g, { sim, final }) => ({
    done: sim.enteredFlowToday,
    pending: !final && !sim.enteredFlowToday,
    progress: sim.enteredFlowToday ? t('goals.done') : t('goals.notYet'),
  }),

  kp: (g, { sim, final }) => {
    const min = num(g, 'min', 1)
    return { done: final && sim.kpEarnedToday >= min, pending: !final, progress: `${sim.kpEarnedToday}/${min}` }
  },

  lesson: (g, { lessonScore }) => {
    const min = num(g, 'min', 1)
    if (lessonScore === null) return { done: false, pending: true, progress: t('goals.notPlayed') }
    return { done: lessonScore >= min, failed: lessonScore < min, progress: `${pct(lessonScore)} / ${pct(min)}` }
  },
}

export function evaluateGoal(goal: GoalDef, ctx: GoalContext): GoalStatus {
  const r = EVALUATORS[goal.type](goal, ctx)
  return {
    id: goal.id,
    kind: goal.kind,
    text: goal.text,
    done: r.done,
    pending: !r.done && (r.pending ?? false),
    failed: !r.done && (r.failed ?? (ctx.final && !r.done)),
    progress: r.progress,
  }
}

export function evaluateGoals(goals: readonly GoalDef[], ctx: GoalContext): GoalStatus[] {
  return goals.map((g) => evaluateGoal(g, ctx))
}

export function starsOf(statuses: readonly GoalStatus[]): number {
  return statuses.filter((s) => s.done).length
}
