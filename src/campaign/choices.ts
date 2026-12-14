import { CONTENT } from '../content-api'
import { Kaizen, Tasks, type PlayerInput, type SimState } from '../sim'
import { departmentLoad } from './department'

export type Option =
  | { kind: 'priority'; input: Extract<PlayerInput, { t: 'openTask' }> }
  | { kind: 'help'; input: Extract<PlayerInput, { t: 'relieve' }> }
  | { kind: 'invest'; input: Extract<PlayerInput, { t: 'buyKaizen' }> }
  | { kind: 'tidy'; input: Extract<PlayerInput, { t: 'redTag' }> }
  | { kind: 'keep'; input: null }

export type Decision = Option & { spent: number; saved?: number }

/** Предлагать только доступную работу. Окно привязано к игровым, не настенным часам. */
export function shiftOptions(sim: SimState): Option[] {
  const { decisionDays, decisionMinute } = CONTENT.progression
  if (sim.dayOver || sim.tick < decisionMinute || sim.tick >= CONTENT.balance.time.minutesPerDay ||
    (sim.dayIndex < CONTENT.days.length && !decisionDays.includes(sim.dayIndex + 1))) return []
  const options: Option[] = []
  const priority = sim.tasks.filter((x) => x.status !== 'closed' && x.status !== 'waiting' && x.status !== 'sent')
    .sort((a, b) => (a.legalDeadlineDays - Tasks.waitingDays(a, sim.dayIndex)) - (b.legalDeadlineDays - Tasks.waitingDays(b, sim.dayIndex)))[0]
  if (priority) options.push({ kind: 'priority', input: { t: 'openTask', taskId: priority.id } })
  const busy = departmentLoad(sim).find((r) => r.critical)
  if (busy) options.push({ kind: 'help', input: { t: 'relieve', actor: busy.actor } })
  const improvements = CONTENT.kaizenNodes.filter((n) => Kaizen.canBuy(sim, n.id).ok)
  const opportunity = improvements.length ? improvements[Math.abs(sim.seed + sim.dayIndex) % improvements.length] : undefined
  if (opportunity) options.push({ kind: 'invest', input: { t: 'buyKaizen', nodeId: opportunity.id } })
  else {
    const old = sim.files.find((f) => f.stale && !f.discarded && !f.redTagged)
    if (old) options.push({ kind: 'tidy', input: { t: 'redTag', fileId: old.id } })
  }
  if (options.length) options.push({ kind: 'keep', input: null })
  return options
}
