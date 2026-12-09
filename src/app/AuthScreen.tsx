import { useEffect, useState, type FormEvent } from 'react'
import { t } from '../content-api'

import { api, ApiError } from '../net/api'
import { afterLogin } from '../net/persistence'
import { useCampaign } from '../state/campaign'

/**
 * Вход на стенд — пропуск в администрацию. Регистрация по коду приглашения
 * (или закрыта — тогда учётки заводит администратор стенда).
 */
export function AuthScreen(): JSX.Element {
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [invite, setInvite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [registration, setRegistration] = useState<'invite' | 'open' | 'closed'>('invite')
  const setUser = useCampaign((s) => s.setUser)

  useEffect(() => {
    api.config().then((c) => setRegistration(c.registration)).catch(() => { /* по умолчанию — по приглашению */ })
  }, [])

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = tab === 'login'
        ? await api.login(login.trim(), password)
        : await api.register(login.trim(), password, displayName.trim(), invite.trim())
      setUser(res.user)
      await afterLogin()
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'unknown'
      const text = t(`auth.errors.${code}`)
      setError(text.startsWith('auth.') ? t('auth.errors.unknown') : text)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth">
      <section className="pass" aria-labelledby="pass-title">
        <header className="pass-head">
          <div className="kicker">{t('auth.org')}</div>
          <h1 id="pass-title">{t('app.title')}</h1>
          <p className="pass-description">{t('auth.description')}</p>
          <div className="pass-office"><span>{t('auth.office')}</span>{t('auth.footer')}</div>
        </header>
        <div className="pass-body">

          <form onSubmit={(e) => { void submit(e) }} className="pass-form">
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'login'} aria-pressed={tab === 'login'} onClick={() => setTab('login')}>{t('auth.loginTab')}</button>
              {registration !== 'closed' && (
                <button type="button" role="tab" aria-selected={tab === 'register'} aria-pressed={tab === 'register'} onClick={() => setTab('register')}>{t('auth.registerTab')}</button>
              )}
            </div>
            <label>{t('auth.login')}<input type="text" autoComplete="username" required minLength={3} maxLength={32} value={login} onChange={(e) => setLogin(e.target.value)} /></label>
            <label>{t('auth.password')}<input type="password" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} required minLength={tab === 'register' ? 8 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {tab === 'register' && (
              <>
                <label>{t('auth.displayName')}<input type="text" required minLength={2} maxLength={40} value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
                {registration === 'invite' && (
                  <label>{t('auth.invite')}<input type="text" required maxLength={64} value={invite} onChange={(e) => setInvite(e.target.value)} /></label>
                )}
                <p className="hint">{t('auth.passwordHint')}</p>
              </>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button type="submit" className="primary big" disabled={busy}>{busy ? t('auth.wait') : tab === 'login' ? t('auth.enter') : t('auth.create')}</button>
          </form>
        </div>

      </section>
    </main>
  )
}
