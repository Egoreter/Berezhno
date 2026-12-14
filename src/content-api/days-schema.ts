import { z } from 'zod'

/**
 * Кампания «Двенадцать дней» (docs/PLAN.md): один день — один lean-навык.
 * Всё, что видит игрок в дне — сцены, урок, практика, цели, события, — описано в content/days.
 * Код знает только типы целей и механик.
 */

export const MOODS = ['neutral', 'smile', 'worried', 'stern', 'tired', 'surprised'] as const
export const Mood = z.enum(MOODS)

/** Реплика сцены. speaker — id коллеги, гражданина, 'player' или 'none' (ремарка). */
export const LineSchema = z.object({
  speaker: z.string(),
  mood: Mood.optional(),
  stage: z.string().optional(),
  text: z.string(),
})

const LessonPageSchema = z.object({
  title: z.string(),
  text: z.string(),
  /** id схемы из src/art/figures — рисунок в блокноте наставника. */
  figure: z.string(),
  /** «В кабинете»: как это выглядит на работе с обращениями. */
  example: z.string().optional(),
})

const ChooseItem = z.object({
  text: z.string(),
  options: z.array(z.string()).min(2),
  answer: z.number().int().nonnegative(),
  explain: z.string(),
})

export const PracticeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('choose'), prompt: z.string(), items: z.array(ChooseItem).min(1) }),
  z.object({
    type: z.literal('sort'),
    prompt: z.string(),
    buckets: z.array(z.object({ id: z.string(), label: z.string() })).min(2),
    items: z.array(z.object({ text: z.string(), bucket: z.string(), explain: z.string() })).min(2),
  }),
  z.object({ type: z.literal('order'), prompt: z.string(), steps: z.array(z.string()).min(3), explain: z.string() }),
  z.object({
    type: z.literal('calc'),
    prompt: z.string(),
    items: z.array(z.object({
      text: z.string(),
      answer: z.number(),
      tolerance: z.number().nonnegative(),
      unit: z.string(),
      explain: z.string(),
    })).min(1),
  }),
])

export const GOAL_TYPES = [
  'closed', 'essence', 'clean', 'va', 'overtimeMax', 'stopwatch', 'minigame', 'redTags',
  'order', 'templates', 'namedByStandard', 'wipMax', 'routeInsights', 'relieved', 'flow', 'kp', 'lesson',
] as const

export const GoalSchema = z.object({
  id: z.string(),
  kind: z.enum(['main', 'extra', 'bonus']),
  type: z.enum(GOAL_TYPES),
  params: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  text: z.string(),
})

const EventEffect = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stopwatch') }),
  z.object({ type: z.literal('panel'), panel: z.enum(['kanban', 'dept']) }),
])

const DayEventSchema = z.object({
  id: z.string(),
  minute: z.number().int().nonnegative(),
  lines: z.array(LineSchema).min(1),
  effect: EventEffect.optional(),
})

export const MINIGAMES = ['sort5s', 'observation', 'heijunka', 'vsm', 'fivewhys', 'pokayoke', 'defense'] as const
export const PANELS = ['kanban', 'dept', 'stopwatch'] as const

const RewardSchema = z.object({
  when: z.object({
    minigame: z.enum(MINIGAMES).optional(),
    minScore: z.number().min(0).max(1).optional(),
    stars: z.number().int().min(1).max(3).optional(),
  }),
  grant: z.string().optional(),
  kp: z.number().int().positive().optional(),
  text: z.string(),
})

export const DaySchema = z.object({
  id: z.string(),
  number: z.number().int().min(1),
  kind: z.enum(['work', 'finale']).default('work'),
  /** Глава баланса из scenarios/campaign.json: поток, доступные узлы. */
  chapter: z.string(),
  title: z.string(),
  skill: z.object({
    id: z.string(),
    name: z.string(),
    /** id значка навыка из src/art/emblems. */
    emblem: z.string(),
    tagline: z.string(),
  }),
  mentor: z.string(),
  briefing: z.array(LineSchema).min(1),
  lesson: z.object({
    pages: z.array(LessonPageSchema).min(1),
    practice: PracticeSchema,
  }),
  goals: z.array(GoalSchema).min(1).max(3),
  mechanics: z.object({
    morning: z.enum(MINIGAMES).nullable().default(null),
    evening: z.enum(MINIGAMES).nullable().default(null),
    panels: z.array(z.enum(PANELS)).default([]),
    /** Что скрыто в этот день: полоса дня в итогах, кайдзен-час. */
    hide: z.array(z.enum(['dayBar', 'kaizen', 'metrics'])).default([]),
    /** Показать тур по интерфейсу при входе в рабочий день. */
    tour: z.boolean().default(false),
  }),
  events: z.array(DayEventSchema).default([]),
  /** Слова наставника в итогах — по числу звёзд: 3 → high, 2 → mid, 0–1 → low. */
  debrief: z.object({
    high: z.array(LineSchema).min(1),
    mid: z.array(LineSchema).min(1),
    low: z.array(LineSchema).min(1),
  }),
  rewards: z.array(RewardSchema).default([]),
  /** Узлы, которые отдел внедряет утром этого дня: урок о шаблонах — значит, шаблон уже есть. */
  grants: z.array(z.string()).default([]),
  /** Сцена после итогов последнего дня. */
  epilogue: z.array(LineSchema).optional(),
})

export const ProgressionSchema = z.object({
  ranks: z.array(z.object({ minStars: z.number().int().nonnegative(), title: z.string() })).min(1),
  lessonPass: z.number().min(0).max(1),
  lessonPassKp: z.number().int().nonnegative(),
  decisionDays: z.array(z.number().int().positive()),
  decisionMinute: z.number().int().positive(),
  storyCitizens: z.array(z.string()).min(1),
  freeChallenges: z.array(GoalSchema).min(1),
  defenseOutcomes: z.object({
    standard: z.number().int().nonnegative(),
    pilot: z.number().int().nonnegative(),
  }),
})

/* ─── Мини-игры ───────────────────────────────────────────────────── */

export const Sort5sSchema = z.object({
  title: z.string(),
  intro: z.string(),
  timeLimitSec: z.number().int().positive(),
  zones: z.array(z.object({ id: z.enum(['keep', 'store', 'redtag']), label: z.string(), hint: z.string() })).length(3),
  items: z.array(z.object({
    id: z.string(),
    label: z.string(),
    sprite: z.string(),
    zone: z.enum(['keep', 'store', 'redtag']),
    explain: z.string(),
  })).min(4),
})

export const ObservationSchema = z.object({
  title: z.string(),
  intro: z.string(),
  episodes: z.number().int().min(3),
  minEpisodeMinutes: z.number().int().positive(),
  kpPerCorrect: z.number().int().nonnegative(),
})

export const HeijunkaSchema = z.object({
  title: z.string(),
  intro: z.string(),
  days: z.array(z.string()).min(2),
  capacity: z.number().int().positive(),
  /** Из чего складывается счёт раскладки. Сумма весов — 1. */
  weights: z.object({ onTime: z.number(), overload: z.number(), evenness: z.number(), mix: z.number() }),
  types: z.array(z.object({ id: z.string(), label: z.string() })).min(2),
  cards: z.array(z.object({
    id: z.string(),
    label: z.string(),
    type: z.string(),
    effort: z.number().int().positive(),
    /** Последний день (индекс в days), когда ответ ещё в срок. */
    deadline: z.number().int().nonnegative(),
  })).min(4),
})

export const VsmSchema = z.object({
  title: z.string(),
  intro: z.string(),
  caseTitle: z.string(),
  citizenId: z.string(),
  /** Доля порядка этапов в счёте; остальное — разметка ценности. */
  orderWeight: z.number().min(0).max(1),
  steps: z.array(z.object({
    id: z.string(),
    label: z.string(),
    actor: z.string(),
    processMinutes: z.number().nonnegative(),
    waitDays: z.number().nonnegative(),
    value: z.enum(['value', 'required', 'waste']),
    explain: z.string(),
  })).min(3),
})

export const FiveWhysSchema = z.object({
  title: z.string(),
  intro: z.string(),
  problem: z.string(),
  /** Доля цепочки в счёте; остальное — выбор мер. Звено, найденное не с первой попытки, стоит retryCredit. */
  chainWeight: z.number().min(0).max(1),
  retryCredit: z.number().min(0).max(1),
  evidence: z.array(z.object({ id: z.string(), title: z.string(), text: z.string(), source: z.string() })).min(3),
  chain: z.array(z.object({
    question: z.string(),
    options: z.array(z.object({
      text: z.string(),
      correct: z.boolean(),
      /** Какая улика подтверждает верный ответ. */
      evidence: z.string().nullable(),
      reply: z.string(),
    })).min(2),
  })).min(3),
  rootCause: z.string(),
  countermeasures: z.array(z.object({ text: z.string(), systemic: z.boolean(), reply: z.string() })).min(2),
})

export const PokayokeSchema = z.object({
  title: z.string(),
  intro: z.string(),
  budget: z.number().int().positive(),
  /** Насколько уровень защиты закрывает ошибку: предотвратить — полностью, обнаружить — частично. */
  levelWeight: z.object({ prevent: z.number(), detect: z.number(), hope: z.number() }),
  errors: z.array(z.object({ id: z.string(), label: z.string(), example: z.string(), weight: z.number().positive() })).min(2),
  devices: z.array(z.object({
    id: z.string(),
    label: z.string(),
    description: z.string(),
    /** hope — «будь внимателен»: не предотвращает и не обнаруживает. */
    level: z.enum(['prevent', 'detect', 'hope']),
    cost: z.number().int().positive(),
    fixes: z.array(z.string()).min(1),
  })).min(2),
})

export const DefenseSchema = z.object({
  title: z.string(),
  intro: z.string(),
  opponent: z.string(),
  trust: z.number().int().positive(),
  questions: z.array(z.object({
    id: z.string(),
    text: z.string(),
    armor: z.number().positive(),
    accepts: z.array(z.string()).min(1),
    explain: z.string().min(1),
    win: z.string(),
    lose: z.string(),
  })).min(3),
  cards: z.array(z.object({ id: z.string(), title: z.string(), metric: z.string(), template: z.string() })).min(3),
  /** Пороги силы карточки 2…5 по сырому значению метрики (ниже первого порога — сила 1). */
  strength: z.record(z.string(), z.array(z.number()).length(4)),
  outcomes: z.object({ standard: z.array(LineSchema), pilot: z.array(LineSchema), reject: z.array(LineSchema) }),
})

export const MinigamesSchema = z.object({
  sort5s: Sort5sSchema,
  observation: ObservationSchema,
  heijunka: HeijunkaSchema,
  vsm: VsmSchema,
  fivewhys: FiveWhysSchema,
  pokayoke: PokayokeSchema,
  defense: DefenseSchema,
})

export type Line = z.infer<typeof LineSchema>
export type MoodId = z.infer<typeof Mood>
export type Practice = z.infer<typeof PracticeSchema>
export type GoalDef = z.infer<typeof GoalSchema>
export type GoalType = (typeof GOAL_TYPES)[number]
export type DayDef = z.infer<typeof DaySchema>
export type DayEvent = z.infer<typeof DayEventSchema>
export type MinigameId = (typeof MINIGAMES)[number]
export type PanelId = (typeof PANELS)[number]
export type ProgressionDef = z.infer<typeof ProgressionSchema>
export type Sort5sDef = z.infer<typeof Sort5sSchema>
export type ObservationDef = z.infer<typeof ObservationSchema>
export type HeijunkaDef = z.infer<typeof HeijunkaSchema>
export type VsmDef = z.infer<typeof VsmSchema>
export type FiveWhysDef = z.infer<typeof FiveWhysSchema>
export type PokayokeDef = z.infer<typeof PokayokeSchema>
export type DefenseDef = z.infer<typeof DefenseSchema>
export type MinigamesDef = z.infer<typeof MinigamesSchema>
