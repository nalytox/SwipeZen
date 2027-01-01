import type { AuthUser } from '@swipzen/shared/common'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import * as authApi from '../../src/api/auth'
import { ApiRequestError } from '../../src/api/client'
import { useToast } from '../../src/composables/useToast'
import { createAuthGuard, safeRedirect } from '../../src/router/guards'
import { routes } from '../../src/router'
import { useAuthStore } from '../../src/stores/auth'

vi.mock('../../src/api/auth')

const candidate: AuthUser = {
  id: '7c1e1d6e-6f2b-4f53-9d3c-3f0f8f6f4a11',
  email: 'ana@example.com',
  role: 'CANDIDATE',
}

function setup(user: AuthUser | null): { router: Router; auth: ReturnType<typeof useAuthStore> } {
  const auth = useAuthStore()
  if (user) {
    auth.accessToken = 'access-1'
    auth.user = user
  }
  vi.spyOn(auth, 'restore').mockResolvedValue(user !== null)
  const router = createRouter({ history: createMemoryHistory(), routes })
  router.beforeEach(createAuthGuard(auth))
  return { router, auth }
}

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
  vi.mocked(authApi.refresh).mockRejectedValue(new Error('sin sesión'))
})

describe('createAuthGuard', () => {
  it('lleva a un CANDIDATE que entra a una ruta EMPLOYER al inicio de candidato', async () => {
    const { router } = setup(candidate)
    await router.push('/empresa')
    expect(router.currentRoute.value.name).toBe('candidate.home')
  })

  it('lleva a un EMPLOYER que entra a una ruta CANDIDATE al inicio de empresa', async () => {
    const { router } = setup({ ...candidate, role: 'EMPLOYER' })
    await router.push('/candidato')
    expect(router.currentRoute.value.name).toBe('employer.home')
  })

  it('Hay Match, que va sin el menú, también es solo para CANDIDATE', async () => {
    const employer = setup({ ...candidate, role: 'EMPLOYER' })
    await employer.router.push('/candidato/matches/1')
    expect(employer.router.currentRoute.value.name).toBe('employer.home')

    const own = setup(candidate)
    await own.router.push('/candidato/matches/1')
    expect(own.router.currentRoute.value.name).toBe('candidate.match')
  })

  it('sin sesión manda a /ingresar con la ruta pedida en redirect', async () => {
    const { router } = setup(null)
    await router.push('/candidato?tab=1')
    expect(router.currentRoute.value.path).toBe('/ingresar')
    expect(router.currentRoute.value.query.redirect).toBe('/candidato?tab=1')
  })

  it('con sesión, /ingresar lleva al inicio del rol', async () => {
    const { router } = setup(candidate)
    await router.push('/ingresar')
    expect(router.currentRoute.value.name).toBe('candidate.home')
  })

  // As after a reload, when the first attempt to recover the session had failed.
  it.each([
    ['/candidato/postulaciones?orden=1', '/candidato/postulaciones?orden=1'],
    ['/empresa/perfil', '/candidato'],
    ['https://evil.example', '/candidato'],
    ['//evil.example', '/candidato'],
    ['/\t/evil.example', '/candidato'],
    ['/no-existe', '/candidato'],
    ['/ingresar', '/candidato'],
    ['/ingresar?redirect=/ingresar?redirect=/ingresar', '/candidato'],
    ['/?redirect=/registro', '/candidato'],
  ])('con sesión, /ingresar con redirect=%s termina en %s', async (redirect, end) => {
    const { router } = setup(candidate)
    await router.push({ path: '/ingresar', query: { redirect } })
    expect(router.currentRoute.value.fullPath).toBe(end)
  })

  it('con sesión, /registro lleva al inicio del rol', async () => {
    const { router } = setup(candidate)
    await router.push('/registro')
    expect(router.currentRoute.value.name).toBe('candidate.home')
  })

  it('con sesión, /recuperar con token muestra el formulario de nueva contraseña', async () => {
    const { router } = setup(candidate)
    await router.push('/recuperar?token=abc')
    expect(router.currentRoute.value.name).toBe('auth.recover')
    expect(router.currentRoute.value.query.token).toBe('abc')
  })

  it('deja pasar a las rutas de acceso sin sesión', async () => {
    const { router } = setup(null)
    await router.push('/registro')
    expect(router.currentRoute.value.name).toBe('auth.register')
  })

  it('deja pasar al rol correcto', async () => {
    const { router } = setup(candidate)
    await router.push('/candidato')
    expect(router.currentRoute.value.name).toBe('candidate.home')
  })

  it('intenta restaurar la sesión una sola vez', async () => {
    const { router, auth } = setup(null)
    await router.push('/ingresar')
    await router.push('/registro')
    await router.push('/candidato')
    expect(auth.restore).toHaveBeenCalledTimes(1)
  })

  it('si no se pudo restaurar por una falla de red, avisa y deja entrar por /ingresar', async () => {
    const { router, auth } = setup(null)
    vi.mocked(auth.restore).mockRejectedValue(new ApiRequestError(0, 'INTERNAL', 'Sin red'))

    await router.push('/candidato')

    expect(router.currentRoute.value.fullPath).toBe('/ingresar?redirect=/candidato')
    expect(useToast().toasts.value.map((toast) => toast.message)).toEqual([
      'No pudimos recuperar tu sesión. Recarga la página para reintentar.',
    ])
  })

  it('usa la sesión restaurada en la primera navegación', async () => {
    const { router, auth } = setup(null)
    vi.mocked(auth.restore).mockImplementationOnce(async () => {
      auth.accessToken = 'access-1'
      auth.user = candidate
      return true
    })
    await router.push('/candidato')
    expect(router.currentRoute.value.name).toBe('candidate.home')
  })
})

describe('safeRedirect', () => {
  it('acepta rutas internas', () => {
    expect(safeRedirect('/candidato?tab=1')).toBe('/candidato?tab=1')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'candidato',
    '',
    undefined,
    null,
  ])('rechaza %s', (value) => {
    expect(safeRedirect(value)).toBeNull()
  })

  it('rechaza listas de valores', () => {
    expect(safeRedirect(['/candidato'])).toBeNull()
  })
})
