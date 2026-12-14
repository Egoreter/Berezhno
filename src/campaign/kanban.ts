import { CONTENT, dayAt } from '../content-api'
import { Tasks, modifiersOf, myWip, type SimState } from '../sim'

/** Цель учебной смены задаёт верхнюю границу личного эксперимента. */
export const BOARD_LIMIT = Number(CONTENT.days.flatMap((d) => d.goals).find((g) => g.type === 'wipMax')?.params['max'])

export function hasKanban(sim: SimState): boolean {
  const day = dayAt(sim.dayIndex)
  return !day || day.mechanics.panels.includes('kanban') || sim.kaizen.unlocks.includes('ui.kanban')
}

/** Лимит игрока освобождается при передаче, стандарт отдела — только при закрытии. */
export function boardLoad(sim: SimState, trialLimit?: number) {
  const limit = trialLimit ?? BOARD_LIMIT
  const personal = myWip(sim)
  const department = Tasks.wip(sim)
  const departmentLimit = modifiersOf(sim).wipLimit
  const departmentFull = departmentLimit !== null && department >= departmentLimit
  return { personal, limit, department, departmentLimit, departmentFull, full: personal >= limit || departmentFull }
}
