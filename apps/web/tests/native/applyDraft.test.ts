import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as authApi from '../../src/api/auth'
import { useApplyDraftStore } from '../../src/features/candidate/applications/applyDraft'
import { isNative } from '../../src/native/platform'
import { startNativeApp } from '../../src/native/start'
import { useAuthStore } from '../../src/stores/auth'

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), minimizeApp: vi.fn() } }))
vi.mock('../../src/native/clearFiles')
vi.mock('../../src/native/platform')
vi.mock('../../src/api/auth')

const OFFER = '5b0c1f7e-3a7d-4c55-9a0e-1f2a3b4c5d6e'
const DRAFT = { step: 2, answers: {}, coverLetter: 'Una carta larga', questions: {} }
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { template: '<p />' } }],
})

const USER_ID = '9d3f7a10-52c4-4e8b-a6f1-0b2c4d6e8f13'

function openApp(id = USER_ID) {
  setActivePinia(createPinia())
  startNativeApp(router)
  const auth = useAuthStore()
  auth.accessToken = 'token'
  auth.user = {
    id,
    email: 'rocio@example.com',
    role: 'CANDIDATE',
  }
  return { auth, draft: () => useApplyDraftStore().open(OFFER) }
}

// Android can close an app that is in the background, and the next WebView has another
// sessionStorage.
function closeApp() {
  sessionStorage.clear()
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(isNative).mockReturnValue(true)
  sessionStorage.clear()
  localStorage.clear()
})

describe('el borrador de una postulación en la app', () => {
  it('sobrevive a que Android la cierre', () => {
    openApp().draft().save(DRAFT)
    closeApp()
    expect(openApp().draft().initial).toEqual(DRAFT)
  })

  it('se borra del teléfono al cerrar sesión, también si la app se abrió de nuevo', async () => {
    openApp().draft().save(DRAFT)
    closeApp()
    const { auth } = openApp()
    vi.mocked(authApi.logout).mockResolvedValue(undefined)
    await auth.logout()
    expect(localStorage.length).toBe(0)
    expect(openApp().draft().initial).toBeUndefined()
  })

  it('con la sesión vencida espera a su dueño, y se borra si entra otra cuenta', async () => {
    openApp().draft().save(DRAFT)
    closeApp()
    openApp()
    await nextTick()
    expect(openApp().draft().initial).toEqual(DRAFT)

    openApp('1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f')
    await nextTick()
    expect(localStorage.length).toBe(0)
  })

  describe('sin cerrar la app', () => {
    async function signInAndWrite() {
      const user = { id: USER_ID, email: 'rocio@example.com', role: 'CANDIDATE' as const }
      vi.mocked(authApi.login).mockResolvedValue({ accessToken: 'token', user })
      const { auth, draft } = openApp()
      const signIn = async () => {
        await auth.login({ email: user.email, password: 'una-clave-larga' })
        await nextTick()
      }
      await signIn()
      draft().save(DRAFT)
      return { auth, draft, signIn }
    }

    it('espera a que ingrese de nuevo si la sesión vence', async () => {
      const { auth, draft, signIn } = await signInAndWrite()
      auth.accessToken = null
      auth.user = null
      await nextTick()
      await signIn()
      expect(draft().initial).toEqual(DRAFT)
    })

    it('no vuelve al ingresar después de cerrar sesión', async () => {
      const { auth, draft, signIn } = await signInAndWrite()
      await auth.logout()
      await signIn()
      expect(draft().initial).toBeUndefined()
    })
  })

  it('se queda si la sesión no se pudo cerrar', async () => {
    const { auth, draft } = openApp()
    draft().save(DRAFT)
    vi.mocked(authApi.logout).mockRejectedValue(new TypeError('Sin red'))
    await expect(auth.logout()).rejects.toThrow()
    expect(openApp().draft().initial).toEqual(DRAFT)
  })

  it('en un navegador no pasa de la pestaña', () => {
    vi.mocked(isNative).mockReturnValue(false)
    openApp().draft().save(DRAFT)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(1)
  })
})
