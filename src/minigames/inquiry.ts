import { connected } from '../../content/minigames.json'
import { CONTENT, t, type FiveWhysDef } from '../content-api'
import { Tasks, type DocErrorKind, type SimState, type Task } from '../sim'
import { citizenName, errorLabel } from '../ui/lookup'
import { seededOrder } from './shared'

const copy = connected.inquiry
const late = (x: Task): boolean => x.closedOnDay !== null && Tasks.waitingDays(x, x.closedOnDay) > x.legalDeadlineDays

type Incident = { task: Task; kind: DocErrorKind | 'late'; source: string; related: number }

/** Только то, что уже видно игроку. Не читаем скрытые errors и не приписываем прошлой версии нынешние поля. */
function incident(tasks: Task[]): Incident | null {
  for (const field of ['returnReasons', 'fixedSlips'] as const) {
    const task = tasks.find((x) => x[field].length > 0)
    if (!task) continue
    const kind = task[field][0]!
    const source = field === 'returnReasons' ? copy.returned : copy.fixed
    return { task, kind, source, related: tasks.filter((x) => x[field].includes(kind)).length }
  }
  const task = tasks.find(late)
  return task ? { task, kind: 'late', source: copy.late, related: tasks.filter(late).length } : null
}

export function buildInquiry(sim: SimState): FiveWhysDef & { rootTitle: string } {
  const base = CONTENT.minigames.fivewhys
  const found = incident(sim.tasks)
  if (!found) return { ...base, rootTitle: t('whys.root') }
  const { task, kind, source, related } = found
  const id = `№ ${task.inNumber}`
  const record = `${copy.source} · ${id}`
  const [rule, measure] = copy.rules[kind]
  const fact = kind === 'late'
    ? `${copy.late}: ${Tasks.waitingDays(task, task.closedOnDay!)} ${t('summary.units.days')} · ${copy.dayLimit}: ${task.legalDeadlineDays} ${t('summary.units.days')}`
    : `${source}: ${errorLabel(kind)}`
  const time = `${task.spentMinutes} ${t('summary.units.min')}`
  const count = `${related} (${copy.all}: ${sim.tasks.length})`
  const evidence = [
    { id: 'fact', title: copy.fact, text: fact, source: record },
    { id: 'request', title: copy.request, text: task.subject, source: record },
    { id: 'rule', title: copy.control, text: rule!, source: copy.memo },
    { id: 'time', title: copy.time, text: `${time} · ${copy.returns}: ${task.reworkCount}`, source: record },
    { id: 'count', title: `${copy.count} · ${source}`, text: count, source: copy.report },
  ]
  const facts = [fact, task.subject, rule, time, count]
  const chain = copy.questions.map(([question, answer, wrong, other, reply], i) => {
    const options = [
      { text: `${answer}${facts[i]}`, correct: true, evidence: evidence[i]!.id, reply: reply! },
      { text: wrong!, correct: false, evidence: null, reply: copy.wrong },
      { text: other!, correct: false, evidence: null, reply: copy.wrong },
    ]
    return { question: question!, options: seededOrder(options.length, task.inNumber + i).map((j) => options[j]!) }
  })
  return {
    title: copy.title, intro: copy.intro,
    problem: `${id} · ${citizenName(sim, task.citizenId)} · ${task.subject}`,
    chainWeight: base.chainWeight, retryCredit: base.retryCredit, chain,
    evidence: seededOrder(evidence.length, task.inNumber).map((i) => evidence[i]!),
    rootTitle: copy.hypothesis, rootCause: `${measure} ${copy.hypothesisText}`,
    countermeasures: copy.measures.map(([text, reply], i) => ({ text: i === 1 ? measure! : text!, systemic: i === 1 || i === 3, reply: reply! })),
  }
}
