import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { login, logout, refresh, register } from '../../src/api/auth'
import { apiFetch } from '../../src/api/client'
import { isNative } from '../../src/native/platform'
import { useAuthStore } from '../../src/stores/auth'
import { deferred } from '../deferred'

vi.mock('../../src/native/platform')
vi.mock('../../src/router', () => ({
  router: { push: vi.fn(), currentRoute: { value: { path: '/ingresar', fullPath: '/ingresar' } } },
}))

const { disk } = vi.hoisted(() => ({ disk: { token: null as string | null } }))
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    getItem: async () => disk.token,
    setItem: async (_key: string, value: string) => void (disk.token = value),
    removeItem: async () => void (disk.token = null),
  },
}))

const ANA = {
  id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11',
  email: 'ana@example.com',
  role: 'CANDIDATE',
} as const
const BEA = { ...ANA, id: '0b0f2f3e-0f0b-4d1c-8b52-6a0a4c1d2e33', email: 'bea@example.com' }
const CREDENTIALS = { email: ANA.email, password: 'Demo1234!' }

const fetchMock = vi.fn<typeof fetch>()

function answer(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status })
}
const session = (refreshToken: string, user: typeof ANA | typeof BEA = ANA) =>
  answer(200, { accessToken: `access-${refreshToken}`, refreshToken, user })
const unauthenticated = () =>
  answer(401, { error: { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' } })

function sent(index: number) {
  const [url, init] = fetchMock.mock.calls[index]!
  return {
    path: new URL(String(url)).pathname.replace('/api/v1', ''),
    body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
    client: new Headers(init?.headers).get('X-Client'),
    credentials: init?.credentials,
  }
}

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(isNative).mockReturnValue(true)
  setActivePinia(createPinia())
  const { setRefreshToken } = await import('../../src/native/refreshToken')
  await setRefreshToken(null)
})

async function signIn(token = 'uno') {
  fetchMock.mockResolvedValueOnce(session(token))
  await login(CREDENTIALS)
  fetchMock.mockClear()
}

describe('sesión en el teléfono (C-05)', () => {
  it.each([
    ['login', () => login(CREDENTIALS)],
    ['register', () => register({ ...CREDENTIALS, role: 'CANDIDATE' })],
  ])(
    '%s pide el modo móvil, guarda el refresh y no lo deja en la respuesta',
    async (path, call) => {
      fetchMock.mockResolvedValueOnce(session('uno'))
      const result = await call()

      expect(sent(0)).toMatchObject({
        path: `/auth/${path}`,
        client: 'mobile',
        credentials: 'omit',
      })
      expect(result).toEqual({ accessToken: 'access-uno', user: ANA })
      expect(disk.token).toBe('uno')
    },
  )

  it('refresh manda el guardado en el body y guarda el nuevo', async () => {
    await signIn()
    fetchMock.mockResolvedValueOnce(session('dos'))
    expect(await refresh()).toEqual({ accessToken: 'access-dos', user: ANA })
    expect(sent(0)).toMatchObject({ path: '/auth/refresh', body: { refreshToken: 'uno' } })
    expect(disk.token).toBe('dos')
  })

  it('sin refresh guardado no hay sesión, y no hace falta preguntar', async () => {
    await expect(refresh()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['sin red', () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
    ['con un 500', () => fetchMock.mockResolvedValueOnce(answer(500))],
    ['con un 429', () => fetchMock.mockResolvedValueOnce(answer(429))],
    ['con el 401 de un proxy', () => fetchMock.mockResolvedValueOnce(answer(401))],
  ])('un refresh que falla %s no borra la sesión', async (_case, fail) => {
    await signIn()
    fail()
    await expect(refresh()).rejects.toThrow()
    expect(disk.token).toBe('uno')
  })

  it('un refresh rechazado lo borra', async () => {
    await signIn()
    fetchMock.mockResolvedValueOnce(unauthenticated())
    await expect(refresh()).rejects.toMatchObject({ status: 401 })
    expect(disk.token).toBeNull()
  })

  it('logout lo manda en el body y lo borra', async () => {
    await signIn()
    fetchMock.mockResolvedValueOnce(answer(204))
    await logout()
    expect(sent(0)).toMatchObject({ path: '/auth/logout', body: { refreshToken: 'uno' } })
    expect(disk.token).toBeNull()
  })

  it.each([
    ['sin red', () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
    ['con un 500', () => fetchMock.mockResolvedValueOnce(answer(500))],
  ])('logout %s cierra igual la sesión y borra el token', async (_case, fail) => {
    fetchMock.mockResolvedValueOnce(session('uno'))
    const store = useAuthStore()
    await store.login(CREDENTIALS)
    fail()

    await store.logout()
    expect(store.isAuthenticated).toBe(false)
    expect(disk.token).toBeNull()
  })

  it('logout no se queda esperando a una API que no contesta', async () => {
    await signIn()
    const limit = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal)
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )

    const leaving = logout()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    // Already gone, in case the app is closed while it waits.
    expect(disk.token).toBeNull()
    limit.abort()
    await expect(leaving).resolves.toBeUndefined()
    timeout.mockRestore()
  })

  it('ingresar sin red no bota la sesión anterior', async () => {
    await signIn()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(login({ ...CREDENTIALS, email: BEA.email })).rejects.toThrow()
    expect(disk.token).toBe('uno')
  })

  it('ingresar con otra cuenta cierra antes la sesión guardada', async () => {
    await signIn()
    fetchMock.mockResolvedValueOnce(answer(204)).mockResolvedValueOnce(session('de-bea', BEA))
    await login({ ...CREDENTIALS, email: BEA.email })

    expect(sent(0)).toMatchObject({ path: '/auth/logout', body: { refreshToken: 'uno' } })
    expect(sent(1).path).toBe('/auth/login')
    expect(disk.token).toBe('de-bea')
  })
})

describe('un teléfono que no puede leer lo guardado', () => {
  it('no impide ingresar', async () => {
    vi.resetModules()
    const { SecureStorage } = await import('@aparajita/capacitor-secure-storage')
    vi.spyOn(SecureStorage, 'getItem').mockRejectedValueOnce(new Error('osError'))
    const api = await import('../../src/api/auth')
    const platform = await import('../../src/native/platform')
    vi.mocked(platform.isNative).mockReturnValue(true)
    fetchMock.mockResolvedValueOnce(session('uno'))

    await api.login(CREDENTIALS)
    expect(sent(0).path).toBe('/auth/login')
    expect(disk.token).toBe('uno')
  })
})

describe('carreras en el teléfono', () => {
  it('un refresh que responde después del logout no revive la sesión', async () => {
    fetchMock.mockResolvedValueOnce(session('uno'))
    const store = useAuthStore()
    await store.login(CREDENTIALS)
    const late = deferred<Response>()
    fetchMock.mockReturnValueOnce(late.promise).mockResolvedValueOnce(answer(204))

    const refreshing = store.refresh()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    await store.logout()
    late.resolve(session('dos'))
    await refreshing

    expect(store.isAuthenticated).toBe(false)
    expect(disk.token).toBeNull()
  })

  it.each([
    ['que acepta', () => session('dos')],
    ['que rechaza', () => unauthenticated()],
  ])('un refresh viejo %s no toca la cuenta que entró después', async (_case, reply) => {
    fetchMock.mockResolvedValueOnce(session('uno'))
    const store = useAuthStore()
    await store.login(CREDENTIALS)
    const late = deferred<Response>()
    fetchMock
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce(answer(204))
      .mockResolvedValueOnce(session('de-bea', BEA))

    const refreshing = store.refresh()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    await store.login({ ...CREDENTIALS, email: BEA.email })
    late.resolve(reply())
    await refreshing

    expect(store.user?.email).toBe(BEA.email)
    expect(store.accessToken).toBe('access-de-bea')
    expect(disk.token).toBe('de-bea')
  })

  it('varios 401 a la vez comparten un solo cambio de refresh', async () => {
    fetchMock.mockResolvedValueOnce(session('uno'))
    await useAuthStore().login(CREDENTIALS)
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) return session('dos')
      const token = new Headers(init?.headers).get('Authorization')
      return token === 'Bearer access-dos' ? answer(200, {}) : unauthenticated()
    })

    await Promise.all([apiFetch('/a'), apiFetch('/b'), apiFetch('/c')])
    const paths = fetchMock.mock.calls.map((_, index) => sent(index).path)
    expect(paths.filter((path) => path === '/auth/refresh')).toHaveLength(1)
    expect(disk.token).toBe('dos')
  })
})

describe('sesión en el navegador', () => {
  beforeEach(() => vi.mocked(isNative).mockReturnValue(false))

  it('sigue con la cookie: ni header, ni body, ni nada guardado', async () => {
    fetchMock.mockImplementation(async () => answer(200, { accessToken: 'a', user: ANA }))
    await login(CREDENTIALS)
    await refresh()
    fetchMock.mockResolvedValueOnce(answer(204))
    await logout()

    expect(fetchMock.mock.calls.map((_, index) => sent(index))).toEqual([
      { path: '/auth/login', body: CREDENTIALS, client: null, credentials: 'include' },
      { path: '/auth/refresh', body: undefined, client: null, credentials: 'include' },
      { path: '/auth/logout', body: undefined, client: null, credentials: 'include' },
    ])
    expect(disk.token).toBeNull()
  })

  it.each([
    ['sin red', () => fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
    ['con un 500', () => fetchMock.mockResolvedValueOnce(answer(500))],
  ])('logout %s avisa, porque la cookie solo la borra la API', async (_case, fail) => {
    fail()
    await expect(logout()).rejects.toThrow()
  })
})
