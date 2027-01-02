import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthUserSchema, ERROR_MESSAGES } from '@swipzen/shared/common'
import { ApiRequestError, apiFetch, apiUrl, configureAuth, fileUrl } from '../../src/api/client'

const BASE = 'http://localhost:3000/api/v1'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function unauthenticated(): Response {
  return json(401, { error: { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' } })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

function authHeader(call: Parameters<typeof fetch>): string | null {
  return new Headers(call[1]?.headers).get('Authorization')
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiUrl y fileUrl', () => {
  it('anteponen la URL base de la API', () => {
    expect(apiUrl('/jobs')).toBe(`${BASE}/jobs`)
    expect(fileUrl('abc')).toBe(`${BASE}/files/abc`)
  })
})

describe('apiFetch', () => {
  it('manda JSON con credenciales y el token, y valida con el esquema', async () => {
    configureAuth({
      getToken: () => 'tok',
      refresh: vi.fn(async () => true),
      onAuthFailure: vi.fn(),
    })
    const user = {
      id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11',
      email: 'a@example.com',
      role: 'CANDIDATE',
    }
    fetchMock.mockResolvedValueOnce(json(200, user))

    const result = await apiFetch('/things', {
      method: 'POST',
      body: { a: 1 },
      schema: AuthUserSchema,
    })

    expect(result).toEqual(user)
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe(`${BASE}/things`)
    expect(init?.method).toBe('POST')
    expect(init?.credentials).toBe('include')
    expect(init?.body).toBe('{"a":1}')
    const headers = new Headers(init?.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Authorization')).toBe('Bearer tok')
  })

  it('devuelve undefined con un 204', async () => {
    configureAuth({ getToken: () => null, refresh: vi.fn(), onAuthFailure: vi.fn() })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    await expect(apiFetch('/things', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('ante un 401 refresca y reintenta una sola vez con el token nuevo', async () => {
    let token = 'old'
    const refresh = vi.fn(async () => {
      await apiFetch('/auth/refresh', { method: 'POST' })
      token = 'new'
      return true
    })
    configureAuth({ getToken: () => token, refresh, onAuthFailure: vi.fn() })
    fetchMock
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(json(200, { accessToken: 'new' }))
      .mockResolvedValueOnce(json(200, { id: 'me' }))

    await expect(apiFetch('/candidates/me')).resolves.toEqual({ id: 'me' })

    expect(refresh).toHaveBeenCalledTimes(1)
    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toEqual([`${BASE}/candidates/me`, `${BASE}/auth/refresh`, `${BASE}/candidates/me`])
    const lastCall = fetchMock.mock.calls[2]
    expect(lastCall && authHeader(lastCall)).toBe('Bearer new')
  })

  it('no reintenta más de una vez si el reintento vuelve a dar 401', async () => {
    const refresh = vi.fn(async () => true)
    configureAuth({ getToken: () => 'tok', refresh, onAuthFailure: vi.fn() })
    fetchMock.mockResolvedValueOnce(unauthenticated()).mockResolvedValueOnce(unauthenticated())

    await expect(apiFetch('/candidates/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('dos 401 simultáneos hacen un solo refresh', async () => {
    const pending = deferred<boolean>()
    const refresh = vi.fn(() => pending.promise)
    configureAuth({ getToken: () => 'tok', refresh, onAuthFailure: vi.fn() })
    fetchMock
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(unauthenticated())
      .mockImplementation(async () => json(200, { ok: true }))

    const first = apiFetch('/candidates/me')
    const second = apiFetch('/candidates/me/applications')
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 0))
    pending.resolve(true)

    await expect(Promise.all([first, second])).resolves.toEqual([{ ok: true }, { ok: true }])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('si el refresh falla, avisa con onAuthFailure y rechaza con UNAUTHENTICATED', async () => {
    const onAuthFailure = vi.fn()
    configureAuth({ getToken: () => 'tok', refresh: vi.fn(async () => false), onAuthFailure })
    fetchMock.mockResolvedValueOnce(unauthenticated())

    const error = await apiFetch('/candidates/me').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' })
    expect(onAuthFailure).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('si el refresh falla por otra causa, rechaza con ese error sin cerrar la sesión', async () => {
    const onAuthFailure = vi.fn()
    const failure = new ApiRequestError(429, 'RATE_LIMITED', 'Demasiados intentos.')
    const refresh = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(true)
    configureAuth({ getToken: () => 'tok', refresh, onAuthFailure })
    fetchMock
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(unauthenticated())
      .mockResolvedValueOnce(json(200, { ok: true }))

    await expect(apiFetch('/candidates/me')).rejects.toBe(failure)
    expect(onAuthFailure).not.toHaveBeenCalled()

    await expect(apiFetch('/candidates/me')).resolves.toEqual({ ok: true })
  })

  it('un 401 en /auth/login no dispara refresh', async () => {
    const refresh = vi.fn(async () => true)
    const onAuthFailure = vi.fn()
    configureAuth({ getToken: () => null, refresh, onAuthFailure })
    fetchMock.mockResolvedValueOnce(
      json(401, {
        error: { code: 'INVALID_CREDENTIALS', message: 'Correo o contraseña incorrectos.' },
      }),
    )

    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    })
    expect(refresh).not.toHaveBeenCalled()
    expect(onAuthFailure).not.toHaveBeenCalled()
  })

  it('un error con cuerpo C-02 llega como ApiRequestError con su código', async () => {
    configureAuth({ getToken: () => 'tok', refresh: vi.fn(), onAuthFailure: vi.fn() })
    fetchMock.mockResolvedValueOnce(
      json(409, {
        error: {
          code: 'APPLICATION_DUPLICATE',
          message: 'Ya postulaste a esta oferta.',
          details: { jobId: 'j1' },
        },
      }),
    )

    const error = await apiFetch('/applications', { method: 'POST' }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({
      status: 409,
      code: 'APPLICATION_DUPLICATE',
      message: 'Ya postulaste a esta oferta.',
      details: { jobId: 'j1' },
    })
  })

  it('un cuerpo de error inválido da INTERNAL', async () => {
    configureAuth({ getToken: () => null, refresh: vi.fn(), onAuthFailure: vi.fn() })
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }))

    await expect(apiFetch('/jobs')).rejects.toMatchObject({
      status: 502,
      code: 'INTERNAL',
      message: ERROR_MESSAGES.INTERNAL,
    })
  })

  it('un fallo de red da status 0 y un mensaje en español', async () => {
    configureAuth({ getToken: () => null, refresh: vi.fn(), onAuthFailure: vi.fn() })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(apiFetch('/jobs')).rejects.toMatchObject({
      status: 0,
      message: 'No pudimos conectar con el servidor.',
    })
  })

  it('una respuesta que no cumple el esquema da INTERNAL', async () => {
    configureAuth({ getToken: () => null, refresh: vi.fn(), onAuthFailure: vi.fn() })
    fetchMock.mockResolvedValueOnce(json(200, { id: 'no-uuid' }))

    await expect(apiFetch('/auth/me', { schema: AuthUserSchema })).rejects.toMatchObject({
      code: 'INTERNAL',
    })
  })
})
