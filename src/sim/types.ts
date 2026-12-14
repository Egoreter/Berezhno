import type { CitizenDef } from '../content-api/schema'
import type { RngStreams } from './rng'

/* ─── Классификация минуты (ТЗ §7.1, §18.5) ───────────────────────── */

export type MinuteCategory =
  | 'value' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7' | 'M8'

export const MINUTE_CATEGORIES: readonly MinuteCategory[] = [
  'value', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8',
]

export type MinuteRecord = {
  tick: number
  category: MinuteCategory
  taskId: string | null
  detail: string
  focusAt: number
  staminaAt: number
}

/* ─── Порядок (ТЗ §7.4) ───────────────────────────────────────────── */

export type OrderState = { s1: number; s2: number; s3: number; s4: number; s5: number }
export type OrderKey = keyof OrderState

/* ─── Документ в работе (ТЗ §18.1) ────────────────────────────────── */

export type TaskStatus =
  | 'new' | 'read' | 'inWork' | 'waiting' | 'sent' | 'returned' | 'closed' | 'deferred'

/** Ошибки, которые игрок может совершить и не заметить (ТЗ §8.1). */
export type DocErrorKind =
  | 'wrongAddressee' | 'staleTemplate' | 'missingAttachment'
  | 'wrongDate' | 'revokedClause' | 'wrongQuestion' | 'missingProp' | 'wrongBasis' | 'missingApproval'

/**
 * Разметка шага маршрута по методике добавленной ценности: шаг меняет документ так, что это
 * нужно человеку (value); ничего не меняет, но его требует регламент (required); только ждёт (waste).
 */
export type RouteMark = 'value' | 'required' | 'waste'

/** Шаг пройденного маршрута: у кого документ и до какой абсолютной минуты. */
export type RouteStage = { actor: string; until: number }

/** Маршруты за день — для итогов: сколько ждали и сколько из этого у лишних согласующих. */
export type RouteDay = {
  sent: number
  waitMinutes: number
  wasteMinutes: number
  wasteVisits: Record<string, number>
  insights: number
}

/** Поля проекта ответа, в которых бывают описки. Видны на листе, если вчитаться. */
export type DraftField = 'addressee' | 'date' | 'attachment'

/** Только код ошибки. Формулировка — в content/ui/strings.ru.json (ТЗ §17.2). */
export type DocError = { kind: DocErrorKind }

export type Task = {
  id: string
  docKindId: string
  citizenId: string
  appealId: string | null
  inNumber: number
  subject: string
  body: string
  requiredDocs: readonly string[]
  /** Фрагменты фраз, где человек формулирует просьбу. Ответить нужно на них (ТЗ §8.1). */
  keyPhrases: readonly string[]
  /** Какую фразу письма игрок отметил как суть вопроса. */
  answerSentence: number | null
  /** Абсолютный индекс дня регистрации. Может быть отрицательным — наследство. */
  registeredDay: number
  legalDeadlineDays: number
  status: TaskStatus
  /** До откладывания дело уже занимало место у исполнителя. */
  deferredInWork?: boolean

  hasRead: boolean
  basisRef: string | null
  composed: boolean
  templateUsedId: string | null
  propsChecked: boolean
  registered: boolean

  /** Совершённые ошибки. Игроку не показываются до возврата (ТЗ §16.3). */
  errors: DocError[]
  /** Описки, которые игрок поймал до отправки — показываются исправленными от руки. */
  fixedSlips: DocErrorKind[]
  /** С чем документ вернулся в последний раз. Видно на листе, чтобы было чему научиться. */
  returnReasons: DocErrorKind[]
  reworkCount: number
  returnOnDay: number | null
  isRework: boolean

  /** Эскалация срабатывает по одному разу: человек пишет повторно, потом жалуется (ТЗ §11.2). */
  repeatSent: boolean
  complaintSent: boolean

  routeIndex: number
  /** Как игрок разметил маршрут. Нет отметки — шаг остаётся, «как принято». */
  routeMarks: Readonly<Record<string, RouteMark>>
  /** Отправленный маршрут; null — ещё не отправлен. */
  routeStages: RouteStage[] | null
  /** Мимо кого документ прошёл при последней отправке. */
  routeSkipped: string[]
  /** Абсолютная минута кампании, когда закончится ожидание визы. */
  waitUntilMinute: number | null

  spentMinutes: number
  /** Сколько заняло бы «как было» — для высвобожденных минут (ТЗ §9.2). */
  baselineMinutes: number
  closedOnDay: number | null
  closedInTime: boolean
}

/* ─── Прерывания (ТЗ §7.5) ────────────────────────────────────────── */

export type InterruptionKind =
  | 'chat' | 'mail' | 'phone' | 'colleague' | 'urgentTask' | 'meeting'

export type Interruption = {
  id: string
  kind: InterruptionKind
  fromColleagueId: string | null
  citizenId: string | null
  text: string
  arrivedMinute: number
  ignorable: boolean
  /** Телефон от гражданина: игнор даёт просрочку. */
  causesOverdueIfIgnored: boolean
}

/* ─── Файлы (ТЗ §8.3) ─────────────────────────────────────────────── */

export type FileEntry = {
  id: string
  name: string
  folderId: string
  kind: string
  /** Абсолютный день последнего изменения. Отрицательный — до начала игры. */
  modifiedDay: number
  stale: boolean
  isLatest: boolean
  tags: readonly string[]
  templateId: string | null
  regulationId: string | null
  redTagged: boolean
  redTagDay: number | null
  discarded: boolean
  createdByPlayer: boolean
  namedByStandard: boolean
}

export type FolderEntry = {
  id: string
  parent: string | null
  root: string
  name: string
  createdByPlayer: boolean
}

/* ─── Коллеги (ТЗ §18.3, §10.1) ───────────────────────────────────── */

export type ColleagueState = {
  id: string
  competence: number
  load: number
  capacityMinutes: number
  openness: number
  trust: number
  order: OrderState
  stamina: number
  queue: string[]
  /** Сумма минут ожидания перед этим звеном за текущую главу — для карты потока. */
  accumulatedWaitMinutes: number
}

/* ─── Кайдзен (ТЗ §9) ─────────────────────────────────────────────── */

export type KaizenState = {
  kp: number
  influence: number
  owned: string[]
  unlocks: string[]
  /** Купленные стандарты, которые теперь проверяются на соблюдение (ТЗ §9.4). */
  standards: string[]
}

/* ─── Метрики дня (ТЗ §13.3) ──────────────────────────────────────── */

export type DayMetrics = {
  day: number
  weekday: number
  chapterId: string
  minutes: MinuteRecord[]
  byCategory: Record<MinuteCategory, number>
  totalMinutes: number
  valueMinutes: number
  va: number
  wipEnd: number
  reworks: number
  reliefs?: number
  closed: number
  arrived: number
  overdueCitizens: number
  interruptions: number
  ignoredInterruptions: number
  overtimeMinutes: number
  kpEarned: number
  influenceEarned: number
  releasedMinutes: number
  leadTimeAvgDays: number
  staminaEnd: number
  orderEnd: OrderState
  enteredFlow: boolean
  route: RouteDay
}

/* ─── Текущее занятие ─────────────────────────────────────────────── */

export type ActivityKind =
  | 'idle' | 'scanFeed' | 'readAppeal' | 'openFile' | 'search'
  | 'findRegulation' | 'findContact' | 'compose' | 'checkProps'
  | 'register' | 'sendVisa' | 'sign' | 'rework' | 'transferData'
  | 'walk' | 'tidy' | 'navigate' | 'interruption' | 'reorientation'

/* ─── Настройки ───────────────────────────────────────────────────── */

export type Difficulty = 'calm' | 'standard' | 'dense' | 'free'

/* ─── Состояние симуляции ─────────────────────────────────────────── */

export type SimState = {
  readonly seed: number
  rng: RngStreams
  difficulty: Difficulty

  chapterIndex: number
  dayInChapter: number
  /** Абсолютный индекс отыгрываемого дня, 0-based. */
  dayIndex: number
  /** 1 = понедельник … 5 = пятница. */
  weekday: number
  /** Минут прошло с начала рабочего дня. 0 = 09:00. */
  tick: number
  dayOver: boolean

  order: OrderState
  focus: number
  stamina: number
  flowMinutes: number
  inFlow: boolean
  enteredFlowToday: boolean

  tasks: Task[]
  nextInNumber: number
  nextTaskSeq: number
  /** Обращения из content/, которые уже выпущены в игру. */
  usedAppealIds: string[]
  /** Граждане, собранные процедурно по ходу прохождения (ТЗ §12.3). */
  generatedCitizens: CitizenDef[]

  folders: FolderEntry[]
  files: FileEntry[]
  nextFileSeq: number

  interruptions: Interruption[]
  nextInterruptionSeq: number
  interruptionsToday: number
  ignoredToday: number
  /** Накопленный «шум» от проигнорированных сообщений (ТЗ §7.5, «копится»). */
  pileUp: number

  colleagues: ColleagueState[]

  kaizen: KaizenState
  standardsFollowed: number
  standardsViolated: number

  minutes: MinuteRecord[]
  history: DayMetrics[]
  gratitudes: string[]

  /**
   * Регламенты, в которых игрок уже находил основание. Второй раз искать
   * не нужно: знаешь, в какой папке лежит и какой пункт (ТЗ §8.1).
   */
  knownRegulations: string[]

  /** Задача, над которой работали последней — для штрафа возврата. */
  lastTaskId: string | null
  arrivedToday: number
  closedToday: number
  reworksToday: number
  releasedMinutesToday: number
  kpEarnedToday: number

  /** Пары «вид документа:согласующий», которые игрок уже верно разобрал. Очки — за первое понимание. */
  routeInsights: string[]
  /** Типовые маршруты (узел b3): последняя разметка по виду документа. */
  typicalRoutes: Record<string, Record<string, RouteMark>>
  routeToday: RouteDay

  /** Хронометраж Нины: если включён, копит минуты и минуты поиска. done — документ отправлен, замер окончен. */
  stopwatch: { active: boolean; taskId: string | null; total: number; search: number; done: boolean } | null

  /**
   * Глава выбирается по плану дней кампании (content/days). false — песочница:
   * глава задана явно и меняется по старой длине глав (замеры баланса в тестах).
   */
  followPlan: boolean
  /** Максимум собственного НЗП (в работе + вернувшиеся) за день — для цели «лимит НЗП». */
  maxWipToday: number
  /** Сколько раз за день игрок разгружал согласующего, по согласующим. */
  relievedToday: Record<string, number>

  /** Решения утренних практик. Отсутствуют в сохранениях первой версии. */
  deskScore?: number
  weekPlan?: Record<string, number>
  /** Уже зарегистрированные дела, ожидающие своего слота вне стола игрока. */
  weekWave?: { start: number; nextCard: number; held: { slot: number; task: Task }[] }
  devices?: string[]
}

/* ─── Ввод игрока (ТЗ §17.3) ──────────────────────────────────────── */

export type PlayerInput =
  | { t: 'sortDesk'; score: number }
  | { t: 'planWeek'; placement: Record<string, number> }
  | { t: 'installDevices'; ids: string[] }
  | { t: 'wait'; minutes: number }
  | { t: 'scanFeed'; pages: number }
  | { t: 'openTask'; taskId: string }
  | { t: 'openFile'; fileId: string }
  | { t: 'search'; where: 'sed' | 'files'; query: string; hits: number }
  | { t: 'findBasis'; taskId: string; regulationId: string; clause: string }
  | { t: 'markRequest'; taskId: string; sentence: number }
  | { t: 'fixDraft'; taskId: string; field: DraftField }
  | { t: 'markRoute'; taskId: string; actor: string; mark: RouteMark | null }
  | { t: 'compose'; taskId: string; templateId: string | null }
  | { t: 'checkProps'; taskId: string }
  | { t: 'register'; taskId: string }
  | { t: 'sendToVisa'; taskId: string }
  | { t: 'signAndSend'; taskId: string }
  | { t: 'defer'; taskId: string }
  | { t: 'takeToWork'; taskId: string }
  | { t: 'saveFile'; name: string; folderId: string; taskId: string | null; kind: string }
  | { t: 'renameFile'; fileId: string; name: string }
  | { t: 'moveFile'; fileId: string; folderId: string }
  | { t: 'createFolder'; parentId: string; root: string; name: string }
  | { t: 'redTag'; fileId: string }
  | { t: 'discardTagged'; fileId: string }
  | { t: 'restoreTagged'; fileId: string }
  | { t: 'answerInterruption'; id: string; help?: boolean }
  | { t: 'ignoreInterruption'; id: string }
  | { t: 'buyKaizen'; nodeId: string }
  /** Награда мини-игры: узел кайдзена открывается без оплаты и без проверки главы. */
  | { t: 'grant'; nodeId: string }
  | { t: 'bonusKp'; amount: number }
  /** Нина засекает: секундомер привязывается к следующему открытому документу. */
  | { t: 'startStopwatch' }
  /** Разгрузить согласующего: игрок сам берёт часть его работы (узкое место, день 9). */
  | { t: 'relieve'; actor: string }
  | { t: 'endDay' }
  | { t: 'startNextDay' }

/** Запись прохождения: seed + лог ввода (ТЗ §17.4, §17.6). */
export type InputLogEntry = { tick: number; day: number; input: PlayerInput }
