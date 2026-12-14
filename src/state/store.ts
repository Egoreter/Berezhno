import { create } from 'zustand'
import {
  createInitialState, tick, startNextDay, endDay,
  type Difficulty, type InputLogEntry, type PlayerInput, type SimState,
} from '@sim/index'

/**
 * Слой между ядром и интерфейсом. Ядро остаётся чистым: сюда складываются
 * seed, лог ввода и то, что относится к окнам, а не к симуляции.
 */

export type WindowId = 'sed' | 'files' | 'notebook' | 'summary' | 'kaizen' | 'doc' | 'kanban' | 'dept'

export type WindowState = {
  id: WindowId
  open: boolean
  minimized: boolean
  x: number
  y: number
  w: number
  h: number
  z: number
}

export type Settings = {
  reducedMotion: boolean
  textScale: number
  dyslexicFont: boolean
  softInterruptions: boolean
  colorShapes: boolean
  volumeFoley: number
  volumeAmbience: number
}

type Store = {
  sim: SimState
  log: InputLogEntry[]
  windows: Record<WindowId, WindowState>
  topZ: number
  selectedTaskId: string | null
  selectedFolderId: string
  settings: Settings
  /** Текущая скорость хода времени в простое: 0 (пауза), 1, 2, 4. */
  speed: number
  /** Последнее действие — чтобы интерфейс мог дать отдачу (ТЗ §13.4). */
  lastPulse: { key: string; at: number } | null
  /** Шаг обучения; null — обучение закрыто. */
  tourStep: number | null

  dispatch: (input: PlayerInput) => void
  idleMinute: () => void
  finishDay: () => void
  nextDay: () => void
  restart: (seed: number, difficulty: Difficulty) => void
  /** Загрузить сохранённое состояние симуляции. */
  load: (sim: SimState) => void
  /** Утро: окна по местам, скорость 1×. */
  prepareDay: () => void

  openWindow: (id: WindowId) => void
  closeWindow: (id: WindowId) => void
  toggleMinimize: (id: WindowId) => void
  focusWindow: (id: WindowId) => void
  moveWindow: (id: WindowId, x: number, y: number) => void
  resizeWindow: (id: WindowId, w: number, h: number) => void
  selectTask: (id: string | null) => void
  selectFolder: (id: string) => void
  setSpeed: (n: number) => void
  setSettings: (patch: Partial<Settings>) => void
  pulse: (key: string) => void
  setTourStep: (n: number | null) => void
}

const START_SEED = 20260908

/** История фокуса сохраняется в z. Закрытие окна открывает предыдущее. */
export function activeWindow({ windows }: Pick<Store, 'windows'>): WindowId | undefined {
  let front: WindowState | undefined
  for (const w of Object.values(windows)) {
    if (w.open && !w.minimized && (!front || w.z > front.z)) front = w
  }
  return front?.id
}

/** Желаемые размеры. Реальную область ограничивают панели и высота шапки в CSS. */
function layout(): Record<WindowId, WindowState> {
  const mk = (id: WindowId, w: number, h: number): WindowState =>
    ({ id, open: id === 'sed', minimized: false, x: 118, y: 74, w, h, z: 0 })
  return {
    sed: mk('sed', 1020, 760),
    files: mk('files', 990, 720),
    doc: mk('doc', 960, 880),
    notebook: mk('notebook', 900, 730),
    summary: mk('summary', 1040, 700),
    kaizen: mk('kaizen', 1100, 760),
    kanban: mk('kanban', 1060, 740),
    dept: mk('dept', 1020, 740),
  }
}

export const useGame = create<Store>((set, get) => ({
  sim: createInitialState({ seed: START_SEED, difficulty: 'standard' }),
  log: [],
  windows: layout(),
  topZ: 6,
  selectedTaskId: null,
  /** Открывается там, где лежит собственный беспорядок, а не на пустом корне. */
  selectedFolderId: 'f_work',
  speed: 1,
  lastPulse: null,
  tourStep: null,
  settings: {
    reducedMotion: false,
    textScale: 1,
    dyslexicFont: false,
    softInterruptions: false,
    colorShapes: true,
    volumeFoley: 0.7,
    volumeAmbience: 0.35,
  },

  dispatch: (input) =>
    set((s) => ({
      sim: tick(s.sim, input),
      log: [...s.log, { tick: s.sim.tick, day: s.sim.dayIndex, input }],
    })),

  idleMinute: () => set((s) => (s.sim.dayOver ? s : { sim: tick(s.sim, null) })),

  finishDay: () =>
    set((s) => ({
      sim: endDay(s.sim),
      log: [...s.log, { tick: s.sim.tick, day: s.sim.dayIndex, input: { t: 'endDay' } }],
    })),

  nextDay: () =>
    set((s) => ({
      sim: startNextDay(s.sim),
      log: [...s.log, { tick: s.sim.tick, day: s.sim.dayIndex, input: { t: 'startNextDay' } }],
      selectedTaskId: null,
      // Вчерашняя карточка утром не нужна — пустое окно только мешает.
      windows: { ...s.windows, doc: { ...s.windows.doc, open: false } },
    })),

  restart: (seed, difficulty) =>
    set(() => ({
      sim: createInitialState({ seed, difficulty }),
      log: [],
      windows: layout(),
      topZ: 8,
      selectedTaskId: null,
      speed: 1,
    })),

  load: (sim) =>
    set(() => ({ sim, log: [], windows: layout(), topZ: 8, selectedTaskId: null, speed: 1 })),

  prepareDay: () =>
    set(() => ({ windows: layout(), topZ: 8, selectedTaskId: null, speed: 1 })),

  openWindow: (id) =>
    set((s) => {
      const z = s.topZ + 1
      return {
        topZ: z,
        windows: { ...s.windows, [id]: { ...s.windows[id], open: true, minimized: false, z } },
      }
    }),

  closeWindow: (id) =>
    set((s) => ({ windows: { ...s.windows, [id]: { ...s.windows[id], open: false } } })),

  toggleMinimize: (id) => {
    if (get().windows[id].minimized) get().openWindow(id)
    else set((s) => ({ windows: { ...s.windows, [id]: { ...s.windows[id], minimized: true } } }))
  },

  focusWindow: (id) =>
    set((s) => {
      if (activeWindow(s) === id) return s
      const z = s.topZ + 1
      return { topZ: z, windows: { ...s.windows, [id]: { ...s.windows[id], z, minimized: false } } }
    }),

  moveWindow: (id, x, y) =>
    set((s) => ({ windows: { ...s.windows, [id]: { ...s.windows[id], x, y } } })),

  resizeWindow: (id, w, h) =>
    set((s) => ({ windows: { ...s.windows, [id]: { ...s.windows[id], w, h } } })),

  selectTask: (id) => set(() => ({ selectedTaskId: id })),
  selectFolder: (id) => set(() => ({ selectedFolderId: id })),
  setSpeed: (n) => set(() => ({ speed: n })),
  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
  pulse: (key) => set(() => ({ lastPulse: { key, at: get().sim.tick } })),
  setTourStep: (n) => set(() => ({ tourStep: n })),
}))
