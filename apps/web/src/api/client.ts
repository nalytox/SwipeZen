import { ApiErrorSchema, ERROR_MESSAGES, type ErrorCode } from '@swipzen/shared/common'
import type { ZodType } from 'zod'
import { isNative } from '../native/platform'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1').replace(/\/+$/, '')

const NETWORK_ERROR_MESSAGE = 'No pudimos conectar con el servidor.'

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly details?: unknown

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface AuthHandlers {
  getToken(): string | null
  // false means the session is over; any other failure rejects and keeps it.
  refresh(): Promise<boolean>
  onAuthFailure(): void
}

export interface ApiFetchOptions<T> {
  method?: string
  body?: unknown
  schema?: ZodType<T>
  signal?: AbortSignal
}

let authHandlers: AuthHandlers | null = null
let refreshInFlight: Promise<boolean> | null = null
let sessionCount = 0

export function configureAuth(handlers: AuthHandlers): void {
  authHandlers = handlers
}

export function apiUrl(path: string): string {
  return `${API_URL}${path.startsWith('/') ? path : `/${path}`}`
}

export function fileUrl(id: string): string {
  return apiUrl(`/files/${encodeURIComponent(id)}`)
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions<T> = {}): Promise<T> {
  const session = sessionCount
  let response = await send(path, options)

  // /auth/* answers 401 for bad credentials or a dead refresh token: refreshing there would loop.
  if (response.status === 401 && authHandlers && !path.startsWith('/auth/')) {
    const handlers = authHandlers
    // Sending it again now would run it on the account that signed in meanwhile.
    if (session !== sessionCount) throw await toApiError(response)
    const refreshed = await sharedRefresh(handlers)
    if (session !== sessionCount) throw await toApiError(response)
    if (!refreshed) {
      handlers.onAuthFailure()
      throw await toApiError(response)
    }
    response = await send(path, options)
  }

  return parseResponse(response, options.schema)
}

// For requests that cannot go through apiFetch (uploads use XMLHttpRequest to report progress).
export function getAuthToken(): string | null {
  return authHandlers?.getToken() ?? null
}

// Identifies the session a request belongs to: read it before sending, for recoverFromUnauthorized.
export function currentSession(): number {
  return sessionCount
}

// Same recovery as apiFetch after a 401: shared refresh, and onAuthFailure if the session is over.
export async function recoverFromUnauthorized(session: number): Promise<boolean> {
  if (!authHandlers || session !== sessionCount) return false
  const handlers = authHandlers
  const refreshed = await sharedRefresh(handlers)
  if (session !== sessionCount) return false
  if (!refreshed) handlers.onAuthFailure()
  return refreshed
}

// Refresh tokens rotate, so concurrent 401s must share one refresh or the later ones would fail.
function sharedRefresh(handlers: AuthHandlers): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight
  const attempt = handlers.refresh().finally(() => {
    if (refreshInFlight === attempt) refreshInFlight = null
  })
  refreshInFlight = attempt
  return attempt
}

// Call it on login, register and logout: what was running belongs to the previous session.
export function startNewSession(): void {
  sessionCount++
  refreshInFlight = null
}

async function send<T>(path: string, options: ApiFetchOptions<T>): Promise<Response> {
  const headers = new Headers({ Accept: 'application/json' })
  const token = authHandlers?.getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  // Mobile mode (C-05): the refresh token travels in the body, so there are no cookies.
  const native = isNative()
  if (native) headers.set('X-Client', 'mobile')

  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
    credentials: native ? 'omit' : 'include',
    signal: options.signal,
  }
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
    init.body = JSON.stringify(options.body)
  }

  try {
    return await fetch(apiUrl(path), init)
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiRequestError(0, 'INTERNAL', NETWORK_ERROR_MESSAGE)
  }
}

async function parseResponse<T>(response: Response, schema?: ZodType<T>): Promise<T> {
  if (!response.ok) throw await toApiError(response)
  if (response.status === 204) return undefined as T

  const text = await response.text()
  const data: unknown = text ? safeJson(text) : undefined
  if (!schema) return data as T

  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    throw new ApiRequestError(
      response.status,
      'INTERNAL',
      ERROR_MESSAGES.INTERNAL,
      parsed.error.issues,
    )
  }
  return parsed.data
}

async function toApiError(response: Response): Promise<ApiRequestError> {
  const text = await response.text().catch(() => '')
  const parsed = ApiErrorSchema.safeParse(safeJson(text))
  if (!parsed.success) {
    return new ApiRequestError(response.status, 'INTERNAL', ERROR_MESSAGES.INTERNAL)
  }
  const { code, message, details } = parsed.data.error
  return new ApiRequestError(response.status, code, message, details)
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
