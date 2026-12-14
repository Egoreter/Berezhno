import { z } from 'zod'

/**
 * Настройки стенда — только из переменных окружения, с проверкой на старте.
 * Неверная конфигурация — отказ запуститься с понятной ошибкой, а не тихий сбой потом.
 */

const Env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  HOST: z.string().default('0.0.0.0'),
  DATA_DIR: z.string().default('./data'),
  STATIC_DIR: z.string().default('./dist-web'),
  /** invite — по коду приглашения, open — любой, closed — только администратор через CLI. */
  REGISTRATION: z.enum(['invite', 'open', 'closed']).default('invite'),
  INVITE_CODE: z.string().optional(),
  ADMIN_LOGIN: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  /** Браузер сериализует Origin без пути, с ASCII-именем хоста и без стандартного порта. */
  PUBLIC_ORIGIN: z.string().trim().url().transform((value, ctx) => {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href !== `${url.origin}/`) {
      ctx.addIssue({ code: 'custom', message: 'Укажите http(s)://домен[:порт] без пути, параметров и логина' })
      return z.NEVER
    }
    return url.origin
  }).optional(),
  /** Только за доверенным прокси, который сам устанавливает CF-Connecting-IP. */
  TRUST_PROXY: z.enum(['0', '1']).default('0'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
})

export type Config = {
  port: number
  host: string
  dataDir: string
  staticDir: string
  registration: 'invite' | 'open' | 'closed'
  inviteCode: string | null
  admin: { login: string; password: string } | null
  publicOrigin: string | null
  cookieSecure: boolean
  trustProxy: boolean
  sessionDays: number
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Неверная конфигурация стенда: ${issues}`)
  }
  const e = parsed.data
  if (e.REGISTRATION === 'invite' && (!e.INVITE_CODE || e.INVITE_CODE.length < 8)) {
    throw new Error('REGISTRATION=invite требует INVITE_CODE длиной не меньше 8 символов')
  }
  if ((e.ADMIN_LOGIN && !e.ADMIN_PASSWORD) || (!e.ADMIN_LOGIN && e.ADMIN_PASSWORD)) {
    throw new Error('ADMIN_LOGIN и ADMIN_PASSWORD задаются вместе')
  }
  // За туннелем без https-адреса кука уйдёт без Secure, а IP клиентов станет одним на всех.
  if (e.TRUST_PROXY === '1' && !(e.PUBLIC_ORIGIN ?? '').startsWith('https://')) {
    throw new Error('TRUST_PROXY=1 требует PUBLIC_ORIGIN с https:// — адрес стенда за туннелем')
  }
  if (e.ADMIN_PASSWORD && e.ADMIN_PASSWORD.length < 12) {
    throw new Error('ADMIN_PASSWORD должен быть не короче 12 символов')
  }
  return {
    port: e.PORT,
    host: e.HOST,
    dataDir: e.DATA_DIR,
    staticDir: e.STATIC_DIR,
    registration: e.REGISTRATION,
    inviteCode: e.INVITE_CODE ?? null,
    admin: e.ADMIN_LOGIN && e.ADMIN_PASSWORD ? { login: e.ADMIN_LOGIN.toLowerCase(), password: e.ADMIN_PASSWORD } : null,
    publicOrigin: e.PUBLIC_ORIGIN ?? null,
    cookieSecure: (e.PUBLIC_ORIGIN ?? '').startsWith('https://'),
    trustProxy: e.TRUST_PROXY === '1',
    sessionDays: e.SESSION_DAYS,
  }
}
