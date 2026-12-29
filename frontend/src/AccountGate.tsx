import { useLanguage, LanguageSwitch } from './Language'
import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { request, clearSession, saveSession } from './api'

type User = { nickname: string }

export function AccountGate({ children }: { children: (name: string | null, logout: () => void) => ReactNode }) {
  const { t } = useLanguage()
  const [guest, setGuest] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(Boolean(sessionStorage.token))
  const [error, setError] = useState('')

  useEffect(() => {
    function expired() {
      setUser(null)
      setError(t('登录已过期，请重新登录。', 'Session expired. Sign in again.'))
    }
    window.addEventListener('session-expired', expired)
    let active = true
    if (sessionStorage.token) {
      request<User>('/api/auth/me').then(value => { if (active) setUser(value) })
        .catch(() => { if (active) setError(t('无法恢复会话，请重新登录。', 'Could not restore your session. Sign in again.')) })
        .finally(() => { if (active) setBusy(false) })
    }
    return () => {
      active = false
      window.removeEventListener('session-expired', expired)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const body = Object.fromEntries(new FormData(event.currentTarget))
    const remember = body.remember === "on"
    delete body.remember
    try {
      const result = await request<{ token: string; user: User }>(register ? '/api/auth/register' : '/api/auth/login',
        { method: 'POST', body: JSON.stringify(body) })
      saveSession(result.token, remember)
      setUser(result.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('请稍后重试', 'Please try again'))
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    setUser(null)
    try {
      await request('/api/auth/logout', { method: 'POST' })
    } catch {
      setError(t('本机已退出，服务器会话可能仍有效。', 'Signed out locally. The server session may still be active.'))
    } finally {
      clearSession()
      setBusy(false)
    }
  }

  if (user) return children(user.nickname, logout)
  if (guest) return children(null, () => setGuest(false))
  return <main className="app-shell">
    <form className="content-card account-form" onSubmit={submit}>
      <LanguageSwitch />
      <img src="/sprites/play-sprite.png" alt="" width="92" />
      <h1>{t('玩悟精灵', 'Wanwu Sprites')}</h1>
      <p>{t('抽张卡，一起玩。登录后，回忆只对你可见。', 'Draw a card and play together. Your memories are private.')}</p>
      {register && <label>{t('用户名', 'Username')}<input name="username" minLength={3} maxLength={40} required placeholder={t('至少 3 个字符', 'At least 3 characters')} /></label>}
      {register && <label>{t('昵称（选填）', 'Nickname (optional)')}<input name="nickname" maxLength={80} autoComplete="nickname" /></label>}
      <label>{t('手机号', 'Phone number')}<input name="phone_number" type="tel" autoComplete="tel" required minLength={6} maxLength={20} /></label>
      <label>{t('密码', 'Password')}<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={6} maxLength={120} placeholder={t('至少 6 个字符', 'At least 6 characters')} /></label>
      <label><input type="checkbox" name="remember" /> {t('保持登录（仅限私人设备）', 'Stay signed in on this private device')}</label>
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? t('请稍候…', 'Please wait…') : register ? t('注册并进入', 'Create account') : t('登录', 'Sign in')}</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>
        {register ? t('已有账号，去登录', 'Already registered? Sign in') : t('第一次来？创建账号', 'New here? Create an account')}
      </button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => {
        clearSession()
        setError('')
        setRegister(false)
        setGuest(true)
      }}>{t('游客试玩', 'Play as guest')}</button>
      <small>{t('无需注册，精选和 AI 新玩法共用额度。同一公网 IP 每天 10 次、每月 100 次，按北京时间重置。登录后可帮写和保存回忆。',
        'No signup needed. Curated and AI cards share 10 draws a day and 100 a month per public IP (Beijing time). Sign in to draft and save memories.')}</small>
    </form>
  </main>
}
