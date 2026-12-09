import { mkdirSync, existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { loadConfig } from './config.ts'
import { openDb } from './db.ts'
import { createApp } from './app.ts'
import { hashPassword } from './security.ts'

/**
 * Стенд «Бережливого кабинета»: API + собранная игра (dist-web) одним процессом.
 * Запуск: node server/index.ts (Node 24 исполняет TypeScript без сборки).
 */

const config = loadConfig()
mkdirSync(config.dataDir, { recursive: true })
const db = openDb(join(config.dataDir, 'stand.db'))

// Администратор из окружения — создаётся один раз. Пароль потом меняется через CLI, а не перезапуском.
if (config.admin && !db.userByLogin(config.admin.login)) {
  db.insertUser(config.admin.login, 'Наставник', await hashPassword(config.admin.password), 'admin')
  console.log(`[stand] создан администратор ${config.admin.login}`)
}

const app = createApp({ db, config })

const root = resolve(config.staticDir)
if (existsSync(join(root, 'index.html'))) {
  const indexHtml = readFileSync(join(root, 'index.html'), 'utf8')
  // Файлы сборки с хэшем в имени кэшируются навсегда, index.html — никогда.
  app.use('/assets/*', async (c, next) => { await next(); c.header('Cache-Control', 'public, max-age=31536000, immutable') })
  app.use('/*', serveStatic({ root: config.staticDir }))
  app.get('*', (c) => {
    c.header('Cache-Control', 'no-cache')
    return c.html(indexHtml)
  })
} else {
  console.warn(`[stand] нет сборки игры в ${root} — отвечает только API. Соберите: npm run build:web`)
}

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`[stand] слушаю http://${info.address}:${info.port} · регистрация: ${config.registration}`)
})

const purge = setInterval(() => db.purgeSessions(), 60 * 60_000)

function shutdown(signal: string): void {
  console.log(`[stand] ${signal}: останавливаюсь`)
  clearInterval(purge)
  server.close(() => {
    db.close()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
