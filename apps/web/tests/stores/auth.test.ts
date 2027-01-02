import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthResponse } from '@swipzen/shared/common'
import * as authApi from '../../src/api/auth'
import { ApiRequestError, configureAuth } from '../../src/api/client'
import { useAuthStore } from '../../src/stores/auth'
import { deferred } from '../deferred'

vi.mock('../../src/api/auth')
vi.mock('../../src/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/api/client')>()
  return { ...original, configureAuth: vi.fn() }
})

const { push, currentRoute } = vi.hoisted(() => ({
  push: vi.fn(),
  currentRoute: { value: { path: '/candidato/feed', fullPath: '/candidato/feed' } },
}))
vi.mock('../../src/router', () => ({ router: { push, currentRoute } }))

const session: AuthResponse = {
  accessToken: 'access-1',
  user: { id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11', email: 'ana@example.com', role: 'CANDIDATE' },
}

function unauthenticated() {
  return new ApiRequestError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.')
}

function registeredHandlers() {
  const handlers = vi.mocked(configureAuth).mock.calls.at(-1)?.[0]
  if (!handlers) throw new Error('configureAuth no fue llamado')
  return handlers
}

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
  currentRoute.value = { path: '/candidato/feed', fullPath: '/candidato/feed' }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useAuthStore', () => {
  it('registra sus handlers en el cliente al crearse', () => {
    const store = useAuthStore()
    expect(configureAuth).toHaveBeenCalledTimes(1)
    expect(registeredHandlers().getToken()).toBeNull()
    store.accessToken = 'abc'
    expect(registeredHandlers().getToken()).toBe('abc')
  })

  it('login guarda el token y el usuario sin usar localStorage ni sessionStorage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    const store = useAuthStore()

    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    expect(authApi.login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'secreta123' })
    expect(store.accessToken).toBe('access-1')
    expect(store.user).toEqual(session.user)
    expect(store.isAuthenticated).toBe(true)
    expect(store.role).toBe('CANDIDATE')
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('login propaga el error de la API y no deja sesión', async () => {
    vi.mocked(authApi.login).mockRejectedValueOnce(
      new ApiRequestError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.'),
    )
    const store = useAuthStore()

    await expect(store.login({ email: 'a@example.com', password: 'x' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    })
    expect(store.isAuthenticated).toBe(false)
  })

  it('register guarda la sesión', async () => {
    vi.mocked(authApi.register).mockResolvedValueOnce({
      ...session,
      user: { ...session.user, role: 'EMPLOYER' },
    })
    const store = useAuthStore()

    await store.register({ email: 'ana@example.com', password: 'secreta123', role: 'EMPLOYER' })

    expect(store.role).toBe('EMPLOYER')
    expect(store.accessToken).toBe('access-1')
  })

  it('logout confirmado por la API limpia la sesión', async () => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    vi.mocked(authApi.logout).mockResolvedValueOnce(undefined)
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    await store.logout()

    expect(authApi.logout).toHaveBeenCalledTimes(1)
    expect(store.accessToken).toBeNull()
    expect(store.user).toBeNull()
  })

  it.each([
    ['sin red', 0],
    ['con un 429', 429],
    ['con un 500', 500],
  ])('logout que falla %s conserva la sesión y rechaza con ese error', async (_case, status) => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    const failure = new ApiRequestError(status, 'INTERNAL', 'Falló')
    vi.mocked(authApi.logout).mockRejectedValueOnce(failure)
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    await expect(store.logout()).rejects.toBe(failure)

    expect(store.isAuthenticated).toBe(true)
  })

  it('logout con un 401 da la sesión por cerrada', async () => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    vi.mocked(authApi.logout).mockRejectedValueOnce(unauthenticated())
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    await store.logout()

    expect(store.isAuthenticated).toBe(false)
  })

  describe('si la sesión cambia con un refresh en curso', () => {
    const other: AuthResponse = {
      accessToken: 'access-other',
      user: { ...session.user, email: 'otra@example.com' },
    }

    async function withPendingRefresh() {
      vi.mocked(authApi.login).mockResolvedValueOnce(session)
      vi.mocked(authApi.logout).mockResolvedValue(undefined)
      const answer = deferred<AuthResponse>()
      vi.mocked(authApi.refresh).mockReturnValueOnce(answer.promise)
      const store = useAuthStore()
      await store.login({ email: 'ana@example.com', password: 'secreta123' })
      return { store, answer, refreshed: store.refresh() }
    }

    it.each(['éxito', '401'])(
      'un %s que llega tras el logout no revive la sesión',
      async (kind) => {
        const { store, answer, refreshed } = await withPendingRefresh()
        await store.logout()

        if (kind === 'éxito') answer.resolve({ ...session, accessToken: 'access-2' })
        else answer.reject(unauthenticated())

        await expect(refreshed).resolves.toBe(false)
        expect(store.accessToken).toBeNull()
        expect(store.user).toBeNull()
      },
    )

    it.each(['éxito', '401'])('un %s que llega tras un login conserva la nueva', async (kind) => {
      const { store, answer, refreshed } = await withPendingRefresh()
      vi.mocked(authApi.login).mockResolvedValueOnce(other)
      await store.login({ email: 'otra@example.com', password: 'secreta123' })

      if (kind === 'éxito') answer.resolve({ ...session, accessToken: 'access-2' })
      else answer.reject(unauthenticated())

      await expect(refreshed).resolves.toBe(true)
      expect(store.accessToken).toBe('access-other')
      expect(store.user).toEqual(other.user)
    })

    it('un 401 que llega tras un registro conserva la nueva', async () => {
      const { store, answer, refreshed } = await withPendingRefresh()
      vi.mocked(authApi.register).mockResolvedValueOnce(other)
      await store.register({ email: 'otra@example.com', password: 'x', role: 'CANDIDATE' })

      answer.reject(unauthenticated())

      await expect(refreshed).resolves.toBe(true)
      expect(store.accessToken).toBe('access-other')
    })

    it('un refresh nuevo no comparte la respuesta del anterior', async () => {
      const { store, answer, refreshed } = await withPendingRefresh()
      vi.mocked(authApi.login).mockResolvedValueOnce(other)
      await store.login({ email: 'otra@example.com', password: 'secreta123' })
      const secondAnswer = deferred<AuthResponse>()
      vi.mocked(authApi.refresh).mockReturnValueOnce(secondAnswer.promise)

      const second = store.refresh()
      answer.reject(unauthenticated())
      await refreshed
      // The old one ending must not make the store forget the one still running.
      const third = store.refresh()
      secondAnswer.resolve({ ...other, accessToken: 'access-other-2' })

      await expect(Promise.all([second, third])).resolves.toEqual([true, true])
      expect(authApi.refresh).toHaveBeenCalledTimes(2)
      expect(store.accessToken).toBe('access-other-2')
    })
  })

  it('refresh guarda la nueva sesión y devuelve true', async () => {
    vi.mocked(authApi.refresh).mockResolvedValueOnce({ ...session, accessToken: 'access-2' })
    const store = useAuthStore()

    await expect(store.refresh()).resolves.toBe(true)
    expect(store.accessToken).toBe('access-2')
  })

  it('refresh fallido limpia la sesión y devuelve false', async () => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    vi.mocked(authApi.refresh).mockRejectedValueOnce(
      new ApiRequestError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.'),
    )
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    await expect(store.refresh()).resolves.toBe(false)
    expect(store.isAuthenticated).toBe(false)
  })

  it.each([
    ['sin red', 0],
    ['con un 429', 429],
    ['con un 500', 500],
  ])('refresh que falla %s conserva la sesión y rechaza con ese error', async (_case, status) => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    const failure = new ApiRequestError(status, 'INTERNAL', 'Falló')
    vi.mocked(authApi.refresh).mockRejectedValueOnce(failure).mockResolvedValueOnce(session)
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    await expect(store.refresh()).rejects.toBe(failure)

    expect(store.isAuthenticated).toBe(true)
    await expect(store.refresh()).resolves.toBe(true)
  })

  it('restore llama a refresh una sola vez', async () => {
    vi.mocked(authApi.refresh).mockResolvedValue(session)
    const store = useAuthStore()

    const results = await Promise.all([store.restore(), store.restore()])
    await store.restore()

    expect(results).toEqual([true, true])
    expect(authApi.refresh).toHaveBeenCalledTimes(1)
    expect(store.isAuthenticated).toBe(true)
  })

  it('onAuthFailure limpia la sesión y lleva a /ingresar con redirect', async () => {
    vi.mocked(authApi.login).mockResolvedValueOnce(session)
    const store = useAuthStore()
    await store.login({ email: 'ana@example.com', password: 'secreta123' })

    registeredHandlers().onAuthFailure()

    expect(store.isAuthenticated).toBe(false)
    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith({
        path: '/ingresar',
        query: { redirect: '/candidato/feed' },
      }),
    )
  })

  it('onAuthFailure no vuelve a navegar si ya está en /ingresar', async () => {
    currentRoute.value = {
      path: '/ingresar',
      fullPath: '/ingresar?redirect=%2Fcandidato%2Ffeed',
    }
    const store = useAuthStore()
    store.accessToken = 'access-1'

    registeredHandlers().onAuthFailure()
    registeredHandlers().onAuthFailure()

    await vi.waitFor(() => expect(store.accessToken).toBeNull())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(push).not.toHaveBeenCalled()
  })
})
