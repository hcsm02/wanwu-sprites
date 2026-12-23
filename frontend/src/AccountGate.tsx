import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { request } from './api'

type User = { nickname: string }

export function AccountGate({ children }: { children: (name: string, logout: () => void) => ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(Boolean(sessionStorage.token))
  const [error, setError] = useState('')

  useEffect(() => {
    function expired() {
      setUser(null)
      setError('登录已过期，请重新登录。')
    }
    window.addEventListener('session-expired', expired)
    let active = true
    if (sessionStorage.token) {
      request<User>('/api/auth/me').then(value => { if (active) setUser(value) })
        .catch(() => { if (active) setError('无法恢复会话，请重新登录。') })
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
    try {
      const result = await request<{ token: string; user: User }>(register ? '/api/auth/register' : '/api/auth/login',
        { method: 'POST', body: JSON.stringify(body) })
      sessionStorage.token = result.token
      setUser(result.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : '请稍后重试')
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
      setError('本机已退出，服务器会话可能仍有效。')
    } finally {
      sessionStorage.removeItem('token')
      setBusy(false)
    }
  }

  if (user) return children(user.nickname, logout)
  return <main className="app-shell">
    <form className="content-card account-form" onSubmit={submit}>
      <img src="/sprites/play-sprite.png" alt="" width="92" />
      <h1>玩悟精灵</h1>
      <p>抽张卡，一起玩。登录后，回忆只对你可见。</p>
      {register && <label>用户名<input name="username" minLength={3} maxLength={40} required placeholder="至少 3 个字符" /></label>}
      <label>手机号<input name="phone_number" type="tel" autoComplete="tel" required minLength={6} maxLength={20} /></label>
      <label>密码<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={6} maxLength={120} placeholder="至少 6 个字符" /></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? '请稍候…' : register ? '注册并进入' : '登录'}</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>
        {register ? '已有账号，去登录' : '第一次来？创建账号'}
      </button>
    </form>
  </main>
}
