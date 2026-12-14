import { useRef } from 'react'
import type { MinigameId } from '../content-api'
import { useGame } from '../state/store'
import { useCampaign } from '../state/campaign'
import type { Finish } from './Frame'
import { Sort5s } from './Sort5s'
import { Observation } from './Observation'
import { Heijunka } from './Heijunka'
import { Vsm } from './Vsm'
import { Pokayoke } from './Pokayoke'
import { Investigation } from './Investigation'
import { DefenseScreen } from './DefenseScreen'

export { MgFrame } from './Frame'

export function MinigameHost({ id, onDone }: { id: MinigameId; onDone: () => void }): JSX.Element {
  const record = useCampaign((s) => s.recordMinigame)
  const dispatch = useGame((s) => s.dispatch)
  const completed = useRef(false)
  // До «Дальше» всё остаётся черновиком. Итоги дня уже должны видеть изменения.
  const finish: Finish = (score, actions = [], flow) => {
    if (completed.current) return
    completed.current = true
    for (const action of actions) dispatch(action)
    record(id, score, flow)
    onDone()
  }
  switch (id) {
    case 'sort5s': return <Sort5s onFinish={finish} />
    case 'observation': return <Observation onFinish={finish} />
    case 'heijunka': return <Heijunka onFinish={finish} />
    case 'vsm': return <Vsm onFinish={finish} />
    case 'pokayoke': return <Pokayoke onFinish={finish} />
    case 'fivewhys': return <Investigation onFinish={finish} />
    case 'defense': return <DefenseScreen onFinish={finish} />
  }
}
