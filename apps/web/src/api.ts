import { reactive } from 'vue'

import type { components } from './api-schema'

type Schema = components['schemas']
export type Actor = Schema['Actor']
export type Child = Schema['Child']
export type ChildInput = Required<Schema['ChildInput']>
export interface Page<T> {
  data: T[]
  pagination: Schema['Pagination']
}

export const auth = reactive<{ actor: Actor | null; csrf: string }>({
  actor: null,
  csrf: '',
})

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: Record<string, string[]> = {},
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const method = init.method ?? 'GET'
  if (init.body && typeof init.body === 'string')
    headers.set('Content-Type', 'application/json')
  if (method !== 'GET') headers.set('X-CSRF-Token', auth.csrf)
  const response = await fetch('/api/v1' + path, {
    ...init,
    headers,
    cache: 'no-store',
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const wasSignedIn = Boolean(auth.actor)
    if (response.status === 401) {
      auth.actor = null
      auth.csrf = ''
      if (wasSignedIn) window.dispatchEvent(new Event('paaredi:expired'))
    }
    throw new ApiError(
      response.status,
      body?.error?.message ?? 'Permintaan gagal. Coba lagi.',
      body?.error?.fields,
    )
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export async function refreshSession() {
  const { data } = await api<{
    data: { user: Actor | null; csrf_token: string }
  }>('/auth/session')
  auth.actor = data.user
  auth.csrf = data.csrf_token
}

export const write = (method: string, value?: unknown): RequestInit => ({
  method,
  body: value === undefined ? undefined : JSON.stringify(value),
})

export const errorText = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : 'Tidak dapat terhubung. Periksa koneksi dan coba lagi.'

export function ageInYears(dateOfBirth: string, reference: string) {
  const year = Number(reference.slice(0, 4)) - Number(dateOfBirth.slice(0, 4))
  return year - Number(reference.slice(5) < dateOfBirth.slice(5))
}

export const jakartaToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(
    new Date(),
  )
