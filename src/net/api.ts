import type { PackedSave } from './save'
import type { User } from '../state/campaign'

/**
 * Клиент стенда. Все ответы — конверт { ok, data } / { ok: false, error }.
 * Изменяющие запросы несут заголовок X-Requested-With: сервер отвергает запросы без него —
 * вместе с SameSite-кукой и проверкой Origin это закрывает CSRF.
 */

export type LeaderRow = { displayName: string; stars: number; day: number; rank: string; me: boolean }
export type PlayerRow = {
  login: string
  displayName: string
  role: string
  createdAt: string
  lastSeen: string | null
  day: number
  stars: number
  results: Record<string, number>
}
export type SaveSummary = { day: number; stars: number; rank: string }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

/** Сборка в один файл открыта с диска — сервера нет, играем офлайн. */
export function isOfflineBuild(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:'
}

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`api/${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'berezhno',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'network')
  }
  let json: { ok?: boolean; data?: T; error?: string } = {}
  try {
    json = await res.json() as typeof json
  } catch {
    throw new ApiError(res.status, res.status === 404 ? 'noServer' : 'badResponse')
  }
  if (!res.ok || json.ok !== true) throw new ApiError(res.status, json.error ?? 'unknown')
  return json.data as T
}

export const api = {
  me: () => call<{ user: User; registration: 'invite' | 'open' | 'closed' }>('GET', 'auth/me'),
  config: () => call<{ registration: 'invite' | 'open' | 'closed' }>('GET', 'auth/config'),
  login: (login: string, password: string) => call<{ user: User }>('POST', 'auth/login', { login, password }),
  register: (login: string, password: string, displayName: string, invite: string) =>
    call<{ user: User }>('POST', 'auth/register', { login, password, displayName, invite }),
  logout: () => call<null>('POST', 'auth/logout', {}),
  loadSave: () => call<{ save: PackedSave | null }>('GET', 'save'),
  putSave: (save: PackedSave, summary: SaveSummary) => call<{ savedAt: string }>('PUT', 'save', { save, summary }),
  leaderboard: () => call<{ rows: LeaderRow[] }>('GET', 'leaderboard'),
  players: () => call<{ rows: PlayerRow[] }>('GET', 'admin/players'),
}
