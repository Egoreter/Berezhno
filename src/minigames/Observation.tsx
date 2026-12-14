import { useMemo, useState } from 'react'
import { CONTENT, t } from '../content-api'
import { formatClock, MINUTE_CATEGORIES, type MinuteCategory } from '../sim'
import { useGame } from '../state/store'
import { categoryLabel, detailLabel } from '../ui/lookup'
import { play } from '../audio/foley'
import { MgFrame, ResultBar, type Finish } from './Frame'
import { buildEpisodes, scoreObservation } from './logic'

export function Observation({ onFinish }: { onFinish: Finish }): JSX.Element {
  const def = CONTENT.minigames.observation
  const minutes = useGame((s) => s.sim.minutes)

  const episodes = useMemo(() => buildEpisodes(minutes, { count: def.episodes, minMinutes: def.minEpisodeMinutes }), [minutes, def])
  const [tags, setTags] = useState<Record<string, MinuteCategory>>({})
  const [result, setResult] = useState<{ score: number; correct: number } | null>(null)
  const total = Math.max(1, minutes.length)
  const ready = episodes.every((e) => tags[e.id])

  const check = (): void => {
    setResult(scoreObservation(episodes, tags))
    play('stamp')
  }
  // Очки — при уходе с экрана, а не при проверке: перезагрузка до «Дальше» не даёт получить их дважды.
  const finish = (r: { score: number; correct: number }): void => {
    const amount = r.correct * def.kpPerCorrect
    onFinish(r.score, amount > 0 ? [{ t: 'bonusKp', amount }] : [])
  }

  return (
    <MgFrame kicker={t('mg.name.observation')} title={def.title} intro={def.intro}
      footer={result ? <ResultBar game="observation" score={result.score} onNext={() => finish(result)}>
        {t('obs.kp').replace('{{count}}', `${result.correct} / ${episodes.length}`).replace('{{kp}}', String(result.correct * def.kpPerCorrect))}
      </ResultBar>
        : <button type="button" className="primary big" disabled={!ready && episodes.length > 0} onClick={() => (episodes.length === 0 ? onFinish(0) : check())}>{episodes.length === 0 ? t('mg.next') : t('mg.check')}</button>}>
      {episodes.length === 0 && <p className="empty">{t('obs.empty')}</p>}
      <div className="tape" aria-hidden="true">
        {episodes.map((e, i) => (
          <span key={e.id} className="tape-mark" data-result={result ? String(tags[e.id] === e.category) : undefined}
            style={{ left: `${(e.from / total) * 100}%`, width: `${Math.max(1.2, (e.minutes / total) * 100)}%` }}>{i + 1}</span>
        ))}
      </div>
      <ol className="episodes">
        {episodes.map((e, i) => (
          <li key={e.id} data-result={result ? String(tags[e.id] === e.category) : undefined}>
            <div className="ep-head">
              <span className="ep-num mono">{i + 1}</span>
              <span className="mono">{formatClock(e.from)}–{formatClock(e.from + e.minutes)}</span>
              <b>{detailLabel(e.detail)}</b>
              <span className="mono muted">{e.minutes} {t('summary.units.min')}</span>
            </div>
            <div className="q-options chips">
              {MINUTE_CATEGORIES.map((c) => (
                <button key={c} type="button" aria-pressed={tags[e.id] === c} disabled={!!result} data-right={result ? c === e.category : undefined}
                  onClick={() => setTags({ ...tags, [e.id]: c })}>{categoryLabel(c)}</button>
              ))}
            </div>
            {result && <p className="q-explain">{t(`obs.why.${e.category}`)}</p>}
          </li>
        ))}
      </ol>
    </MgFrame>
  )
}
