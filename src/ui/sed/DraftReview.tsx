import { Tasks, type Task } from '@sim/index'
import { useGame } from '@state/store'
import { CONTENT, t } from '../../content-api'
import { errorLabel } from '../lookup'

/** Подсказка не меняет проект: за исправление отвечает автор. */
export function DraftReview({ task }: { task: Task }): JSX.Element | null {
  const sim = useGame((s) => s.sim)
  const peer = sim.devices?.includes('d_double')
  const checklist = sim.devices?.includes('d_checklist')
  const highlight = sim.devices?.includes('d_phrase')
  if (!peer && !checklist && !highlight) return null

  const marks = Tasks.routeMarksOf(sim, task)
  const routeSkipped = Object.keys(marks).filter((actor) => marks[actor] === 'waste')
  const issues = Tasks.decisionErrors({ ...task, routeSkipped })
    .filter(({ kind }) => peer || checklist || kind === 'wrongQuestion')
  if (peer) issues.push(...task.errors)
  const notes = issues.map((e) => errorLabel(e.kind))
  if (checklist && !peer && !task.propsChecked) notes.push(t('shift.checkFields'))
  const phrase = task.answerSentence === null ? null : Tasks.sentencesOf(task.body)[task.answerSentence]
  return (
    <aside className="draft-review" data-warning={notes.length > 0} role="status">
      {peer && <b>{t('shift.secondRead')} · {CONTENT.balance.baseMinutes['secondRead']} {t('summary.units.min')}. </b>}
      {highlight && phrase && <p><mark>{phrase}</mark></p>}
      {notes.length ? `${t('shift.attention')}: ${notes.join('; ')}.` : t('shift.noFlags')}
      {issues.some((e) => e.kind === 'wrongQuestion') && <p>{t('shift.correctRequest')}</p>}
    </aside>
  )
}
