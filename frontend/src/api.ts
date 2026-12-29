import type { ActivityCard, ActivityContext, ActivityRecord, CreateRecordRequest } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

// Pin requests to the account opened in this tab, even if another tab signs in.
const remembered = 'wanwu.remembered'
if (!sessionStorage.token && localStorage.getItem(remembered)) {
  sessionStorage.token = localStorage.getItem(remembered)
}

export function saveSession(token: string, remember: boolean) {
  sessionStorage.token = token
  if (remember) localStorage.setItem(remembered, token)
  else localStorage.removeItem(remembered)
}

export function clearSession() {
  if (localStorage.getItem(remembered) === sessionStorage.token) localStorage.removeItem(remembered)
  sessionStorage.removeItem('token')
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = sessionStorage.token
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(options?.headers || {}),
    },
    ...options,
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    if (response.status === 401 && token && token === sessionStorage.token) {
      clearSession()
      window.dispatchEvent(new Event('session-expired'))
    }
    throw new Error(typeof body?.detail === 'string' ? body.detail : '请求失败，请检查填写内容后重试')
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function recommendActivity(context: ActivityContext, creative = false): Promise<ActivityCard> {
  return request<ActivityCard>(creative ? '/api/activity/creative' : '/api/activity/recommend', {
    method: 'POST',
    body: JSON.stringify(context),
  })
}

export function createRecord(payload: CreateRecordRequest): Promise<ActivityRecord> {
  return request<ActivityRecord>('/api/records', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function listRecords(): Promise<ActivityRecord[]> {
  return request<ActivityRecord[]>('/api/records')
}

export function helpWriteNote(payload: {
  activity_title: string
  record_prompt: string
  one_line_note: string
}): Promise<{ one_line_note: string }> {
  return request('/api/notes/help-write', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateMemory(recordId: number, aiMemory: string): Promise<ActivityRecord> {
  return request('/api/records/' + recordId + '/memory', {
    method: 'PATCH',
    body: JSON.stringify({ ai_memory: aiMemory }),
  })
}

export function createManualMemory(payload: {
  request_id: string
  title: string
  memory: string
}): Promise<ActivityRecord> {
  return request('/api/records/manual', { method: 'POST', body: JSON.stringify(payload) })
}

export function deleteMemory(recordId: number): Promise<void> {
  return request('/api/records/' + recordId, { method: 'DELETE' })
}
