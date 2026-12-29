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
  await logout()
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

export async function logout(): Promise<void> {
  if (!isNative()) return apiFetch<void>('/auth/logout', { method: 'POST' })

  const { getRefreshToken, setRefreshToken } = await secureStorage()
  // If the phone cannot read it there is nothing to send, and it must not prevent signing in.
  const refreshToken = await getRefreshToken().catch(() => null)
  if (!refreshToken) return
  await apiFetch<void>('/auth/logout', { method: 'POST', body: { refreshToken } })
  await setRefreshToken(null)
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
