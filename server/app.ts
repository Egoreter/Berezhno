import { Hono, type Context, type Next } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { secureHeaders } from 'hono/secure-headers'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { isIP } from 'node:net'
import type { Config } from './config.ts'
import type { Db, UserRow } from './db.ts'
import { RateLimiter, dummyHash, hashPassword, newToken, safeEqual, sha256, verifyPassword } from './security.ts'

/**
 * HTTP-слой стенда. Ответы — конверт { ok, data } / { ok: false, error }.
 * Защита: сессия в HttpOnly-куке, CSRF — SameSite + обязательный заголовок + проверка Origin,
 * ограничение частоты на вход и регистрацию, лимит размера тела, строгий CSP.
 */

export const SESSION_COOKIE = 'bk_session'
export const CSRF_HEADER = 'x-requested-with'
export const CSRF_VALUE = 'berezhno'

type Env = { Variables: { user: UserRow | null; ip: string } }
export type Deps = { db: Db; config: Config; clientIp?: (c: Context) => string }

const LoginSchema = z.object({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,31}$/),
  password: z.string().min(1).max(128),
})
const RegisterSchema = z.object({
  login: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,31}$/),
  password: z.string().min(8).max(128),
  // Имя для доски почёта: без управляющих символов и угловых скобок.
  displayName: z.string().trim().min(2).max(40).regex(/^[^\u0000-\u001f\u007f<>]+$/),
  invite: z.string().max(64).optional().default(''),
})
const SaveSchema = z.object({
  save: z.object({
    v: z.literal(1),
    savedAt: z.string().max(40),
    sim: z.record(z.string(), z.unknown()),
    dayStart: z.record(z.string(), z.unknown()),
    progress: z.object({
      version: z.literal(1),
      day: z.number().int().min(0).max(1000),
      phase: z.string().max(20),
      results: z.record(z.string().regex(/^\d{1,3}$/), z.object({ stars: z.number().int().min(0).max(3) }).passthrough()),
    }).passthrough(),
  }),
  summary: z.object({ day: z.number().int().min(0).max(1000), stars: z.number().int().min(0).max(1000), rank: z.string().max(80) }),
})

const ok = <T>(c: Context, data: T, status: 200 | 201 = 200) => c.json({ ok: true, data }, status)
const fail = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500, error: string) => c.json({ ok: false, error }, status)
const publicUser = (u: UserRow) => ({ login: u.login, displayName: u.display_name, role: u.role })

export function createApp({ db, config, clientIp }: Deps): Hono<Env> {
  const app = new Hono<Env>()
  const loginByIp = new RateLimiter(20, 10 * 60_000)
  // Подбор пароля к одной учётке с одного адреса — 10 попыток; со всех адресов — 100:
  // чужие попытки не запирают владельца, а распределённый перебор упирается в потолок.
  const loginByNameIp = new RateLimiter(10, 10 * 60_000)
  const loginByName = new RateLimiter(100, 10 * 60_000)
  const registerByIp = new RateLimiter(5, 60 * 60_000)
  const apiByIp = new RateLimiter(600, 60_000)
  const sessionMs = config.sessionDays * 24 * 60 * 60_000

  app.use('*', secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
    referrerPolicy: 'same-origin',
    strictTransportSecurity: config.cookieSecure ? 'max-age=31536000; includeSubDomains' : false,
  }))

  /* ─── Общее для API: IP, частота, CSRF, сессия ─────────────────── */

  app.use('/api/*', async (c: Context<Env>, next: Next) => {
    c.header('Cache-Control', 'no-store')
    const ip = clientIp ? clientIp(c) : fromProxy(c, config.trustProxy)
    c.set('ip', ip)
    if (!apiByIp.take(ip)) return fail(c, 429, 'tooMany')

    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (c.req.header(CSRF_HEADER) !== CSRF_VALUE) return fail(c, 403, 'forbidden')
      const origin = c.req.header('origin')
      if (origin && !allowedOrigin(origin, c.req.url, config.publicOrigin)) return fail(c, 403, 'forbidden')
    }

    const token = getCookie(c, SESSION_COOKIE)
    const user = token && token.length <= 128 ? db.sessionUser(sha256(token)) ?? null : null
    c.set('user', user)
    await next()
  })

  const requireUser = async (c: Context<Env>, next: Next) => {
    const user = c.get('user')
    if (!user) return fail(c, 401, 'unauthorized')
    await next()
  }
  const requireAdmin = async (c: Context<Env>, next: Next) => {
    if (c.get('user')?.role !== 'admin') return fail(c, 403, 'forbidden')
    await next()
  }

  const startSession = (c: Context<Env>, user: UserRow): void => {
    const token = newToken()
    db.insertSession(sha256(token), user.id, Date.now() + sessionMs)
    db.touchUser(user.id)
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true, sameSite: 'Lax', secure: config.cookieSecure, path: '/', maxAge: Math.floor(sessionMs / 1000),
    })
  }

  /* ─── Маршруты ─────────────────────────────────────────────────── */

  app.get('/api/health', (c) => ok(c, { status: 'ok' }))
  // Проверка через внешний прокси: тот же CSRF-фильтр, без аккаунта и попыток входа.
  app.post('/api/health', (c) => c.req.header('origin') ? c.body(null, 204) : fail(c, 403, 'forbidden'))

  app.get('/api/auth/config', (c) => ok(c, { registration: config.registration }))

  app.get('/api/auth/me', (c: Context<Env>) => {
    const user = c.get('user')
    if (!user) return fail(c, 401, 'unauthorized')
    db.touchUser(user.id)
    return ok(c, { user: publicUser(user), registration: config.registration })
  })

  app.post('/api/auth/register', bodyLimit({ maxSize: 16 * 1024, onError: (c) => fail(c, 413, 'tooLarge') }), async (c: Context<Env>) => {
    if (config.registration === 'closed') return fail(c, 403, 'registrationClosed')
    if (!registerByIp.take(c.get('ip'))) return fail(c, 429, 'tooMany')
    const body = RegisterSchema.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return fail(c, 400, 'invalid')
    const { login, password, displayName, invite } = body.data
    if (config.registration === 'invite' && !(config.inviteCode && safeEqual(invite, config.inviteCode))) return fail(c, 403, 'badInvite')
    if (db.userByLogin(login)) return fail(c, 409, 'loginTaken')
    const id = db.insertUser(login, displayName, await hashPassword(password), 'player')
    const user = db.userById(id)!
    startSession(c, user)
    return ok(c, { user: publicUser(user) }, 201)
  })

  app.post('/api/auth/login', bodyLimit({ maxSize: 16 * 1024, onError: (c) => fail(c, 413, 'tooLarge') }), async (c: Context<Env>) => {
    const body = LoginSchema.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return fail(c, 400, 'invalid')
    const { login, password } = body.data
    if (!loginByIp.take(c.get('ip')) || !loginByNameIp.take(`${login}|${c.get('ip')}`) || !loginByName.take(login)) return fail(c, 429, 'tooMany')
    const user = db.userByLogin(login)
    // Нет пользователя — всё равно считаем хэш: время ответа не выдаёт, существует ли логин.
    const good = await verifyPassword(password, user && !user.disabled ? user.pass_hash : await dummyHash())
    if (!user || user.disabled || !good) return fail(c, 401, 'badCredentials')
    loginByNameIp.reset(`${login}|${c.get('ip')}`)
    startSession(c, user)
    return ok(c, { user: publicUser(user) })
  })

  app.post('/api/auth/logout', (c: Context<Env>) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) db.deleteSession(sha256(token))
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: config.cookieSecure })
    return ok(c, null)
  })

  app.get('/api/save', requireUser, (c: Context<Env>) => {
    const row = db.getSave(c.get('user')!.id)
    return ok(c, { save: row ? JSON.parse(row.data) as unknown : null })
  })

  app.put('/api/save', requireUser, bodyLimit({ maxSize: 4 * 1024 * 1024, onError: (c) => fail(c, 413, 'tooLarge') }), async (c: Context<Env>) => {
    const parsed = SaveSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return fail(c, 400, 'invalid')
    const { save, summary } = parsed.data
    // Звёзды для доски почёта считает сервер — из результатов дней, а не со слов клиента.
    const results = Object.fromEntries(Object.entries(save.progress.results).map(([k, v]) => [k, v.stars]))
    const stars = Object.values(results).reduce((a, b) => a + b, 0)
    db.upsertSave(c.get('user')!.id, JSON.stringify(save), save.progress.day, stars, summary.rank, JSON.stringify(results))
    return ok(c, { savedAt: new Date().toISOString() })
  })

  app.get('/api/leaderboard', requireUser, (c: Context<Env>) => {
    const me = c.get('user')!.id
    return ok(c, { rows: db.leaderboard().map((r) => ({ displayName: r.display_name, stars: r.stars, day: r.day, rank: r.rank, me: r.id === me })) })
  })

  app.get('/api/admin/players', requireUser, requireAdmin, (c) => ok(c, {
    rows: db.players().map((p) => ({
      login: p.login,
      displayName: p.display_name,
      role: p.role,
      createdAt: p.created_at,
      lastSeen: p.last_seen,
      day: p.day ?? 0,
      stars: p.stars ?? 0,
      results: p.results ? JSON.parse(p.results) as Record<string, number> : {},
    })),
  }))

  app.all('/api/*', (c) => fail(c, 404, 'notFound'))

  app.onError((err, c) => {
    console.error(`[stand] ${c.req.method} ${new URL(c.req.url).pathname}:`, err)
    return fail(c, 500, 'internal')
  })

  return app
}

/**
 * IP клиента: за туннелем Cloudflare — из CF-Connecting-IP (его ставит Cloudflare, клиент подделать не может),
 * только если это действительно IP. X-Forwarded-For не берём: его пишет кто угодно. Иначе — адрес сокета.
 */
function fromProxy(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const cf = c.req.header('cf-connecting-ip')?.trim() ?? ''
    if (cf.length <= 45 && isIP(cf) !== 0) return cf
  }
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
  return incoming?.socket?.remoteAddress ?? 'unknown'
}

function allowedOrigin(origin: string, requestUrl: string, publicOrigin: string | null): boolean {
  try {
    // За TLS-прокси внутренний HTTP-адрес не должен становиться вторым разрешённым сайтом.
    return origin === (publicOrigin ?? new URL(requestUrl).origin)
  } catch {
    return false
  }
}
