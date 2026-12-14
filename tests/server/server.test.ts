import { describe, expect, it, beforeEach } from 'vitest'
import { createApp, SESSION_COOKIE } from '../../server/app.ts'
import { openDb, type Db } from '../../server/db.ts'
import { loadConfig, type Config } from '../../server/config.ts'
import { hashPassword, verifyPassword, RateLimiter } from '../../server/security.ts'

const BASE: Config = {
  port: 0, host: '127.0.0.1', dataDir: ':memory:', staticDir: './nope', registration: 'invite', inviteCode: 'secret-invite',
  admin: null, publicOrigin: null, cookieSecure: false, trustProxy: false, sessionDays: 30,
}

let db: Db
let app: ReturnType<typeof createApp>
let ip = '10.0.0.1'

function setup(config: Partial<Config> = {}): void {
  db = openDb(':memory:')
  app = createApp({ db, config: { ...BASE, ...config }, clientIp: () => ip })
}

type Res = { status: number; json: { ok: boolean; data?: any; error?: string }; cookie: string | null; setCookie: string | null; headers: Headers }
type Opts = { body?: unknown; cookie?: string; csrf?: boolean; origin?: string; method?: string }

async function call(path: string, o: Opts = {}): Promise<Res> {
  const method = o.method ?? (o.body !== undefined ? 'POST' : 'GET')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (o.csrf !== false && method !== 'GET') headers['x-requested-with'] = 'berezhno'
  if (o.cookie) headers['cookie'] = o.cookie
  if (o.origin) headers['origin'] = o.origin
  const res = await app.request(`http://stand.local${path}`, { method, headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined })
  const set = res.headers.get('set-cookie')
  return { status: res.status, json: await res.json() as Res['json'], cookie: set ? set.split(';')[0]! : null, setCookie: set, headers: res.headers }
}

const register = (login = 'ivanova', invite = 'secret-invite') =>
  call('/api/auth/register', { body: { login, password: 'длинный-пароль', displayName: 'Иванова А.', invite } })

const SAVE = (stars: number[]) => ({
  save: {
    v: 1, savedAt: new Date().toISOString(), sim: { seed: 1 }, dayStart: { seed: 1 },
    progress: { version: 1, day: stars.length, phase: 'map', results: Object.fromEntries(stars.map((s, i) => [String(i + 1), { stars: s, va: 0.3 }])) },
  },
  summary: { day: stars.length, stars: 999, rank: 'Специалист' },
})

beforeEach(() => { ip = '10.0.0.1'; setup() })

describe('стенд: регистрация и вход', () => {
  it('здоровье и заголовки безопасности', async () => {
    const r = await call('/api/health')
    expect(r.json).toEqual({ ok: true, data: { status: 'ok' } })
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(r.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })

  it('ответы с сессией и прогрессом запрещают хранение в кеше', async () => {
    setup({ publicOrigin: 'https://kabinet.example.org', cookieSecure: true })
    const r = await register()
    expect(r.status).toBe(201)
    expect(r.setCookie).toMatch(/; Secure(?:;|$)/i)
    expect(r.headers.get('strict-transport-security')).toContain('max-age=31536000')
    expect(r.headers.get('cache-control')).toBe('no-store')
    for (const path of ['/api/auth/me', '/api/save', '/api/leaderboard', '/api/admin/players']) {
      expect((await call(path, { cookie: r.cookie! })).headers.get('cache-control')).toBe('no-store')
    }
  })

  it('регистрация только по коду приглашения; сессия — в HttpOnly-куке', async () => {
    expect((await register('ivanova', 'неверный')).json.error).toBe('badInvite')
    const r = await register()
    expect(r.status).toBe(201)
    expect(r.cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`))
    expect(r.setCookie).toMatch(/HttpOnly/i)
    expect(r.setCookie).toMatch(/SameSite=Lax/i)
    const me = await call('/api/auth/me', { cookie: r.cookie! })
    expect(me.json.data.user).toEqual({ login: 'ivanova', displayName: 'Иванова А.', role: 'player' })
  })

  it('занятый логин, кривые поля и закрытая регистрация отвергаются', async () => {
    await register()
    expect((await register()).json.error).toBe('loginTaken')
    expect((await call('/api/auth/register', { body: { login: 'x', password: '1', displayName: '<b>', invite: 'secret-invite' } })).json.error).toBe('invalid')
    setup({ registration: 'closed' })
    expect((await register()).json.error).toBe('registrationClosed')
  })

  it('CSRF: без заголовка и с чужого Origin — отказ', async () => {
    expect((await call('/api/auth/login', { body: { login: 'abc', password: 'b' }, csrf: false })).status).toBe(403)
    expect((await call('/api/auth/login', { body: { login: 'abc', password: 'b' }, origin: 'https://evil.example' })).status).toBe(403)
    expect((await call('/api/auth/login', { body: { login: 'abc', password: 'b' }, origin: 'http://stand.local' })).status).toBe(401)
  })

  it('проверка прокси проходит тот же фильтр, что вход, но не создаёт сессию и не расходует попытки', async () => {
    const origin = 'https://stand.example.org'
    const probe = () => app.request('http://app:8787/api/health', {
      method: 'POST', headers: { origin, 'x-requested-with': 'berezhno' },
    })
    expect((await probe()).status).toBe(403)
    setup({ publicOrigin: origin, cookieSecure: true })
    const response = await probe()
    expect(response.status).toBe(204)
    expect(response.headers.has('set-cookie')).toBe(false)
    expect((await call('/api/health', { method: 'POST', origin, csrf: false })).status).toBe(403)
    expect((await call('/api/health', { method: 'POST' })).status).toBe(403)
  })

  it('за HTTP-прокси регистрация и вход наставника работают только с публичного HTTPS-адреса', async () => {
    const origin = new URL('https://мастерство-процессов.рф').origin
    const config = loadConfig({ REGISTRATION: 'open', PUBLIC_ORIGIN: 'HTTPS://мастерство-процессов.рф:443/' })
    setup(config)
    const password = crypto.randomUUID()
    const body = { login: 'student', password, displayName: 'Участник' }
    const registration = await call('/api/auth/register', { origin, body })
    expect(registration.status).toBe(201)
    expect(registration.setCookie).toMatch(/; Secure(?:;|$)/i)
    const cookie = registration.cookie!
    expect((await call('/api/save', { method: 'PUT', origin, cookie, body: SAVE([2]) })).status).toBe(200)
    expect((await call('/api/auth/logout', { origin, cookie, body: {} })).status).toBe(200)
    expect((await call('/api/auth/me', { cookie })).status).toBe(401)
    const player = await call('/api/auth/login', { origin, body })
    expect((await call('/api/save', { cookie: player.cookie! })).json.data.save.progress.day).toBe(1)

    const mentor = { login: 'mentor', password: crypto.randomUUID() }
    db.insertUser(mentor.login, 'Наставник', await hashPassword(mentor.password), 'admin')
    const login = await call('/api/auth/login', { origin, body: mentor })
    expect(login.json.data.user.role).toBe('admin')
    expect(login.setCookie).toMatch(/; Secure(?:;|$)/i)
    const journal = await call('/api/admin/players', { cookie: login.cookie! })
    expect(journal.json.data.rows).toContainEqual(expect.objectContaining({ login: body.login, stars: 2 }))
    for (const other of ['http://stand.local', origin.replace('https:', 'http:'), `${origin}:8443`, `${origin}.example.org`, 'null']) {
      expect((await call('/api/auth/login', { origin: other, body: mentor })).status).toBe(403)
    }
    expect((await call('/api/auth/login', { origin, csrf: false, body: mentor })).status).toBe(403)
  })

  it('вход: неверный пароль и несуществующий логин неразличимы', async () => {
    await register()
    const bad = await call('/api/auth/login', { body: { login: 'ivanova', password: 'не тот' } })
    const ghost = await call('/api/auth/login', { body: { login: 'nobody', password: 'не тот' } })
    expect(bad.json).toEqual(ghost.json)
    expect(bad.status).toBe(401)
    const good = await call('/api/auth/login', { body: { login: 'IVANOVA', password: 'длинный-пароль' } })
    expect(good.status).toBe(200)
    expect(good.cookie).toBeTruthy()
  })

  it('перебор пароля упирается в лимит', async () => {
    await register()
    let last = 0
    for (let i = 0; i < 12; i++) last = (await call('/api/auth/login', { body: { login: 'ivanova', password: `try-${i}` } })).status
    expect(last).toBe(429)
  })

  it('чужой перебор не запирает владельца учётки', async () => {
    await register()
    ip = '66.6.6.6'
    for (let i = 0; i < 12; i++) await call('/api/auth/login', { body: { login: 'ivanova', password: `try-${i}` } })
    ip = '10.0.0.2'
    expect((await call('/api/auth/login', { body: { login: 'ivanova', password: 'длинный-пароль' } })).status).toBe(200)
  })

  it('выход гасит сессию', async () => {
    const { cookie } = await register()
    await call('/api/auth/logout', { body: {}, cookie: cookie! })
    expect((await call('/api/auth/me', { cookie: cookie! })).status).toBe(401)
  })

  it('отключённый пользователь теряет сессии и не входит', async () => {
    const { cookie } = await register()
    db.setDisabled(db.userByLogin('ivanova')!.id, true)
    expect((await call('/api/auth/me', { cookie: cookie! })).status).toBe(401)
    expect((await call('/api/auth/login', { body: { login: 'ivanova', password: 'длинный-пароль' } })).status).toBe(401)
  })
})

describe('стенд: сохранения, доска почёта, журнал наставника', () => {
  it('без входа сохранения недоступны', async () => {
    expect((await call('/api/save')).status).toBe(401)
    expect((await call('/api/save', { method: 'PUT', body: SAVE([3]) })).status).toBe(401)
  })

  it('сохранения двух сотрудников независимы', async () => {
    const first = await register()
    const second = await register('petrova')
    expect((await call('/api/save', { method: 'PUT', body: SAVE([2]), cookie: first.cookie! })).status).toBe(200)
    expect((await call('/api/save', { cookie: second.cookie! })).json.data.save).toBeNull()
    expect((await call('/api/save', { method: 'PUT', body: SAVE([1, 1]), cookie: second.cookie! })).status).toBe(200)
    expect((await call('/api/save', { cookie: first.cookie! })).json.data.save.progress.day).toBe(1)
    expect((await call('/api/save', { cookie: second.cookie! })).json.data.save.progress.day).toBe(2)
  })

  it('сохранение пишется и читается; звёзды считает сервер, а не клиент', async () => {
    const { cookie } = await register()
    expect((await call('/api/save', { method: 'PUT', body: SAVE([3, 2]), cookie: cookie! })).json.ok).toBe(true)
    expect((await call('/api/save', { cookie: cookie! })).json.data.save.progress.day).toBe(2)
    const board = await call('/api/leaderboard', { cookie: cookie! })
    expect(board.json.data.rows).toEqual([{ displayName: 'Иванова А.', stars: 5, day: 2, rank: 'Специалист', me: true }])
  })

  it('битое сохранение отвергается', async () => {
    const { cookie } = await register()
    const bad = SAVE([3])
    ;(bad.save.progress.results as Record<string, { stars: number }>)['1'] = { stars: 9 }
    expect((await call('/api/save', { method: 'PUT', body: bad, cookie: cookie! })).json.error).toBe('invalid')
    expect((await call('/api/save', { method: 'PUT', body: { save: 'x' }, cookie: cookie! })).json.error).toBe('invalid')
  })

  it('журнал наставника — только администратору', async () => {
    const { cookie } = await register()
    expect((await call('/api/admin/players', { cookie: cookie! })).status).toBe(403)
    db.insertUser('mentor', 'Наставник', await hashPassword('очень-длинный-пароль'), 'admin')
    const admin = await call('/api/auth/login', { body: { login: 'mentor', password: 'очень-длинный-пароль' } })
    await call('/api/save', { method: 'PUT', body: SAVE([1, 3]), cookie: cookie! })
    const rows = (await call('/api/admin/players', { cookie: admin.cookie! })).json.data.rows
    expect(rows.find((r: { login: string }) => r.login === 'ivanova')).toMatchObject({ stars: 4, results: { '1': 1, '2': 3 } })
  })

  it('неизвестный путь API — 404 в конверте', async () => {
    expect((await call('/api/nope')).json).toEqual({ ok: false, error: 'notFound' })
  })
})

describe('стенд: безопасность и конфигурация', () => {
  it('пароль: scrypt с солью, подделка не проходит', async () => {
    const h = await hashPassword('пароль-один')
    expect(h).toMatch(/^scrypt\$/)
    expect(await hashPassword('пароль-один')).not.toBe(h)
    expect(await verifyPassword('пароль-один', h)).toBe(true)
    expect(await verifyPassword('пароль-два', h)).toBe(false)
    expect(await verifyPassword('пароль-один', 'мусор')).toBe(false)
  })

  it('ограничитель частоты: окно скользит', () => {
    const rl = new RateLimiter(2, 1000)
    expect(rl.take('a', 0)).toBe(true)
    expect(rl.take('a', 10)).toBe(true)
    expect(rl.take('a', 20)).toBe(false)
    expect(rl.take('a', 1100)).toBe(true)
  })

  it('конфигурация проверяется на старте', () => {
    for (const PUBLIC_ORIGIN of ['file:///tmp', 'https://user@site.test', 'https://site.test/path', 'https://site.test/?a=b']) {
      expect(() => loadConfig({ REGISTRATION: 'open', PUBLIC_ORIGIN })).toThrow(/PUBLIC_ORIGIN/)
    }
    const config = loadConfig({ REGISTRATION: 'open', PUBLIC_ORIGIN: 'HTTPS://пример.рф:8443/', TRUST_PROXY: '1' })
    expect(config.publicOrigin).toBe(new URL('https://пример.рф:8443').origin)
    expect(config.cookieSecure).toBe(true)
    expect(() => loadConfig({ REGISTRATION: 'invite' })).toThrow(/INVITE_CODE/)
    expect(() => loadConfig({ REGISTRATION: 'open', ADMIN_LOGIN: 'boss' })).toThrow(/вместе/)
    expect(() => loadConfig({ REGISTRATION: 'open', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'short' })).toThrow(/12/)
    expect(loadConfig({ REGISTRATION: 'open', PUBLIC_ORIGIN: 'https://kabinet.example.org' }).cookieSecure).toBe(true)
    expect(() => loadConfig({ REGISTRATION: 'open', TRUST_PROXY: '1' })).toThrow(/https/)
  })
})
