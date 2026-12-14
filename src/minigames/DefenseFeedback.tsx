import { CONTENT, t } from '../content-api'
import type { DefenseLogEntry, DefenseState, Dossier } from './defense'
import './defense.css'

const def = CONTENT.minigames.defense

/** Привязываем ответ к сыгранной карте и её вопросу, не к следующему на экране. */
function Argument({ entry, dossier }: { entry: DefenseLogEntry; dossier: Dossier }): JSX.Element {
  const card = def.cards.find((c) => c.id === entry.cardId)
  const question = def.questions.find((q) => q.id === entry.questionId)!
  return <span className="def-argument" data-result={entry.result}>
    {card && <>{card.title} · {dossier[card.metric]!.strength} / {question.armor} · </>}
    <b>{t(`defense.result.${entry.result}`)}</b>
  </span>
}

export function DefenseReply({ entry, dossier }: { entry: DefenseLogEntry; dossier: Dossier }): JSX.Element {
  const q = def.questions.find((item) => item.id === entry.questionId)!
  const reply = entry.result === 'pierce' ? q.win : entry.result === 'miss' ? q.lose
    : t(entry.result === 'weak' ? 'defense.weak' : 'defense.skipped')
  return <div className="def-reply" data-result={entry.result}>
    <Argument entry={entry} dossier={dossier} />
    <div>— {reply}</div>
  </div>
}

export function DefenseReview({ state, dossier }: { state: DefenseState; dossier: Dossier }): JSX.Element {
  return <section className="def-review" aria-label={t('defense.review')}>
    <h2>{t('defense.review')}</h2>
    <p>{t('defense.reviewHint')}</p>
    <ol>
      {def.questions.map((q) => {
        const turns = state.log.filter((e) => e.questionId === q.id)
        if (!turns.length) return null
        return <li key={q.id} data-ok={state.pierced.includes(q.id)}>
          <b>{q.text}</b>
          {turns.map((entry) => <Argument key={entry.cardId ?? 'skip'} entry={entry} dossier={dossier} />)}
          <p>{q.explain}</p>
        </li>
      })}
    </ol>
  </section>
}
