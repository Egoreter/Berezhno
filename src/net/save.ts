import type { SimState } from '../sim'
import type { Progress } from '../campaign/progress'

/**
 * Формат сохранения. Одинаков для сервера и для офлайн-сборки (localStorage).
 * Поминутная запись прошлых дней не хранится — она нужна только итогам последнего дня
 * и разрослась бы до мегабайтов к концу кампании.
 */

export const SAVE_VERSION = 1

export type SaveData = {
  sim: SimState
  /** Состояние на начало текущего дня — для «Начать день заново». */
  dayStart: SimState
  progress: Progress
}

export type PackedSave = SaveData & { v: number; savedAt: string }

export function compactSim(sim: SimState): SimState {
  const last = sim.history.length - 1
  return { ...sim, history: sim.history.map((h, i) => (i === last ? h : { ...h, minutes: [] })) }
}

export function packSave(data: SaveData): PackedSave {
  return {
    v: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    sim: compactSim(data.sim),
    dayStart: compactSim(data.dayStart),
    progress: data.progress,
  }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/**
 * Распаковка с проверкой формы. Сохранение — внешние данные (сервер, localStorage):
 * чужая версия или битая структура дают null, и игра начинается заново, а не падает.
 */
export function unpackSave(raw: unknown): SaveData | null {
  if (!isObject(raw) || raw['v'] !== SAVE_VERSION) return null
  const { sim, dayStart, progress } = raw
  if (!isSim(sim) || !isSim(dayStart) || !isProgress(progress)) return null
  return { sim, dayStart, progress }
}

function isSim(x: unknown): x is SimState {
  return isObject(x) &&
    typeof x['seed'] === 'number' &&
    typeof x['dayIndex'] === 'number' &&
    typeof x['tick'] === 'number' &&
    Array.isArray(x['tasks']) &&
    Array.isArray(x['files']) &&
    Array.isArray(x['history']) &&
    isObject(x['rng']) &&
    isObject(x['kaizen'])
}

function isProgress(x: unknown): x is Progress {
  return isObject(x) &&
    x['version'] === 1 &&
    typeof x['day'] === 'number' &&
    typeof x['phase'] === 'string' &&
    isObject(x['results']) &&
    isObject(x['minigames']) &&
    Array.isArray(x['shownEvents'])
}
