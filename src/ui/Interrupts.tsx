import { useEffect, useRef, useState } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '@state/store'
import type { Interruption, SimState } from '@sim/index'
import { citizenAge, citizenName } from './lookup'
import { play } from '../audio/foley'
import { Avatar } from './Avatar'

/**
 * ТЗ §7.5, §13.4. Прерывание — резкая смена фокуса и звук-«срыв».
 * Игнорировать можно не всё, и игнор не бесплатен: он копится.
 * Ответить можно коротко или по-человечески: помочь коллеге (Влияние) или найти дело
 * позвонившего (он не напишет повторно). Второе дороже по минутам.
 */
const GLYPH: Record<string, string> = { mail: '✉', phone: '☏', urgentTask: '!', meeting: '◷', chat: '✎', colleague: '✋' }

export function Interrupts(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const dispatch = useGame((s) => s.dispatch)
  const soft = useGame((s) => s.settings.softInterruptions)
  const seen = useRef(new Set<string>())

  useEffect(() => {
    for (const i of sim.interruptions) {
      if (seen.current.has(i.id)) continue
      seen.current.add(i.id)
      if (!soft) play('interrupt')
    }
  }, [sim.interruptions, soft])

  // Колонка людей справа: сначала тот, кто отвлекает сейчас, под ним — кто благодарит.
  // Рабочие окна она не перекрывает никогда.
  return (
    <div className="notices" aria-live="polite">
      {sim.interruptions.slice(-4).reverse().map((i) => <InterruptCard key={i.id} i={i} sim={sim} dispatch={dispatch} />)}
      <Gratitudes />
    </div>
  )
}

function InterruptCard({ i, sim, dispatch }: { i: Interruption; sim: SimState; dispatch: ReturnType<typeof useGame.getState>['dispatch'] }): JSX.Element {
  const colleague = i.fromColleagueId ? CONTENT.colleagueById.get(i.fromColleagueId) : undefined
  const citizenTask = i.citizenId ? sim.tasks.find((x) => x.citizenId === i.citizenId && x.status !== 'closed') : undefined
  const from = i.citizenId ? citizenName(sim, i.citizenId) : colleague?.name ?? t(`interruptions.${i.kind}`)
  const canHelp = CONTENT.balance.focus.helpMinutes[i.kind] !== undefined && (!!colleague || !!citizenTask)

  const help = (): void => {
    dispatch({ t: 'answerInterruption', id: i.id, help: true })
    play('clickPen')
    // Нашли дело звонившего — оно и открывается.
    if (citizenTask) {
      useGame.getState().selectTask(citizenTask.id)
      useGame.getState().openWindow('doc')
    }
  }

  return (
    <div className="interrupt" data-kind={i.kind} role="alert">
      <div className="who">
        {colleague
          ? <Avatar id={colleague.id} name={colleague.name} age={colleague.age} size={44} />
          : i.citizenId
            ? <Avatar id={i.citizenId} name={from} age={citizenAge(sim, i.citizenId)} mood={1} size={44} />
            : <span className="glyph" aria-hidden="true">{GLYPH[i.kind]}</span>}
        <div>
          <div className="from">{t(`interruptions.${i.kind}`)}</div>
          {from !== t(`interruptions.${i.kind}`) && <div className="name">{from}</div>}
        </div>
      </div>
      <div className="text">{i.text}</div>
      <div className="acts">
        {canHelp && (
          <button type="button" className="primary" title={colleague ? t('interruptions.helpHint') : t('interruptions.findCaseHint')} onClick={help}>
            {colleague ? t('interruptions.help') : t('interruptions.findCase')}
          </button>
        )}
        <button type="button" onClick={() => { dispatch({ t: 'answerInterruption', id: i.id }); play('clickPen') }}>
          {canHelp ? t('interruptions.brief') : i.kind === 'phone' || i.kind === 'colleague' ? t('interruptions.answer') : t('interruptions.take')}
        </button>
        {i.ignorable && (
          <button type="button" className="quiet" onClick={() => dispatch({ t: 'ignoreInterruption', id: i.id })}>
            {t('interruptions.ignore')}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Утренняя почта: благодарности за дела, закрытые вчера в срок и без ошибок.
 * Единственная награда в игре, у которой есть лицо.
 */
function Gratitudes(): JSX.Element | null {
  const sim = useGame((s) => s.sim)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
  const lines = ((CONTENT.strings['gratitude'] as { lines?: string[] } | undefined)?.lines) ?? []

  const fresh = sim.gratitudes
    .map((id) => sim.tasks.find((x) => x.id === id))
    .filter((x): x is NonNullable<typeof x> => !!x && x.closedOnDay === sim.dayIndex - 1 && !dismissed.has(x.id))
    .slice(0, 3)

  if (fresh.length === 0 || lines.length === 0) return null

  return (
    <>
      {fresh.map((task) => {
        const name = citizenName(sim, task.citizenId)
        return (
          <div key={task.id} className="gratitude">
            <Avatar id={task.citizenId} name={name} age={citizenAge(sim, task.citizenId)} size={52} />
            <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
              <div className="from">{t('gratitude.title')}</div>
              <div className="name">{name}</div>
              <div className="text">{lines[task.inNumber % lines.length]}</div>
              <div>
                <button type="button" onClick={() => { setDismissed(new Set([...dismissed, task.id])); play('paperDrop') }}>
                  {t('gratitude.dismiss')}
                </button>
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}
