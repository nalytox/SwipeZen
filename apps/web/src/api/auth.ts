import {
  AuthResponseSchema,
  AuthUserSchema,
  ERROR_MESSAGES,
  type AuthResponse,
  type AuthUser,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@swipzen/shared/common'
import { isNative } from '../native/platform'
import { apiFetch, ApiRequestError } from './client'

const LOGOUT_TIMEOUT_MS = 5_000

// Apart, so that the browser never downloads the plugin.
const secureStorage = () => import('../native/refreshToken')

export function login(input: LoginInput): Promise<AuthResponse> {
  return openSession('/auth/login', input)
}

export function register(input: RegisterInput): Promise<AuthResponse> {
  return openSession('/auth/register', input)
}

async function openSession(path: string, body: LoginInput | RegisterInput): Promise<AuthResponse> {
  const options = { method: 'POST', body, schema: AuthResponseSchema }
  if (!isNative()) return apiFetch(path, options)

  // The new session replaces the stored one, and without a cookie the API does not know which it is.
  await closeStoredSession()
  const { refreshToken, ...session } = await apiFetch(path, options)
  const { setRefreshToken } = await secureStorage()
  await setRefreshToken(refreshToken ?? null)
  return session
}

// On the web the refresh token travels in the httpOnly cookie, so the body stays empty (C-05).
export async function refresh(): Promise<AuthResponse> {
  const options = { method: 'POST', schema: AuthResponseSchema }
  if (!isNative()) return apiFetch('/auth/refresh', options)

  const { getRefreshToken, replaceRefreshToken } = await secureStorage()
  const sent = await getRefreshToken()
  if (!sent) throw new ApiRequestError(401, 'UNAUTHENTICATED', ERROR_MESSAGES.UNAUTHENTICATED)
  try {
    const { refreshToken, ...session } = await apiFetch('/auth/refresh', {
      ...options,
      body: { refreshToken: sent },
    })
    if (refreshToken) await replaceRefreshToken(sent, refreshToken)
    return session
  } catch (error) {
    // Only this answer says that it no longer works. Offline, with a 500 or with the 401 of a proxy
    // on the way it has to stay.
    if (
      error instanceof ApiRequestError &&
      error.status === 401 &&
      error.code === 'UNAUTHENTICATED'
    ) {
      await replaceRefreshToken(sent, null)
    }
    throw error
  }
}

// In the app it never fails: someone leaving a borrowed phone must be able to, signal or not.
export async function logout(): Promise<void> {
  if (!isNative()) return apiFetch<void>('/auth/logout', { method: 'POST' })

  const { getRefreshToken, setRefreshToken } = await secureStorage()
  const refreshToken = await getRefreshToken().catch(() => null)
  // Before asking the API, because the app can be closed while it waits.
  await setRefreshToken(null)
  if (refreshToken)
    await revoke(refreshToken, AbortSignal.timeout(LOGOUT_TIMEOUT_MS)).catch(() => {})
}

// Keeps the token if the API does not answer: signing in without signal must not lose the session.
async function closeStoredSession(): Promise<void> {
  const { getRefreshToken, setRefreshToken } = await secureStorage()
  // If the phone cannot read it there is nothing to send, and it must not prevent signing in.
  const refreshToken = await getRefreshToken().catch(() => null)
  if (!refreshToken) return
  await revoke(refreshToken)
  await setRefreshToken(null)
}

function revoke(refreshToken: string, signal?: AbortSignal): Promise<void> {
  return apiFetch<void>('/auth/logout', { method: 'POST', body: { refreshToken }, signal })
}

export function me(): Promise<AuthUser> {
  return apiFetch('/auth/me', { schema: AuthUserSchema })
}

export function forgotPassword(input: ForgotPasswordInput): Promise<void> {
  return apiFetch<void>('/auth/forgot-password', { method: 'POST', body: input })
}

export function resetPassword(input: ResetPasswordInput): Promise<void> {
  return apiFetch<void>('/auth/reset-password', { method: 'POST', body: input })
}
