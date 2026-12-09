import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { openDb, type Role } from './db.ts'
import { hashPassword } from './security.ts'

/**
 * Управление учётками стенда без веб-интерфейса:
 *   node server/cli.ts user:add <логин> "<Имя>" [admin]   — выдаёт случайный пароль
 *   node server/cli.ts user:password <логин>              — новый случайный пароль, все сессии сброшены
 *   node server/cli.ts user:role <логин> <player|admin>
 *   node server/cli.ts user:disable <логин> | user:enable <логин>
 *   node server/cli.ts user:list
 * В Docker: docker compose exec app node server/cli.ts user:list
 */

const dataDir = process.env['DATA_DIR'] ?? './data'
mkdirSync(dataDir, { recursive: true })
const db = openDb(join(dataDir, 'stand.db'))
const [cmd, login, arg] = process.argv.slice(2)
const password = (): string => randomBytes(12).toString('base64url')

function need(value: string | undefined, what: string): string {
  if (!value) {
    console.error(`Не хватает аргумента: ${what}`)
    process.exit(2)
  }
  return value
}

function user(name: string) {
  const u = db.userByLogin(name.toLowerCase())
  if (!u) {
    console.error(`Нет пользователя ${name}`)
    process.exit(1)
  }
  return u
}

switch (cmd) {
  case 'user:add': {
    const l = need(login, 'логин').toLowerCase()
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(l)) { console.error('Логин: 3–32 символа, латиница, цифры, точка, дефис'); process.exit(2) }
    if (db.userByLogin(l)) { console.error('Логин занят'); process.exit(1) }
    const p = password()
    const role: Role = process.argv[5] === 'admin' ? 'admin' : 'player'
    db.insertUser(l, need(arg, 'имя'), await hashPassword(p), role)
    console.log(`Создан ${l} (${role}). Пароль: ${p}`)
    break
  }
  case 'user:password': {
    const u = user(need(login, 'логин'))
    const p = password()
    db.setPassword(u.id, await hashPassword(p))
    console.log(`Новый пароль ${u.login}: ${p}`)
    break
  }
  case 'user:role': {
    const u = user(need(login, 'логин'))
    if (arg !== 'player' && arg !== 'admin') { console.error('Роль: player или admin'); process.exit(2) }
    db.setRole(u.id, arg)
    console.log(`${u.login}: роль ${arg}`)
    break
  }
  case 'user:disable':
  case 'user:enable': {
    const u = user(need(login, 'логин'))
    db.setDisabled(u.id, cmd === 'user:disable')
    console.log(`${u.login}: ${cmd === 'user:disable' ? 'отключён' : 'включён'}`)
    break
  }
  case 'user:list':
    for (const u of db.listUsers()) console.log(`${u.id}\t${u.login}\t${u.role}\t${u.disabled ? 'отключён' : 'активен'}\t${u.display_name}\t${u.last_seen ?? '—'}`)
    break
  default:
    console.log('Команды: user:add, user:password, user:role, user:disable, user:enable, user:list')
    process.exit(cmd ? 2 : 0)
}
db.close()
