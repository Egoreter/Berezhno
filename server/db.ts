import { createRequire } from 'node:module'

// node:sqlite — встроенный модуль Node 24. Через require: сборщик тестов не знает его имени и пытается найти «sqlite» в node_modules.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

/**
 * Хранилище стенда — встроенная SQLite Node 24, без нативных зависимостей.
 * Все запросы — подготовленные выражения с параметрами: склейки строк с вводом нет.
 */

export type Role = 'player' | 'admin'
export type UserRow = { id: number; login: string; display_name: string; pass_hash: string; role: Role; disabled: number; created_at: string; last_seen: string | null }
export type SaveRow = { user_id: number; data: string; day: number; stars: number; rank: string; results: string; updated_at: string }

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS saves (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  day INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  rank TEXT NOT NULL,
  results TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

export type Db = ReturnType<typeof openDb>

export function openDb(file: string) {
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;')
  db.exec(SCHEMA)

  const q = {
    userByLogin: db.prepare('SELECT * FROM users WHERE login = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (login, display_name, pass_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'),
    setPassword: db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?'),
    setRole: db.prepare('UPDATE users SET role = ? WHERE id = ?'),
    setDisabled: db.prepare('UPDATE users SET disabled = ? WHERE id = ?'),
    touchUser: db.prepare('UPDATE users SET last_seen = ? WHERE id = ?'),
    listUsers: db.prepare('SELECT * FROM users ORDER BY id LIMIT 1000'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    sessionUser: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    getSave: db.prepare('SELECT * FROM saves WHERE user_id = ?'),
    upsertSave: db.prepare(`INSERT INTO saves (user_id, data, day, stars, rank, results, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, day = excluded.day, stars = excluded.stars, rank = excluded.rank, results = excluded.results, updated_at = excluded.updated_at`),
    leaderboard: db.prepare(`SELECT u.id, u.display_name, s.stars, s.day, s.rank FROM saves s JOIN users u ON u.id = s.user_id
      WHERE u.disabled = 0 ORDER BY s.stars DESC, s.day DESC, s.updated_at ASC LIMIT 20`),
    players: db.prepare(`SELECT u.login, u.display_name, u.role, u.created_at, u.last_seen, s.day, s.stars, s.results
      FROM users u LEFT JOIN saves s ON s.user_id = u.id ORDER BY u.id LIMIT 1000`),
  }

  return {
    raw: db,
    userByLogin: (login: string) => q.userByLogin.get(login) as UserRow | undefined,
    userById: (id: number) => q.userById.get(id) as UserRow | undefined,
    insertUser: (login: string, displayName: string, passHash: string, role: Role): number => {
      const r = q.insertUser.run(login, displayName, passHash, role, new Date().toISOString())
      return Number(r.lastInsertRowid)
    },
    setPassword: (id: number, hash: string) => { q.setPassword.run(hash, id); q.deleteUserSessions.run(id) },
    setRole: (id: number, role: Role) => q.setRole.run(role, id),
    setDisabled: (id: number, disabled: boolean) => { q.setDisabled.run(disabled ? 1 : 0, id); if (disabled) q.deleteUserSessions.run(id) },
    touchUser: (id: number) => q.touchUser.run(new Date().toISOString(), id),
    listUsers: () => q.listUsers.all() as UserRow[],
    insertSession: (tokenHash: string, userId: number, expiresAt: number) => q.insertSession.run(tokenHash, userId, Date.now(), expiresAt),
    sessionUser: (tokenHash: string) => q.sessionUser.get(tokenHash, Date.now()) as UserRow | undefined,
    deleteSession: (tokenHash: string) => q.deleteSession.run(tokenHash),
    purgeSessions: () => q.purgeSessions.run(Date.now()),
    getSave: (userId: number) => q.getSave.get(userId) as SaveRow | undefined,
    upsertSave: (userId: number, data: string, day: number, stars: number, rank: string, results: string) =>
      q.upsertSave.run(userId, data, day, stars, rank, results, new Date().toISOString()),
    leaderboard: () => q.leaderboard.all() as { id: number; display_name: string; stars: number; day: number; rank: string }[],
    players: () => q.players.all() as { login: string; display_name: string; role: string; created_at: string; last_seen: string | null; day: number | null; stars: number | null; results: string | null }[],
    close: () => db.close(),
  }
}
