import { CONTENT } from '../../src/content-api'
import {
  createInitialState, tick, startNextDay, minuteOfDay, modifiersOf, Tasks,
  type PlayerInput, type SimState, type Task,
} from '../../src/sim'

/**
 * Боты для тестов баланса. Играют по стратегии, а не по скрипту, —
 * иначе проверка «аврал проигрывает к четвёртому дню» ничего не значит.
 */

export type Strategy = 'rush' | 'careful'

const NORMAL_END = CONTENT.balance.time.normalEndMinute
const HARD_END = CONTENT.balance.time.hardEndMinute

export type PlayLog = { inputs: PlayerInput[] }

function apply(s: SimState, log: PlayLog, input: PlayerInput): SimState {
  log.inputs.push(input)
  return tick(s, input)
}

function firstOpen(s: SimState): Task | undefined {
  return s.tasks
    .filter((t) => t.status !== 'closed' && t.status !== 'waiting')
    .sort((a, b) => a.registeredDay - b.registeredDay)[0]
}

function pickTemplate(t: Task): string | null {
  const kind = CONTENT.docKindById.get(t.docKindId)
  return kind?.templateId ?? null
}

/** Аврал: брать всё, отвечать с нуля, ничего не проверять, сидеть до упора. */
function rushStep(s: SimState, log: PlayLog): SimState {
  let next = s

  // Прерывания: аврал отвечает на всё сразу, потому что «быстрее отделаться».
  const int = next.interruptions[0]
  if (int) return apply(next, log, { t: 'answerInterruption', id: int.id })

  const task = firstOpen(next)
  if (!task) return apply(next, log, { t: 'wait', minutes: 5 })

  if (!task.hasRead) return apply(next, log, { t: 'openTask', taskId: task.id })
  if (task.status !== 'inWork') return apply(next, log, { t: 'takeToWork', taskId: task.id })
  if (!task.composed) return apply(next, log, { t: 'compose', taskId: task.id, templateId: null })
  next = apply(next, log, { t: 'signAndSend', taskId: task.id })
  return next
}

/** Имя по стандарту {дата}_{вид}_{номер}_{контрагент} (ТЗ §8.3). */
function standardName(s: SimState, file: { name: string; kind: string }): string {
  const d = new Date(2026, 8, 8 + s.dayIndex)
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return `${iso}_${file.kind}_${s.nextFileSeq}_${file.name.replace(/[^\wа-яА-ЯёЁ]+/g, '')}`
}

/** Полчаса в день на разбор чужого наследства. Ровно то, чего просит глава 1. */
function tidyStep(s: SimState, log: PlayLog): SimState | null {
  const junk = s.files.find((f) => f.stale && !f.redTagged && !f.discarded)
  if (junk) return apply(s, log, { t: 'redTag', fileId: junk.id })

  const tagged = s.files.find((f) => f.redTagged && !f.discarded)
  if (tagged) return apply(s, log, { t: 'discardTagged', fileId: tagged.id })

  const unnamed = s.files.find((f) => !f.discarded && !f.namedByStandard && f.kind !== 'regulation')
  if (unnamed) return apply(s, log, { t: 'renameFile', fileId: unnamed.id, name: standardName(s, unnamed) })

  return null
}

/** Порядок: шаблон, основание, проверка реквизитов, разбор бумаг, уход вовремя. */
function carefulStep(s: SimState, log: PlayLog): SimState {
  let next = s

  const int = next.interruptions.find((i) => !i.ignorable) ?? next.interruptions.find((i) => i.causesOverdueIfIgnored)
  if (int) return apply(next, log, { t: 'answerInterruption', id: int.id })
  const ignorable = next.interruptions.find((i) => i.ignorable)
  if (ignorable) return apply(next, log, { t: 'ignoreInterruption', id: ignorable.id })

  const task = firstOpen(next)
  if (!task) return tidyStep(next, log) ?? apply(next, log, { t: 'wait', minutes: 5 })

  // Последний час дня уходит на разбор бумаг, а не на новое дело.
  if (minuteOfDay(next.tick) >= NORMAL_END - 60) {
    const tidied = tidyStep(next, log)
    if (tidied) return tidied
  }

  if (!task.hasRead) return apply(next, log, { t: 'openTask', taskId: task.id })
  if (task.status !== 'inWork') return apply(next, log, { t: 'takeToWork', taskId: task.id })
  // Аккуратный читает письмо и отвечает на то, о чём просят.
  if (task.answerSentence === null && !task.composed) {
    next = apply(next, log, { t: 'markRequest', taskId: task.id, sentence: Tasks.requestSentences(task)[0] ?? 0 })
  }

  const kind = CONTENT.docKindById.get(task.docKindId)
  if (!task.basisRef && kind?.legalBasis) {
    const reg = CONTENT.regulationById.get(kind.legalBasis)
    const clause = kind.basisClauses[0] ?? reg?.clauses[0]?.num ?? '1.1'
    return apply(next, log, { t: 'findBasis', taskId: task.id, regulationId: kind.legalBasis, clause })
  }
  if (!task.composed) {
    const tpl = next.kaizen.unlocks.includes('template.basic') ? pickTemplate(task) : null
    return apply(next, log, { t: 'compose', taskId: task.id, templateId: tpl })
  }
  if (!task.propsChecked) return apply(next, log, { t: 'checkProps', taskId: task.id })
  // Лист согласования по методике: ценность и необходимое остаются, потери уходят.
  for (const st of Tasks.routeOf(task, modifiersOf(next))) {
    const fresh = next.tasks.find((x) => x.id === task.id)!
    if (Tasks.routeMarksOf(next, fresh)[st.actor] === undefined) {
      next = apply(next, log, { t: 'markRoute', taskId: task.id, actor: st.actor, mark: st.value })
    }
  }
  return apply(next, log, { t: 'sendToVisa', taskId: task.id })
}

/** Кайдзен-час: покупает всё доступное по возрастанию цены. */
function spendKaizen(s: SimState, log: PlayLog): SimState {
  let next = s
  let bought = true
  while (bought) {
    bought = false
    const affordable = CONTENT.kaizenNodes
      .filter((n) => !next.kaizen.owned.includes(n.id))
      .sort((a, b) => a.costKP + a.costInfluence - (b.costKP + b.costInfluence))
    for (const n of affordable) {
      const before = next.kaizen.owned.length
      next = apply(next, log, { t: 'buyKaizen', nodeId: n.id })
      if (next.kaizen.owned.length > before) { bought = true; break }
    }
  }
  return next
}

/** replay() должен видеть тот же стартовый набор, что и живой прогон. */
export function replayLog(seed: number, log: PlayLog, chapterIndex = 1): SimState {
  let s = createInitialState({ seed, difficulty: 'standard', chapterIndex })
  for (const input of log.inputs) s = tick(s, input)
  return s
}

export function playDay(s: SimState, strategy: Strategy, log: PlayLog): SimState {
  let next = s
  const leaveAt = strategy === 'rush' ? HARD_END - 20 : NORMAL_END
  let guard = 0

  while (!next.dayOver && minuteOfDay(next.tick) < leaveAt && guard++ < 4000) {
    const before = next.tick
    next = strategy === 'rush' ? rushStep(next, log) : carefulStep(next, log)
    // Действие, не потратившее ни минуты, не должно крутить цикл вечно.
    if (next.tick === before) next = apply(next, log, { t: 'wait', minutes: 1 })
  }

  if (!next.dayOver) next = apply(next, log, { t: 'endDay' })
  if (strategy === 'careful') next = spendKaizen(next, log)
  return next
}

export function playDays(
  seed: number,
  strategy: Strategy,
  days: number,
  chapterIndex = 1,
): { state: SimState; log: PlayLog } {
  const log: PlayLog = { inputs: [] }
  let s = createInitialState({ seed, difficulty: 'standard', chapterIndex })
  for (let d = 0; d < days; d++) {
    s = playDay(s, strategy, log)
    if (d < days - 1) {
      log.inputs.push({ t: 'startNextDay' })
      s = startNextDay(s)
    }
  }
  return { state: s, log }
}
