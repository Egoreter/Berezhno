import type { SimState, Task } from './types'

/** Отложить начатое — не значит завершить. В старых сохранениях видны черновик и возврат. */
export function inMyWork(task: Task): boolean {
  return task.status === 'inWork' || task.status === 'returned' ||
    (task.status === 'deferred' && (task.deferredInWork === true || task.composed || task.isRework))
}

/** На визе дело уже не у исполнителя, но для отдела оно ещё не закончено. */
export function myWip(state: SimState): number {
  return state.tasks.filter(inMyWork).length
}

export function wip(state: SimState): number {
  return state.tasks.filter((task) => inMyWork(task) || task.status === 'waiting').length
}
