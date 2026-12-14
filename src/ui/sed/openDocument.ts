import { useGame } from '@state/store'
import { play } from '../../audio/foley'

/** Чтение из очереди и из ленты — одно действие. Возврат к открытой карточке бесплатен. */
export function openDocument(taskId: string): void {
  const game = useGame.getState()
  if (game.selectedTaskId !== taskId || !game.windows.doc.open) {
    game.selectTask(taskId)
    game.dispatch({ t: 'openTask', taskId })
  }
  game.openWindow('doc')
  play('paperTake')
}
