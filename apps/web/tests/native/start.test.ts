import { App, type BackButtonListenerEvent } from '@capacitor/app'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { clearFiles } from '../../src/native/clearFiles'
import { EXIT_ROUTES, startNativeApp } from '../../src/native/start'
import { routes } from '../../src/router'
import { useAuthStore } from '../../src/stores/auth'

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), minimizeApp: vi.fn() } }))
vi.mock('../../src/native/clearFiles')

const component = { template: '<p />' }
const router = createRouter({
  history: createMemoryHistory(),
  routes: ['candidate.profile', ...EXIT_ROUTES].map((name) => ({
    path: `/${name}`,
    name,
    component,
  })),
})
const back = vi.spyOn(router, 'back').mockImplementation(() => {})

function pressBack(canGoBack = true) {
  const listener = vi.mocked(App.addListener).mock.lastCall?.[1] as
    ((event: BackButtonListenerEvent) => void) | undefined
  if (!listener) throw new Error('Nadie escucha el botón Atrás')
  listener({ canGoBack })
}

beforeEach(async () => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  await router.push({ name: 'candidate.profile' })
  setActivePinia(createPinia())
  startNativeApp(router)
})

describe('botón Atrás', () => {
  it('vuelve a la pantalla anterior', () => {
    pressBack()
    expect(back).toHaveBeenCalledTimes(1)
    expect(App.minimizeApp).not.toHaveBeenCalled()
  })

  it('cierra primero la ventana abierta, que escucha Escape', () => {
    const closeModal = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault()
    }
    document.addEventListener('keydown', closeModal)
    pressBack()
    document.removeEventListener('keydown', closeModal)

    expect(back).not.toHaveBeenCalled()
    expect(App.minimizeApp).not.toHaveBeenCalled()
  })

  it.each(['candidate.home', 'employer.home', 'auth.login'])(
    'en %s deja la app en segundo plano: antes solo está el ingreso',
    async (name) => {
      await router.push({ name })
      pressBack()
      expect(App.minimizeApp).toHaveBeenCalledTimes(1)
      expect(back).not.toHaveBeenCalled()
    },
  )

  it('con los filtros abiertos los cierra, y con filtros puestos pero cerrados minimiza', async () => {
    await router.push({ name: 'candidate.home', query: { modalidad: 'remoto', filtros: '1' } })
    pressBack()
    expect(back).toHaveBeenCalledTimes(1)
    expect(App.minimizeApp).not.toHaveBeenCalled()

    await router.push({ name: 'candidate.home', query: { modalidad: 'remoto' } })
    pressBack()
    expect(back).toHaveBeenCalledTimes(1)
    expect(App.minimizeApp).toHaveBeenCalledTimes(1)
  })

  it('sin pantalla anterior deja la app en segundo plano', () => {
    pressBack(false)
    expect(App.minimizeApp).toHaveBeenCalledTimes(1)
    expect(back).not.toHaveBeenCalled()
  })

  it('las pantallas de salida existen', () => {
    const names = routes.flatMap((route) => [route, ...(route.children ?? [])]).map((r) => r.name)
    expect(names).toEqual(expect.arrayContaining(EXIT_ROUTES))
  })
})

describe('teclado', () => {
  it.each(['input', 'textarea', 'select'])('deja a la vista el %s donde se escribe', (tag) => {
    const field = document.body.appendChild(document.createElement(tag))
    field.scrollIntoView = vi.fn()
    field.focus()
    window.dispatchEvent(new Event('resize'))
    expect(field.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('no mueve la página si el foco está en otra cosa', () => {
    const button = document.body.appendChild(document.createElement('button'))
    button.scrollIntoView = vi.fn()
    button.focus()
    window.dispatchEvent(new Event('resize'))
    expect(button.scrollIntoView).not.toHaveBeenCalled()
  })
})

describe('archivos con datos personales', () => {
  it('se borran al abrir la app y al terminar la sesión, no al ingresar', async () => {
    expect(clearFiles).toHaveBeenCalledTimes(1)

    const auth = useAuthStore()
    auth.accessToken = 'token'
    auth.user = {
      id: '9d3f7a10-52c4-4e8b-a6f1-0b2c4d6e8f13',
      email: 'rocio@example.com',
      role: 'CANDIDATE',
    }
    await nextTick()
    expect(clearFiles).toHaveBeenCalledTimes(1)

    auth.accessToken = null
    await nextTick()
    expect(clearFiles).toHaveBeenCalledTimes(2)
  })
})
