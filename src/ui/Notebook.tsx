import { useState } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '@state/store'
import { Order, Tasks } from '@sim/index'
import { errorLabel } from './lookup'

/**
 * ТЗ §13.2. Блокнот наставника — главное меню игры. Заменяет собой паузу-меню.
 * Числовое значение выносливости видно ТОЛЬКО здесь, и только если игрок сам открыл (§7.3).
 */
type Tab = 'today' | 'metrics' | 'standards' | 'settings'

export function Notebook(): JSX.Element {
  const sim = useGame((s) => s.sim)
  const settings = useGame((s) => s.settings)
  const setSettings = useGame((s) => s.setSettings)
  const [tab, setTab] = useState<Tab>('today')

  const eff = Order.effectiveAll(sim.order)
  const returning = sim.tasks.filter((x) => x.returnOnDay !== null && x.status === 'closed')

  return (
    <div className="notebook-page">
      <div className="row" style={{ marginBottom: 10 }}>
        {(['today', 'metrics', 'standards', 'settings'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
            {t(`notebook.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <>
          <h2>{CONTENT.campaign.chapters[sim.chapterIndex]?.title ?? ''}</h2>
          <h3>{t('notebook.tabs.today')}</h3>
          <p>
            {t('summary.metrics.wip')}: <span className="mono">{Tasks.wip(sim)}</span><br />
            {t('summary.metrics.closed')}: <span className="mono">{sim.closedToday}</span><br />
            {t('summary.metrics.interruptions')}: <span className="mono">{sim.interruptionsToday}</span>
          </p>
          {returning.length > 0 && (
            <>
              <h3>{t('errors.returnedTitle')}</h3>
              <ul>
                {returning.slice(0, 6).map((x) => (
                  <li key={x.id} className="mono">
                    № {x.inNumber} — {x.errors.map((e) => errorLabel(e.kind)).join('; ')}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {tab === 'metrics' && (
        <>
          <h3>{t('notebook.order')}</h3>
          <p className="mono">
            S1 {eff.s1.toFixed(2)} · S2 {eff.s2.toFixed(2)} · S3 {eff.s3.toFixed(2)} · S4 {eff.s4.toFixed(2)} · S5 {eff.s5.toFixed(2)}
          </p>
          <h3>{t('notebook.focus')} / {t('notebook.stamina')}</h3>
          <p className="mono">{sim.focus.toFixed(2)} / {sim.stamina.toFixed(2)}</p>
          <h3>{t('kaizen.kp')}</h3>
          <p className="mono">{sim.kaizen.kp} KP · {sim.kaizen.influence} ВЛ</p>
        </>
      )}

      {tab === 'standards' && (
        <>
          <h3>{t('notebook.tabs.standards')}</h3>
          {sim.kaizen.standards.length === 0 ? (
            <p>{t('notebook.noStandards')}</p>
          ) : (
            <ul>
              {sim.kaizen.standards.map((id) => (
                <li key={id}>{CONTENT.kaizenById.get(id)?.title ?? id}</li>
              ))}
            </ul>
          )}
          <p className="muted" style={{ fontSize: '0.9em' }}>{t('kaizen.standardNote')}</p>
        </>
      )}

      {tab === 'settings' && (
        <>
          <h3>{t('settings.title')}</h3>
          <label className="row">
            <input type="checkbox" checked={settings.reducedMotion}
              onChange={(e) => setSettings({ reducedMotion: e.target.checked })} />
            {t('settings.reducedBlur')}
          </label>
          <label className="row">
            <input type="checkbox" checked={settings.dyslexicFont}
              onChange={(e) => setSettings({ dyslexicFont: e.target.checked })} />
            {t('settings.dyslexicFont')}
          </label>
          <label className="row">
            <input type="checkbox" checked={settings.softInterruptions}
              onChange={(e) => setSettings({ softInterruptions: e.target.checked })} />
            {t('settings.softInterruptions')}
          </label>
          <label className="row">
            {t('settings.textScale')}
            <input type="range" min="1" max="2" step="0.1" value={settings.textScale}
              onChange={(e) => setSettings({ textScale: Number(e.target.value) })} />
            <span className="mono">{Math.round(settings.textScale * 100)} %</span>
          </label>
          <label className="row">
            {t('settings.volumeFoley')}
            <input type="range" min="0" max="1" step="0.05" value={settings.volumeFoley}
              onChange={(e) => setSettings({ volumeFoley: Number(e.target.value) })} />
          </label>
          <label className="row">
            {t('settings.volumeAmbience')}
            <input type="range" min="0" max="1" step="0.05" value={settings.volumeAmbience}
              onChange={(e) => setSettings({ volumeAmbience: Number(e.target.value) })} />
          </label>
        </>
      )}
    </div>
  )
}
