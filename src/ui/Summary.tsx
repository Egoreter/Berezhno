import { useMemo, useState } from 'react'
import { CONTENT, t } from '../content-api'
import { useGame } from '@state/store'
import { MINUTE_CATEGORIES, Metrics, formatClock, type DayMetrics, type MinuteCategory } from '@sim/index'
import { categoryLabel, detailLabel, workTime } from './lookup'

/**
 * ТЗ §13.3. Разворот блокнота. Слева — полоса дня, справа — пять метрик
 * с дельтой ко вчера и спарклайном за всю игру.
 * Наведение на отрезок показывает конкретный эпизод.
 */
export function Summary({ hideDayBar = false }: { hideDayBar?: boolean }): JSX.Element {
  const history = useGame((s) => s.sim.history)
  const day = history[history.length - 1]
  const prev = history[history.length - 2]
  const [hover, setHover] = useState<string | null>(null)

  if (!day) return <p className="empty">—</p>

  return (
    <div className="summary-body">
      {!hideDayBar && <>
      <h3>{t('summary.dayBar')}</h3>

      <DayBar day={day} onHover={setHover} />
      <p className="mono" style={{ minHeight: 22, color: 'var(--ink-soft)' }}>{hover ?? ' '}</p>

      <div className="legend">
        {MINUTE_CATEGORIES.map((c) => (
          day.byCategory[c] > 0 && (
            <span key={c}>
              <i className={`cat-${c}`} />
              {categoryLabel(c)} — <span className="mono">{day.byCategory[c]}</span>
            </span>
          )
        ))}
      </div>
      </>}

      <h3>{t('notebook.tabs.metrics')}</h3>
      <div className="metrics">
        <Metric label={t('summary.metrics.va')} value={`${Math.round(day.va * 100)} ${t('summary.units.percent')}`}
          delta={prev ? Math.round((day.va - prev.va) * 100) : null} history={history} pick={(d) => d.va} />
        <Metric label={t('summary.metrics.closed')} value={`${day.closed} ${t('summary.units.pieces')}`}
          delta={prev ? day.closed - prev.closed : null} history={history} pick={(d) => d.closed} />
        <Metric label={t('summary.metrics.wip')} value={`${day.wipEnd} ${t('summary.units.pieces')}`}
          delta={prev ? day.wipEnd - prev.wipEnd : null} history={history} pick={(d) => d.wipEnd} />
        <Metric label={t('summary.metrics.rework')} value={`${day.reworks} ${t('summary.units.pieces')}`}
          delta={prev ? day.reworks - prev.reworks : null} history={history} pick={(d) => d.reworks} />
        <Metric label={t('summary.metrics.overdue')} value={`${day.overdueCitizens} ${t('summary.units.pieces')}`}
          delta={prev ? day.overdueCitizens - prev.overdueCitizens : null} history={history} pick={(d) => d.overdueCitizens} />
        <Metric label={t('summary.metrics.interruptions')} value={`${day.interruptions}`}
          delta={prev ? day.interruptions - prev.interruptions : null} history={history} pick={(d) => d.interruptions} />
        <Metric label={t('summary.metrics.overtime')} value={`${day.overtimeMinutes} ${t('summary.units.min')}`}
          delta={prev ? day.overtimeMinutes - prev.overtimeMinutes : null} history={history} pick={(d) => d.overtimeMinutes} />
      </div>

      <RouteDayBlock day={day} />

      <div className="row" style={{ marginTop: 18 }}>
        <button type="button" onClick={() => downloadCsv(history)}>{t('notebook.exportCsv')}</button>
      </div>
    </div>
  )
}

/**
 * Маршруты за день: сколько документы ждали согласующих и сколько из этого — у тех,
 * кто ничего не добавляет. Имена лишних называются, документы — нет: какой шаг где лишний,
 * игрок разбирается сам (ТЗ §7.1: «в конце показывается, сколько потерь осталось неопознанными»).
 */
function RouteDayBlock({ day }: { day: DayMetrics }): JSX.Element {
  const r = day.route
  const visits = Object.entries(r.wasteVisits).sort((a, b) => b[1] - a[1])
  return (
    <>
      <h3>{t('summary.route.title')}</h3>
      {r.sent === 0 ? <p>{t('summary.route.none')}</p> : (
        <p>
          {t('summary.route.sent')}: <span className="mono">{r.sent}</span><br />
          {t('summary.route.wait')}: <span className="mono">~{workTime(r.waitMinutes)}</span>
          {r.wasteMinutes > 0 && <>, {t('summary.route.waste')}: <span className="mono">~{workTime(r.wasteMinutes)}</span></>}
          {visits.length > 0 && (
            <>
              <br />{t('summary.route.visits')}:{' '}
              {visits.map(([a, n]) => `${CONTENT.approverById.get(a)?.name ?? a} ×${n}`).join(', ')}
            </>
          )}
        </p>
      )}
      {r.insights > 0 && <p>{t('summary.route.insights')}: <span className="mono">{r.insights}</span></p>}
    </>
  )
}

/** Полоса дня: каждая минута — свой отрезок, соседние одинаковые склеены. */
export function DayBar({ day, onHover }: { day: DayMetrics; onHover: (s: string | null) => void }): JSX.Element {
  const runs = useMemo(() => {
    const out: { category: MinuteCategory; detail: string; from: number; len: number }[] = []
    for (const m of day.minutes) {
      const last = out[out.length - 1]
      if (last && last.category === m.category && last.detail === m.detail) last.len += 1
      else out.push({ category: m.category, detail: m.detail, from: m.tick, len: 1 })
    }
    return out
  }, [day.minutes])

  const total = Math.max(1, day.minutes.length)

  return (
    <>
      <div className="row mono" style={{ justifyContent: 'space-between', fontSize: '0.86em', color: 'var(--ink-faint)' }}>
        <span>{formatClock(0)}</span>
        <span>{formatClock(Math.max(0, day.minutes.length - 1))}</span>
      </div>
      <div className="daybar" role="img" aria-label={`${t('summary.dayBar')}: ${Math.round(day.va * 100)}%`}>
        {runs.map((r, i) => (
          <span
            key={i}
            className={`cat-${r.category}`}
            style={{ width: `${(r.len / total) * 100}%` }}
            title={`${formatClock(r.from)} · ${categoryLabel(r.category)} · ${detailLabel(r.detail)}, ${r.len} ${t('summary.units.min')}`}
            onMouseEnter={() => onHover(`${formatClock(r.from)} — ${detailLabel(r.detail)}, ${r.len} ${t('summary.units.min')} · ${categoryLabel(r.category)}`)}
            onMouseLeave={() => onHover(null)}
          />
        ))}
      </div>
    </>
  )
}

function Metric({
  label, value, delta, history, pick,
}: {
  label: string
  value: string
  delta: number | null
  history: readonly DayMetrics[]
  pick: (d: DayMetrics) => number
}): JSX.Element {
  return (
    <>
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      <span className="delta">
        {delta !== null && `${delta > 0 ? '+' : ''}${delta} ${t('summary.deltaYesterday')}`}
        {' '}
        <Sparkline points={Metrics.series(history, pick)} />
      </span>
    </>
  )
}

function Sparkline({ points }: { points: number[] }): JSX.Element | null {
  if (points.length < 2) return null
  const max = Math.max(...points, 1)
  const min = Math.min(...points, 0)
  const span = Math.max(1e-6, max - min)
  const w = 62
  const h = 14
  const d = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(i / (points.length - 1)) * w},${h - ((p - min) / span) * h}`)
    .join(' ')
  return (
    <svg width={w} height={h} aria-hidden="true" style={{ verticalAlign: '-2px' }}>
      <path d={d} fill="none" stroke="var(--ink-stamp)" strokeWidth="1" />
    </svg>
  )
}

function downloadCsv(history: readonly DayMetrics[]): void {
  const blob = new Blob(['﻿' + Metrics.toCsv(history)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'berezhlivy-kabinet-metrics.csv'
  a.click()
  URL.revokeObjectURL(url)
}
