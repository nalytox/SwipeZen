import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterLink } from 'vue-router'
import { useToast } from '../../src/composables/useToast'
import { warnLoadFailures } from '../../src/router/loadFailure'
import { deferred } from '../deferred'

const Page = { template: '<p>Pantalla</p>' }
const NOTICE = 'No pudimos abrir la pantalla. Revisa tu conexión o recarga la página.'

const { toasts, show, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)

// The handler waits for the screen to speak first.
async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve))
}

async function setup(load: () => Promise<typeof Page>, start = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Page },
      { path: '/otra', component: Page },
      { path: '/lenta', component: load },
    ],
  })
  warnLoadFailures(router)
  await router.push(start).catch(() => {})
  return router
}

const offline = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'))

beforeEach(() => {
  for (const { id } of toasts.value) dismiss(id)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

it('un enlace a una pantalla que no se pudo descargar avisa', async () => {
  const router = await setup(offline)
  const link = mount(RouterLink, { props: { to: '/lenta' }, global: { plugins: [router] } })

  await link.trigger('click')
  await settle()

  expect(messages()).toEqual([NOTICE])
  expect(router.currentRoute.value.path).toBe('/')
})

it('con el aviso todavía a la vista, otro intento no lo repite', async () => {
  const router = await setup(offline)

  await router.push('/lenta').catch(() => {})
  await settle()
  await router.push('/lenta').catch(() => {})
  await settle()

  expect(messages()).toEqual([NOTICE])
})

it('si la pantalla atrapa el error y avisa, no hay un segundo aviso', async () => {
  const router = await setup(offline)

  await router.push('/lenta').catch(() => show('No pudimos abrir tu perfil.', 'error'))
  await settle()

  expect(messages()).toEqual(['No pudimos abrir tu perfil.'])
})

it('un aviso anterior, de otra cosa, no lo calla', async () => {
  const router = await setup(offline)
  show('Guardamos tu perfil.', 'success')

  await router.push('/lenta').catch(() => {})
  await settle()

  expect(messages()).toEqual(['Guardamos tu perfil.', NOTICE])
})

it('si la persona ya se fue a otra pantalla, no avisa', async () => {
  const download = deferred<typeof Page>()
  const router = await setup(() => download.promise)

  const slow = router.push('/lenta').catch(() => {})
  await flushPromises()
  await router.push('/otra')
  download.reject(new TypeError('Failed to fetch'))
  await slow
  await settle()

  expect(messages()).toEqual([])
})

it('en la carga inicial no avisa, porque App muestra el error en toda la pantalla', async () => {
  await setup(offline, '/lenta')
  await settle()

  expect(messages()).toEqual([])
})
