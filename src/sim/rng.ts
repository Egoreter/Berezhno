import type { SimState } from './types'

/**
 * ТЗ §17.4: детерминизм — обязательное требование.
 * xoshiro128** на 32-битной арифметике. Никакого Math.random во всём src/sim.
 * Состояние генератора сериализуемо и живёт внутри SimState.
 */

export type RngState = readonly [number, number, number, number]

/** Имена потоков. Изменение одного не должно сдвигать другие (ТЗ §17.4). */
export type RngStreamName = 'flow' | 'errors' | 'citizens' | 'events'
export const RNG_STREAMS: readonly RngStreamName[] = ['flow', 'errors', 'citizens', 'events']

export type RngStreams = Record<RngStreamName, RngState>

function splitmix32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x9e3779b9) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 16), 0x21f0aaad)
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97)
    return (t ^ (t >>> 15)) >>> 0
  }
}

/** Ровно один и тот же seed + имя потока = один и тот же стартовый вектор. */
export function seedStream(seed: number, stream: RngStreamName): RngState {
  let h = 2166136261 >>> 0
  for (let i = 0; i < stream.length; i++) {
    h ^= stream.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  const gen = splitmix32((seed ^ h) >>> 0)
  return [gen(), gen(), gen(), gen()]
}

export function seedAllStreams(seed: number): RngStreams {
  return {
    flow: seedStream(seed, 'flow'),
    errors: seedStream(seed, 'errors'),
    citizens: seedStream(seed, 'citizens'),
    events: seedStream(seed, 'events'),
  }
}

const rotl = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0

export interface Rng {
  /** [0, 1) */
  next(): number
  /** [0, n) целое */
  int(n: number): number
  /** [min, max] целое, включительно */
  range(min: number, max: number): number
  chance(p: number): boolean
  pick<T>(items: readonly T[]): T
  /** Состояние для записи обратно в SimState. */
  state(): RngState
}

/**
 * Локальный, не глобальный. Создаётся из состояния, отдаёт новое состояние.
 * Снаружи функция остаётся чистой.
 */
export function makeRng(init: RngState): Rng {
  let [s0, s1, s2, s3] = init as [number, number, number, number]

  const nextU32 = (): number => {
    const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7) >>> 0, 9) >>> 0
    const t = (s1 << 9) >>> 0
    s2 = (s2 ^ s0) >>> 0
    s3 = (s3 ^ s1) >>> 0
    s1 = (s1 ^ s2) >>> 0
    s0 = (s0 ^ s3) >>> 0
    s2 = (s2 ^ t) >>> 0
    s3 = rotl(s3, 11)
    return result
  }

  return {
    next: () => nextU32() / 4294967296,
    int: (n) => (n <= 0 ? 0 : Math.floor((nextU32() / 4294967296) * n)),
    range: (min, max) => min + Math.floor((nextU32() / 4294967296) * (max - min + 1)),
    chance: (p) => nextU32() / 4294967296 < p,
    pick: <T,>(items: readonly T[]): T => {
      const i = Math.floor((nextU32() / 4294967296) * items.length)
      return items[Math.min(i, items.length - 1)] as T
    },
    state: () => [s0, s1, s2, s3] as RngState,
  }
}

/** Прогнать функцию на потоке и вернуть и результат, и новое состояние потока. */
export function withStream<T>(
  streams: RngStreams,
  name: RngStreamName,
  fn: (rng: Rng) => T,
): [T, RngStreams] {
  const rng = makeRng(streams[name])
  const value = fn(rng)
  return [value, { ...streams, [name]: rng.state() }]
}

/** Изменить только выбранный поток в состоянии симуляции. */
export function withRng<T>(state: SimState, stream: RngStreamName, fn: (rng: Rng) => T): [T, SimState] {
  const [value, rng] = withStream(state.rng, stream, fn)
  return [value, { ...state, rng }]
}
