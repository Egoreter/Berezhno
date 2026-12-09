/**
 * Общие инструменты мини-игр и практики. Чистые функции, без Math.random:
 * одно и то же упражнение у всех игроков перемешано одинаково, а тест знает как.
 */

/** Длина наибольшей общей подпоследовательности. Мера «насколько порядок верный», терпимая к одной перестановке. */
export function lcsLength<T>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0 || b.length === 0) return 0
  let prev = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    const row = new Array<number>(b.length + 1).fill(0)
    for (let j = 1; j <= b.length; j++) {
      row[j] = a[i - 1] === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, row[j - 1]!)
    }
    prev = row
  }
  return prev[b.length]!
}

/** mulberry32 — для перемешивания упражнений. В ядро не попадает: там свой xoshiro. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Перестановка 0…n−1 по seed. Никогда не возвращает исходный порядок, если n > 1. */
export function seededOrder(n: number, seed: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i)
  if (n < 2) return out
  const rnd = mulberry32(seed * 2654435761)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  if (out.every((v, i) => v === i)) {
    const first = out.shift()!
    out.push(first)
  }
  return out
}

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

/** Округление счёта до сотых, чтобы 0.7 из дробей не превращалось в 0.6999. */
export const round2 = (x: number): number => Math.round(x * 100) / 100
