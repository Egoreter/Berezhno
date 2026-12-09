import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

/**
 * Пароли — scrypt с солью на пользователя; сессии — случайный токен в куке,
 * в базе только его SHA-256: утечка базы не даёт войти чужими сессиями.
 */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 }

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number; maxmem: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, SCRYPT.keylen, SCRYPT)
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [, n, r, p, saltB64, keyB64] = parts as [string, string, string, string, string, string]
  const expected = Buffer.from(keyB64, 'base64')
  const key = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  })
  return key.length === expected.length && timingSafeEqual(key, expected)
}

/** Хэш для несуществующего пользователя: проверка занимает столько же времени, логин не угадать по задержке. */
let dummy: Promise<string> | null = null
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(12).toString('hex'))
  return dummy
}

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex')
}

/** Сравнение секретов постоянного времени (код приглашения). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

/* ─── Ограничение частоты ─────────────────────────────────────────── */

/**
 * Скользящее окно в памяти процесса. Стенд — один процесс, этого достаточно;
 * за туннелем ключ — IP из заголовка прокси (см. TRUST_PROXY).
 */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  private readonly limit: number
  private readonly windowMs: number

  constructor(limit: number, windowMs: number) {
    this.limit = limit
    this.windowMs = windowMs
  }

  /** true — можно; false — лимит исчерпан. Отказ не продлевает окно. */
  take(key: string, now = Date.now()): boolean {
    const from = now - this.windowMs
    const list = (this.hits.get(key) ?? []).filter((t) => t > from)
    if (list.length >= this.limit) {
      this.hits.set(key, list)
      return false
    }
    list.push(now)
    this.hits.set(key, list)
    if (this.hits.size > 10_000) this.sweep(now)
    return true
  }

  reset(key: string): void {
    this.hits.delete(key)
  }

  private sweep(now: number): void {
    const from = now - this.windowMs
    for (const [k, list] of this.hits) if (!list.some((t) => t > from)) this.hits.delete(k)
  }
}
