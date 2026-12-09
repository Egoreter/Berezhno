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

/** Окна раскладываются по размеру экрана: крупный шрифт не должен уезжать за край. */
function layout(): Record<WindowId, WindowState> {
  const vw = typeof window === 'undefined' ? 1440 : window.innerWidth
  const vh = typeof window === 'undefined' ? 900 : window.innerHeight
  const free = Math.max(640, vw - 312) // справа — колонка людей: очередь и прерывания
  const mk = (id: WindowId, x: number, y: number, w: number, h: number, open: boolean, z: number): WindowState =>
    ({ id, open, minimized: false, x, y, w: Math.min(w, free - x), h: Math.min(h, vh - y - 16), z })
  return {
    sed: mk('sed', 112, 70, 900, 640, true, 2),
    files: mk('files', 260, 140, 860, 540, false, 1),
    doc: mk('doc', Math.max(110, free - 820), 64, 800, 900, false, 3),
    notebook: mk('notebook', 220, 80, 760, 620, false, 4),
    summary: mk('summary', 120, 60, 1040, 700, false, 5),
    kaizen: mk('kaizen', 100, 52, 1100, 760, false, 6),
    kanban: mk('kanban', 150, 90, 860, 520, false, 7),
    dept: mk('dept', 170, 80, 840, 560, false, 8),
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

  toggleMinimize: (id) =>
    set((s) => ({
      windows: { ...s.windows, [id]: { ...s.windows[id], minimized: !s.windows[id].minimized } },
    })),

  focusWindow: (id) =>
    set((s) => {
      if (s.windows[id].z === s.topZ) return s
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
