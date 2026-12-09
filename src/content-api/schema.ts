import { z } from 'zod'

/**
 * ТЗ §17.2: «Всё в content/, валидируется Zod-схемами при загрузке.»
 * Схемы описывают ровно то, что лежит в content/. Код не знает ни одного числа.
 */

/* ─── balance.json ────────────────────────────────────────────────── */

const MultiplierBand = z.object({
  intercept: z.number(),
  slope: z.number(),
  min: z.number(),
  max: z.number(),
})

export const BalanceSchema = z.object({
  time: z.object({
    minutesPerDay: z.number().int().positive(),
    dayStartMinute: z.number().int(),
    normalEndMinute: z.number().int(),
    hardEndMinute: z.number().int(),
    realSecondsPerTick: z.number().positive(),
    speeds: z.array(z.number()),
  }),
  baseMinutes: z.record(z.string(), z.number()),
  actionMultipliers: z.object({
    order: MultiplierBand,
    focus: MultiplierBand,
    fatigue: MultiplierBand.extend({ exponent: z.number() }),
  }),
  order: z.object({
    effBase: z.number(),
    effSlope: z.number(),
    start: z.object({
      s1: z.number(), s2: z.number(), s3: z.number(), s4: z.number(), s5: z.number(),
    }),
    s5: z.object({
      perStandardFollowed: z.number(),
      perStandardViolated: z.number(),
      dailyErosion: z.number(),
    }),
    entropy: z.object({
      defaultNamePenaltyS2: z.number(),
      unsortedFilePenaltyS1: z.number(),
      staleFilePenaltyS3: z.number(),
    }),
    tidy: z.object({
      renameToStandardS2: z.number(),
      renameFreeformS2: z.number(),
      moveIntoStructureS1: z.number(),
      redTagS1: z.number(),
      discardTaggedS3: z.number(),
      createFolderS1: z.number(),
      minutesPerTidyAction: z.number(),
    }),
  }),
  focus: z.object({
    morningReset: z.number(),
    regenPerMinute: z.number(),
    reorientation: z.object({ intercept: z.number(), s2Slope: z.number() }),
    flowState: z.object({
      threshold: z.number(),
      minutesRequired: z.number(),
      actionMultiplier: z.number(),
    }),
    interruptionCost: z.record(z.string(), z.number()),
    ignorable: z.record(z.string(), z.boolean()),
    phoneIsCitizenChance: z.number(),
    ignoredInterruptionPileUp: z.number(),
    pileUpMax: z.number(),
    pileUpOvernightDecay: z.number(),
    arrivalPerMinute: z.record(z.string(), z.number()),
    arrivalFollowsMura: z.number(),
    answerMinutes: z.record(z.string(), z.number()),
    helpMinutes: z.record(z.string(), z.number()),
    helpInfluence: z.number(),
    helpTrust: z.number(),
  }),
  dept: z.object({
    relieveMinutes: z.number().int().positive(),
    relieveShiftMinutes: z.number().int().positive(),
  }),
  route: z.object({
    queueMinutesPerDoc: z.number(),
    extraVisaMinutes: z.number(),
    skipTrust: z.number(),
  }),
  fatigue: z.object({
    start: z.number(),
    drain: z.object({
      perOvertimeHour: z.number(),
      perTenInterruptions: z.number(),
      wipOverThreshold: z.object({ threshold: z.number(), cost: z.number() }),
      citizenOverdueClosing: z.number(),
    }),
    recovery: z.object({
      before18: z.number(),
      before1930: z.number(),
      later: z.number(),
      weekend: z.number(),
      weekendPenaltyIfFridayBelow: z.number(),
      weekendPenaltyFactor: z.number(),
    }),
    bands: z.array(z.object({
      min: z.number(),
      actionMultiplier: z.number(),
      errorDelta: z.number(),
      focusDrainFactor: z.number(),
      dim: z.number(),
      blur: z.number(),
    })).min(1),
  }),
  error: z.object({
    base: z.number(),
    focusWeight: z.number(),
    s4Weight: z.number(),
    staminaWeight: z.number(),
    min: z.number(),
    returnAfterDaysMin: z.number().int(),
    returnAfterDaysMax: z.number().int(),
  }),
  flow: z.object({
    lambdaBase: z.number(),
    kDay: z.record(z.string(), z.number()),
    kHour: z.record(z.string(), z.number()),
    kDeadline: z.object({ normal: z.number(), peak: z.number(), daysBefore: z.number().int() }),
    kEvent: z.object({ normal: z.number(), crisis: z.number() }),
    deadlineDayOfMonth: z.number().int(),
  }),
  kaizenPoints: z.object({
    perTenMinutesSaved: z.number(),
    perLossClassified: z.number(),
    perCitizenClosedInTime: z.number(),
    perRedTagClosed: z.number(),
    perRework: z.number(),
  }),
  citizens: z.object({
    legalDeadlineDays: z.number().int(),
    repeatAppealDay: z.number().int(),
    complaintDay: z.number().int(),
    portraitStageDays: z.array(z.number().int()),
    gratitudeChancePerGoodClose: z.number(),
    gratitudeStamina: z.number(),
  }),
  wip: z.object({
    musicLoadThreshold: z.number(),
    musicPressureOverdue: z.number(),
    musicPanicWip: z.number(),
    musicPanicStamina: z.number(),
  }),
  difficulty: z.record(z.string(), z.object({
    lambdaScale: z.number(),
    escalationScale: z.number(),
    overtimeScale: z.number(),
    waitForInput: z.boolean(),
  })),
  targets: z.object({
    vaCeiling: z.number(),
    byChapter: z.array(z.object({
      chapter: z.string(),
      docsPerDay: z.number(),
      targetVa: z.number(),
      overtime: z.union([z.number(), z.string()]),
    })),
  }),
})
export type Balance = z.infer<typeof BalanceSchema>

/* ─── kaizen-tree.json (ТЗ §18.4) ─────────────────────────────────── */

export const EffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('multiplier'), target: z.string(), value: z.number() }),
  z.object({ type: z.literal('addMinutes'), target: z.string(), value: z.number() }),
  z.object({ type: z.literal('orderDelta'), key: z.enum(['s1', 's2', 's3', 's4']), value: z.number() }),
  z.object({ type: z.literal('errorDelta'), value: z.number() }),
  z.object({ type: z.literal('flowShaping'), param: z.string(), value: z.number() }),
  z.object({ type: z.literal('unlock'), what: z.string() }),
  z.object({ type: z.literal('colleagueDelta'), colleagueId: z.string(), key: z.string(), value: z.number() }),
  z.object({ type: z.literal('departmentOrderDelta'), key: z.string(), value: z.number() }),
])
export type Effect = z.infer<typeof EffectSchema>

export const KaizenNodeSchema = z.object({
  id: z.string(),
  branch: z.enum(['workplace', 'process', 'people', 'system']),
  title: z.string(),
  description: z.string(),
  costKP: z.number(),
  costInfluence: z.number(),
  requires: z.array(z.string()),
  requiresTrust: z.object({ colleagueId: z.string(), min: z.number() }).optional(),
  isStandard: z.boolean(),
  effects: z.array(EffectSchema),
  trap: z.object({
    condition: z.string(),
    threshold: z.number(),
    effect: EffectSchema,
    hint: z.string(),
  }).optional(),
})
export type KaizenNodeDef = z.infer<typeof KaizenNodeSchema>

export const KaizenTreeSchema = z.object({ nodes: z.array(KaizenNodeSchema) })

/* ─── documents (ТЗ §18.1) ────────────────────────────────────────── */

export const PropKeySchema = z.enum([
  'vid', 'inNumber', 'regDate', 'sender', 'addressee',
  'deadline', 'resolution', 'executor', 'attachments', 'basis',
])
export type PropKey = z.infer<typeof PropKeySchema>

/**
 * Шаг маршрута согласования «как принято». value — чем шаг является по методике
 * добавленной ценности: меняет документ так, что это нужно человеку (value), ничего не меняет,
 * но требует регламент (required), или только ждёт (waste). Игроку value не показывается —
 * он видит только does и решает сам.
 */
export const RouteStepSchema = z.object({
  actor: z.string(),
  action: z.string(),
  canParallel: z.boolean(),
  value: z.enum(['value', 'required', 'waste']),
  does: z.string(),
})
export type RouteStepDef = z.infer<typeof RouteStepSchema>

export const ExternalApproverSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  approvalMinutes: z.number(),
})

export const DocumentKindSchema = z.object({
  id: z.string(),
  kind: z.enum(['обращение', 'служебная', 'приказ', 'справка', 'ответ', 'жалоба', 'предписание']),
  title: z.string(),
  requiredProps: z.array(PropKeySchema),
  optionalProps: z.array(PropKeySchema),
  baseMinutes: z.number(),
  route: z.array(RouteStepSchema),
  templateId: z.string().optional(),
  bodyTemplate: z.string(),
  legalBasis: z.string().optional(),
  /** Пункты legalBasis, которые подходят как основание для этого вида ответа. */
  basisClauses: z.array(z.string()).default([]),
})
export type DocumentKindDef = z.infer<typeof DocumentKindSchema>

export const DocumentsSchema = z.object({
  props: z.record(z.string(), z.string()),
  externals: z.array(ExternalApproverSchema),
  kinds: z.array(DocumentKindSchema),
})

export const TemplateSchema = z.object({
  id: z.string(),
  title: z.string(),
  unlockedFromStart: z.boolean(),
  unlockedBy: z.string().nullable(),
  minutesMultiplier: z.number(),
  appliesTo: z.array(z.string()),
  fileName: z.string(),
  stale: z.boolean().optional(),
  note: z.string().optional(),
})
export type TemplateDef = z.infer<typeof TemplateSchema>

export const TemplatesSchema = z.object({ templates: z.array(TemplateSchema) })

/* ─── regulations ─────────────────────────────────────────────────── */

export const RegulationSchema = z.object({
  id: z.string(),
  number: z.string(),
  shortTitle: z.string(),
  file: z.string(),
  clauses: z.array(z.object({
    num: z.string(),
    text: z.string(),
    note: z.string().optional(),
  })),
})
export type RegulationDef = z.infer<typeof RegulationSchema>

export const RegulationsSchema = z.object({ regulations: z.array(RegulationSchema) })

/* ─── citizens (ТЗ §18.2) ─────────────────────────────────────────── */

export const CitizenSchema = z.object({
  id: z.string(),
  name: z.string(),
  age: z.number(),
  birthYear: z.number().optional(),
  portraitSet: z.string(),
  authored: z.boolean(),
  storyline: z.string().optional(),
  address: z.string().optional(),
  channel: z.string().optional(),
})
export type CitizenDef = z.infer<typeof CitizenSchema>

export const AppealSchema = z.object({
  id: z.string(),
  citizenId: z.string(),
  docKindId: z.string(),
  subject: z.string(),
  legalDeadlineDays: z.number().int(),
  preRegisteredDaysAgo: z.number().int().optional(),
  storylineStep: z.number().int().optional(),
  requiredDocs: z.array(z.string()),
  processErrorSeed: z.string().optional(),
  body: z.string(),
  /** Фрагменты фраз, в которых человек формулирует, чего просит. Остальное — контекст. */
  keyPhrases: z.array(z.string()).default([]),
})
export type AppealDef = z.infer<typeof AppealSchema>

export const AuthoredCitizensSchema = z.object({
  citizens: z.array(CitizenSchema),
  appeals: z.array(AppealSchema),
})

export const GeneratorSchema = z.object({
  template: z.string(),
  surnames: z.array(z.string()).min(1),
  namesF: z.array(z.string()).min(1),
  namesM: z.array(z.string()).min(1),
  patronymicsF: z.array(z.string()).min(1),
  patronymicsM: z.array(z.string()).min(1),
  streets: z.array(z.string()).min(1),
  channels: z.array(z.string()).min(1),
  openings: z.array(z.string()).min(1),
  problems: z.array(z.object({
    id: z.string(),
    docKindId: z.string(),
    subject: z.string(),
    text: z.string(),
  })).min(1),
  circumstances: z.array(z.string()).min(1),
  done: z.array(z.string()).min(1),
  closings: z.array(z.object({ emotion: z.string(), text: z.string() })).min(1),
  processErrors: z.array(z.string()).min(1),
})
export type GeneratorDef = z.infer<typeof GeneratorSchema>

/* ─── colleagues (ТЗ §18.3) ───────────────────────────────────────── */

export const ColleagueSchema = z.object({
  id: z.string(),
  name: z.string(),
  age: z.number(),
  role: z.string(),
  competence: z.number().min(0).max(1),
  capacityMinutes: z.number(),
  openness: z.number().min(0).max(1),
  trust: z.number().min(0).max(100),
  order: z.object({
    s1: z.number(), s2: z.number(), s3: z.number(), s4: z.number(), s5: z.number(),
  }),
  stamina: z.number().min(0).max(1),
  /** Сколько рабочих минут документ лежит у него на согласовании, пока очередь пуста. */
  approvalMinutes: z.number().optional(),
  dialogueSetId: z.string(),
  voice: z.string(),
  portraitSet: z.string(),
  isBottleneckCandidate: z.boolean().optional(),
  appearsFromChapter: z.number().optional(),
  mirrorsPlayer: z.boolean().optional(),
  note: z.string().optional(),
})
export type ColleagueDef = z.infer<typeof ColleagueSchema>

export const ColleaguesSchema = z.object({ colleagues: z.array(ColleagueSchema) })

/* ─── filesystem ──────────────────────────────────────────────────── */

export const FileSystemSchema = z.object({
  roots: z.array(z.object({ id: z.string(), label: z.string(), path: z.string() })),
  folders: z.array(z.object({
    id: z.string(),
    parent: z.string().nullable(),
    root: z.string(),
    name: z.string(),
  })),
  files: z.array(z.object({
    name: z.string(),
    folder: z.string(),
    kind: z.string(),
    modifiedDaysAgo: z.number(),
    stale: z.boolean().optional(),
    isLatest: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
    templateId: z.string().optional(),
    regulationId: z.string().optional(),
    note: z.string().optional(),
  })),
})
export type FileSystemDef = z.infer<typeof FileSystemSchema>

/* ─── campaign ────────────────────────────────────────────────────── */

export const CampaignSchema = z.object({
  chapters: z.array(z.object({
    id: z.string(),
    title: z.string(),
    days: z.number().int().positive(),
    question: z.string(),
    unlocks: z.array(z.string()),
    hidden: z.array(z.string()).optional(),
    startingTasks: z.number().optional(),
    forcedOvertime: z.boolean().optional(),
    crisis: z.boolean().optional(),
    kaizenNodesAvailable: z.array(z.string()).optional(),
    scenes: z.array(z.string()),
  })).min(1),
  backgrounds: z.array(z.object({
    id: z.string(),
    title: z.string(),
    bonus: z.record(z.string(), z.unknown()),
    penalty: z.record(z.string(), z.unknown()),
    npcLine: z.string(),
  })),
})
export type CampaignDef = z.infer<typeof CampaignSchema>

/* ─── dialogue ────────────────────────────────────────────────────── */

export const DialogueSchema = z.object({
  scenes: z.array(z.object({
    id: z.string(),
    trigger: z.record(z.string(), z.unknown()),
    lines: z.array(z.object({
      speaker: z.string(),
      text: z.string(),
      stage: z.string().optional(),
      dynamic: z.boolean().optional(),
    })),
    choices: z.array(z.object({
      id: z.string(),
      text: z.string(),
      effect: z.record(z.string(), z.unknown()),
      requires: z.string().optional(),
    })).optional(),
    effects: z.array(z.record(z.string(), z.unknown())).optional(),
    mustFail: z.boolean().optional(),
    note: z.string().optional(),
  })),
  barks: z.record(z.string(), z.array(z.string())),
})
export type DialogueDef = z.infer<typeof DialogueSchema>

/* ─── ui strings ──────────────────────────────────────────────────── */

export const StringsSchema = z.object({ locale: z.string() }).passthrough()
export type StringsDef = z.infer<typeof StringsSchema> & Record<string, unknown>
