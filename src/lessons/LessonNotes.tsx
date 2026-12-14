import { useState } from 'react'
import { CONTENT, t, type DayDef } from '../content-api'
import { Figure } from '../art/figures'
import { Portrait } from '../art/Portrait'
import './learning.css'

/** Одна и та же памятка до смены и в рабочем блокноте. Ответов игрока здесь нет. */
export function LessonNotes({ day }: { day: DayDef }): JSX.Element {
  const [index, setIndex] = useState(0)
  const pages = day.lesson.pages
  const page = pages[index]!
  const mentor = CONTENT.colleagueById.get(day.mentor)
  return (
    <section className="lesson-notes" aria-label="Разбор урока">
      <nav aria-label={t('lesson.progress')}>
        {pages.map((p, i) => (
          <button type="button" key={p.title} aria-pressed={i === index} onClick={() => setIndex(i)}>{p.title}</button>
        ))}
      </nav>
      <article aria-live="polite">
        <div>
          <h2>{page.title}</h2>
          <p className="nb-text">{page.text}</p>
          {page.example && <aside className="sticky-note"><b>{t('lesson.inOffice')}</b> {page.example}</aside>}
          {mentor && (
            <div className="nb-sign">
              <Portrait id={mentor.id} name={mentor.name} age={mentor.age} mood="smile" size={48} />
              <span>{t('lesson.signed')}</span>
            </div>
          )}
        </div>
        <Figure id={page.figure} className="nb-figure" />
      </article>
    </section>
  )
}
