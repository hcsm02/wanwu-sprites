import type { ActivityCard, ActivityContext, ActivityRecord, CreateRecordRequest } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail || `Request failed: ${response.status}`)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function recommendActivity(context: ActivityContext): Promise<ActivityCard> {
  return request<ActivityCard>('/api/activity/recommend', {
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
