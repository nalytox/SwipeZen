import type { AuthResponse } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as authApi from '../../src/api/auth'
import { ApiRequestError } from '../../src/api/client'
import App from '../../src/App.vue'
import { useToast } from '../../src/composables/useToast'
import { isNative } from '../../src/native/platform'
import { createAuthGuard } from '../../src/router/guards'
import { useAuthStore } from '../../src/stores/auth'
import { deferred } from '../deferred'

vi.mock('../../src/api/auth')
vi.mock('../../src/native/platform')

const { toasts, dismiss } = useToast()

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const REJECTED = new ApiRequestError(401, 'UNAUTHENTICATED', 'Debes iniciar sesión.')
const PROXY = new ApiRequestError(401, 'INTERNAL', 'Ocurrió un error.')
const API_ERROR = new ApiRequestError(500, 'INTERNAL', 'Ocurrió un error.')
const LIMITED = new ApiRequestError(429, 'RATE_LIMITED', 'Demasiados intentos.')
const SESSION: AuthResponse = {
  accessToken: 'access',
  user: { id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11', email: 'ana@example.com', role: 'CANDIDATE' },
}

// With the real guard, which is the one that leaves the person on the login.
async function openApp(path = '/ingresar') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ingresar', component: { template: '<p>Ingreso</p>' }, meta: { guestOnly: true } },
      {
        path: '/candidato',
        name: 'candidate.home',
        component: { template: '<p>Inicio</p>' },
        meta: { role: 'CANDIDATE' },
      },
      {
        path: '/candidato/perfil',
        component: { template: '<p>Perfil</p>' },
        meta: { role: 'CANDIDATE' },
      },
    ],
  })
  router.beforeEach(createAuthGuard(useAuthStore()))
  await router.push(path).catch(() => {})
  const wrapper = mount(App, { global: { plugins: [router, pinia] } })
  await vi.dynamicImportSettled()
  await flushPromises()
  return {
    text: () => wrapper.text(),
    notice: () => wrapper.text().includes('No pudimos recuperar tu sesión. Revisa tu conexión.'),
    retry: async () => {
      await wrapper
        .findAll('button')
        .find((button) => button.text() === 'Reintentar')!
        .trigger('click')
      await flushPromises()
    },
  }
}

const visibility = vi.spyOn(document, 'visibilityState', 'get')

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  visibility.mockReturnValue('visible')
  vi.mocked(isNative).mockReturnValue(true)
  vi.mocked(authApi.refresh).mockRejectedValue(OFFLINE)
})

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('abrir la app sin red', () => {
  it('avisa en el ingreso, y «Reintentar» lleva al inicio cuando ya hay red', async () => {
    const app = await openApp()
    expect(app.text()).toContain('Ingreso')
    expect(app.notice()).toBe(true)

    await app.retry()
    expect(app.notice()).toBe(true)
    expect(authApi.refresh).toHaveBeenCalledTimes(2)

    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await app.retry()
    expect(app.text()).toBe('Inicio')
  })

  it('al volver la red entra sin tocar nada', async () => {
    const app = await openApp()
    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(app.text()).toBe('Inicio')

    await vi.advanceTimersByTimeAsync(60_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(2)
  })

  it('en segundo plano no insiste, y al volver a la app prueba enseguida', async () => {
    const app = await openApp()
    visibility.mockReturnValue('hidden')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(1)

    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(app.text()).toBe('Inicio')
  })

  it('vuelve a la pantalla que se quería abrir', async () => {
    const app = await openApp('/candidato/perfil')
    expect(app.text()).toContain('Ingreso')
    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await app.retry()
    expect(app.text()).toContain('Perfil')
  })

  it('si la API ya no reconoce la sesión, el aviso se va y queda el ingreso', async () => {
    const app = await openApp()
    vi.mocked(authApi.refresh).mockRejectedValue(REJECTED)
    await app.retry()
    expect(app.notice()).toBe(false)
    expect(app.text()).toContain('Ingreso')
  })

  it('si ingresa a mano, deja de insistir', async () => {
    const app = await openApp()
    vi.mocked(authApi.login).mockResolvedValue(SESSION)
    await useAuthStore().login({ email: 'ana@example.com', password: 'Demo1234!' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(app.notice()).toBe(false)
    expect(authApi.refresh).toHaveBeenCalledTimes(1)
  })

  it('el 401 de un proxy cuenta como falta de red', async () => {
    vi.mocked(authApi.refresh).mockRejectedValue(PROXY)
    expect((await openApp()).notice()).toBe(true)
  })
})

describe('si la API cambió el token y su respuesta se perdió', () => {
  // D-024: the replaced token works for 10 seconds, and after that it closes the session.
  function loseNextAnswer() {
    let rotatedAt: number | null = null
    vi.mocked(authApi.refresh).mockImplementation(() => {
      if (rotatedAt === null) {
        rotatedAt = Date.now()
        return Promise.reject(OFFLINE)
      }
      return Date.now() - rotatedAt < 10_000 ? Promise.resolve(SESSION) : Promise.reject(REJECTED)
    })
  }

  it('al abrir la app, el reintento llega a tiempo', async () => {
    loseNextAnswer()
    const app = await openApp()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(app.text()).toBe('Inicio')
  })

  it.each([20, 23, 26, 29])('también si pasa a los %i segundos sin red', async (seconds) => {
    const app = await openApp()
    await vi.advanceTimersByTimeAsync(seconds * 1000)
    loseNextAnswer()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(app.text()).toBe('Inicio')
  })

  it.each(['al tocar «Reintentar»', 'al volver a la app'])(
    'también %s durante la pausa por un error de la API',
    async (how) => {
      vi.mocked(authApi.refresh).mockRejectedValue(API_ERROR)
      const app = await openApp()
      await vi.advanceTimersByTimeAsync(5_000)
      loseNextAnswer()
      if (how === 'al tocar «Reintentar»') await app.retry()
      else document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(60_000)
      expect(app.text()).toBe('Inicio')
    },
  )

  it('si tardó en fallar, el siguiente sale enseguida', async () => {
    const app = await openApp()
    const slow = deferred<AuthResponse>()
    vi.mocked(authApi.refresh).mockReturnValueOnce(slow.promise)
    await vi.advanceTimersByTimeAsync(3_000)
    await vi.advanceTimersByTimeAsync(20_000)
    // Never two at once.
    expect(authApi.refresh).toHaveBeenCalledTimes(2)

    slow.reject(OFFLINE)
    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(app.text()).toBe('Inicio')
  })

  it('un ingreso que falla no suma otra petición a la que sigue en camino', async () => {
    await openApp()
    vi.mocked(authApi.refresh).mockReturnValue(deferred<AuthResponse>().promise)
    await vi.advanceTimersByTimeAsync(3_000)
    vi.mocked(authApi.login).mockRejectedValue(REJECTED)
    await useAuthStore()
      .login({ email: 'ana@example.com', password: 'otra' })
      .catch(() => {})

    await vi.advanceTimersByTimeAsync(9_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(2)
  })
})

it.each([
  ['un error', API_ERROR],
  ['que son demasiadas peticiones', LIMITED],
])('si la API responde %s, prueba cada 30 segundos y no gasta su límite', async (_case, error) => {
  vi.mocked(authApi.refresh).mockRejectedValue(error)
  const app = await openApp()
  await vi.advanceTimersByTimeAsync(15 * 60_000)
  // It takes 300 from each IP, which other phones can share (D-023).
  expect(vi.mocked(authApi.refresh).mock.calls.length).toBeLessThan(35)

  vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
  await vi.advanceTimersByTimeAsync(30_000)
  expect(app.text()).toBe('Inicio')
})

describe('ingresar con otra cuenta mientras la app intenta recuperar la anterior', () => {
  const BEA: AuthResponse = {
    accessToken: 'access-bea',
    user: { ...SESSION.user, id: '0b0f2f3e-0f0b-4d1c-8b52-6a0a4c1d2e33', email: 'bea@example.com' },
  }
  const WRONG = new ApiRequestError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.')

  function signInSlowly() {
    const answer = deferred<AuthResponse>()
    vi.mocked(authApi.login).mockReturnValue(answer.promise)
    const done = useAuthStore()
      .login({ email: 'bea@example.com', password: 'Demo1234!' })
      .catch(() => {})
    return { ...answer, done }
  }

  it.each([
    ['sale bien', (login: ReturnType<typeof signInSlowly>) => login.resolve(BEA), BEA.user],
    ['tiene la clave mala', (login: ReturnType<typeof signInSlowly>) => login.reject(WRONG), null],
  ])('si el ingreso %s, no se cruza el reintento', async (_case, finish, expected) => {
    const app = await openApp()
    // One retry has already left, and more are due while the API checks the password.
    const late = deferred<AuthResponse>()
    vi.mocked(authApi.refresh).mockReturnValueOnce(late.promise).mockResolvedValue(SESSION)
    await vi.advanceTimersByTimeAsync(3_000)
    const login = signInSlowly()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(2)

    late.resolve(SESSION)
    await flushPromises()
    expect(useAuthStore().user).toBeNull()
    expect(app.text()).toContain('Ingreso')

    finish(login)
    await login.done
    await flushPromises()
    expect(useAuthStore().user).toEqual(expected)
  })

  it('si el ingreso falla, después vuelve a intentar', async () => {
    const app = await openApp()
    const late = deferred<AuthResponse>()
    vi.mocked(authApi.refresh).mockReturnValueOnce(late.promise)
    await vi.advanceTimersByTimeAsync(3_000)
    const login = signInSlowly()
    late.resolve(SESSION)
    login.reject(OFFLINE)
    await login.done
    expect(app.notice()).toBe(true)

    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(app.text()).toBe('Inicio')
  })

  it('con dos ingresos a la vez, espera a que terminen los dos', async () => {
    await openApp()
    const login = signInSlowly()
    const registered = deferred<AuthResponse>()
    vi.mocked(authApi.register).mockReturnValue(registered.promise)
    const done = useAuthStore().register({
      email: 'bea@example.com',
      password: 'Demo1234!',
      role: 'CANDIDATE',
    })
    login.reject(OFFLINE)
    await login.done
    vi.mocked(authApi.refresh).mockResolvedValue(SESSION)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(useAuthStore().user).toBeNull()

    registered.resolve(BEA)
    await done
    expect(useAuthStore().user).toEqual(BEA.user)
  })
})

it('sin una sesión guardada no hay aviso', async () => {
  vi.mocked(authApi.refresh).mockRejectedValue(REJECTED)
  expect((await openApp()).notice()).toBe(false)
})

it('en el navegador no aparece ni insiste', async () => {
  vi.mocked(isNative).mockReturnValue(false)
  const app = await openApp()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(app.notice()).toBe(false)
  expect(authApi.refresh).toHaveBeenCalledTimes(1)
})
