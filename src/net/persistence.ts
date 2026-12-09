import { useCampaign } from '../state/campaign'
import { useGame } from '../state/store'
import { totalStars, rankOf } from '../campaign/progress'
import { ApiError, api, isOfflineBuild } from './api'
import { packSave, unpackSave } from './save'

/**
 * Сохранение: на стенде — на сервер, в офлайн-сборке — в браузер.
 * Сохраняем на каждой смене фазы дня и раз в минуту реального времени во время работы.
 */

const LOCAL_KEY = 'bk.save.v1'
const WORK_AUTOSAVE_MS = 60_000

function readLocal(): unknown {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeLocal(data: unknown): boolean {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

/** Старт приложения: офлайн — берём из браузера; на стенде — спрашиваем, кто мы, и берём с сервера. */
export async function boot(): Promise<void> {
  const c = useCampaign.getState()
  if (isOfflineBuild()) {
    c.apply(unpackSave(readLocal()))
    c.setMode('ready', true)
    return
  }
  try {
    const me = await api.me()
    c.setUser(me.user)
    const { save } = await api.loadSave()
    c.apply(unpackSave(save))
    c.setMode('ready', false)
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      c.setMode('auth', false)
      return
    }
    // Сервера нет (статический хостинг, dev без бэкенда) — играем офлайн, но честно говорим об этом.
    c.apply(unpackSave(readLocal()))
    c.setMode('ready', true)
  }
}

/** После входа: загрузить сохранение игрока. */
export async function afterLogin(): Promise<void> {
  const c = useCampaign.getState()
  const { save } = await api.loadSave()
  c.apply(unpackSave(save))
  c.setMode('ready', false)
}

let inflight: Promise<void> | null = null
let queued = false

export async function saveNow(): Promise<void> {
  if (inflight) { queued = true; return inflight }
  const c = useCampaign.getState()
  if (c.mode !== 'ready') return
  const packed = packSave(c.snapshot())
  c.setSaveState('saving')
  if (c.offline) {
    c.setSaveState(writeLocal(packed) ? 'saved' : 'error')
    return
  }
  inflight = (async () => {
    try {
      const stars = totalStars(packed.progress)
      await api.putSave(packed, { day: packed.progress.day, stars, rank: rankOf(stars).title })
      c.setSaveState('saved')
    } catch {
      useCampaign.getState().setSaveState('error')
    } finally {
      inflight = null
      if (queued) { queued = false; void saveNow() }
    }
  })()
  return inflight
}

/** Подписки: смена фазы — сохранить сразу; рабочий день — раз в минуту. */
export function startAutosave(): () => void {
  let lastPhase = useCampaign.getState().progress.phase
  const unsubPhase = useCampaign.subscribe((s) => {
    if (s.progress.phase !== lastPhase) {
      lastPhase = s.progress.phase
      void saveNow()
    }
  })
  let lastTickSaved = -1
  const timer = window.setInterval(() => {
    const { progress } = useCampaign.getState()
    const sim = useGame.getState().sim
    if (progress.phase !== 'work' || sim.tick === lastTickSaved) return
    lastTickSaved = sim.tick
    void saveNow()
  }, WORK_AUTOSAVE_MS)
  const onHide = (): void => { if (document.visibilityState === 'hidden') void saveNow() }
  document.addEventListener('visibilitychange', onHide)
  return () => {
    unsubPhase()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onHide)
  }
}
