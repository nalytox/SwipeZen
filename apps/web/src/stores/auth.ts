import type {
  AuthResponse,
  AuthUser,
  LoginInput,
  RegisterInput,
  Role,
} from '@swipzen/shared/common'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as authApi from '../api/auth'
import { ApiRequestError, configureAuth, startNewSession } from '../api/client'
import { isNative } from '../native/platform'
import { LOGIN_PATH } from '../router/guards'

function isUnauthorized(error: unknown): boolean {
  if (!(error instanceof ApiRequestError) || error.status !== 401) return false
  // The app still has its token after the 401 of a proxy on the way, so the session goes on.
  return !isNative() || error.code === 'UNAUTHENTICATED'
}

export const useAuthStore = defineStore('auth', () => {
  // Memory only (C-05): the refresh cookie restores the session after a reload.
  const accessToken = ref<string | null>(null)
  const user = ref<AuthUser | null>(null)

  // The session may still be alive, but the API could not be asked. The app offers to try again.
  const restoreFailed = ref(false)

  const isAuthenticated = computed(() => accessToken.value !== null && user.value !== null)
  const role = computed<Role | null>(() => user.value?.role ?? null)

  let sessionEpoch = 0
  let refreshInFlight: Promise<boolean> | null = null
  let restorePromise: Promise<boolean> | null = null
  let signInsRunning = 0

  function setSession(session: AuthResponse): void {
    accessToken.value = session.accessToken
    user.value = session.user
    restoreFailed.value = false
  }

  function clearSession(): void {
    accessToken.value = null
    user.value = null
    restoreFailed.value = false
  }

  // A refresh still running belongs to the previous session: its answer must not touch this one.
  function changeSession(session: AuthResponse | null): void {
    sessionEpoch++
    refreshInFlight = null
    startNewSession()
    if (session) setSession(session)
    else clearSession()
  }

  // Whoever is signing in is not asking for the previous session: one that is on its way back must
  // not open now, nor try again until this ends.
  async function signIn(request: () => Promise<AuthResponse>): Promise<void> {
    sessionEpoch++
    refreshInFlight = null
    restorePromise = null
    signInsRunning++
    try {
      changeSession(await request())
    } finally {
      signInsRunning--
    }
  }

  function login(input: LoginInput): Promise<void> {
    return signIn(() => authApi.login(input))
  }

  function register(input: RegisterInput): Promise<void> {
    return signIn(() => authApi.register(input))
  }

  // On the web it rejects and keeps the session if the API did not close it: the cookie would still
  // be alive, so a reload would bring back a session the user believes closed.
  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } catch (error) {
      if (!isUnauthorized(error)) throw error
    }
    changeSession(null)
  }

  // The client also dedupes, but restore() calls this directly: both must share one cookie rotation.
  function refresh(): Promise<boolean> {
    if (refreshInFlight) return refreshInFlight
    const epoch = sessionEpoch
    const attempt = authApi
      .refresh()
      .then((session) => {
        if (epoch !== sessionEpoch) return isAuthenticated.value
        // Another tab signed in with another account: this one still shows the previous one's data.
        if (user.value && user.value.id !== session.user.id) {
          changeSession(null)
          void handleAuthFailure()
          return false
        }
        setSession(session)
        return isAuthenticated.value
      })
      .catch((error: unknown) => {
        // Offline, a 429 or a 500 say nothing about the cookie: the screen can still retry.
        if (!isUnauthorized(error)) throw error
        if (epoch === sessionEpoch) clearSession()
        return isAuthenticated.value
      })
      .finally(() => {
        if (refreshInFlight === attempt) refreshInFlight = null
      })
    refreshInFlight = attempt
    return attempt
  }

  function restore(): Promise<boolean> {
    if (signInsRunning > 0) return Promise.resolve(isAuthenticated.value)
    const epoch = sessionEpoch
    restorePromise ??= refresh().catch((error: unknown) => {
      if (epoch === sessionEpoch) {
        restorePromise = null
        restoreFailed.value = !isAuthenticated.value
      }
      throw error
    })
    return restorePromise
  }

  async function handleAuthFailure(): Promise<void> {
    changeSession(null)
    // Imported lazily because the router's guards depend on this store.
    const { router } = await import('../router')
    // A failure that arrives once on the login page must not nest another redirect.
    if (router.currentRoute.value.path === LOGIN_PATH) return
    await router.push({
      path: LOGIN_PATH,
      query: { redirect: router.currentRoute.value.fullPath },
    })
  }

  configureAuth({
    getToken: () => accessToken.value,
    refresh,
    onAuthFailure: () => {
      void handleAuthFailure()
    },
  })

  return {
    accessToken,
    user,
    isAuthenticated,
    role,
    restoreFailed,
    login,
    register,
    logout,
    refresh,
    restore,
  }
})
