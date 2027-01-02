import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { useStillHere } from '../../../src/features/candidate/applications/useStillHere'
import { deferred } from '../../deferred'

enableAutoUnmount(afterEach)

async function open() {
  let isStillHere!: () => Promise<boolean>
  const Here = defineComponent({
    setup() {
      isStillHere = useStillHere()
      return () => h('p', 'Aquí')
    },
  })
  const Other = { render: () => h('p', 'Otra') }
  const download = deferred<void>()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/aqui', name: 'here', component: Here },
      { path: '/otra', name: 'other', component: Other },
      { path: '/desvio', component: Other, beforeEnter: () => '/aqui' },
      { path: '/desvio-doble', component: Other, beforeEnter: () => '/desvio' },
      { path: '/desvio-filtrado', component: Other, beforeEnter: () => '/aqui?area=IT' },
      { path: '/prohibida', component: Other, beforeEnter: () => false },
      { path: '/descarga', component: Other, beforeEnter: () => download.promise },
      // Its download never ends.
      { path: '/lenta', component: Other, beforeEnter: () => new Promise<void>(() => {}) },
    ],
  })
  await router.push('/aqui')
  const wrapper = mount(RouterView, { global: { plugins: [router] } })
  const answer = async () => {
    let result: boolean | 'espera' = 'espera'
    void isStillHere().then((value) => {
      result = value
    })
    await flushPromises()
    return result
  }
  return { router, answer, wrapper, download, isStillHere }
}

it.each([
  ['vuelve aquí por un desvío', '/desvio'],
  ['vuelve por dos desvíos', '/desvio-doble'],
  ['vuelve por un desvío con otros filtros', '/desvio-filtrado'],
  ['no se permite', '/prohibida'],
])('si la salida %s, sigue aquí', async (_name, path) => {
  const { router, answer } = await open()
  await router.push(path)
  expect(await answer()).toBe(true)
})

it.each([
  ['otra dirección de esta pantalla', '/aqui?area=IT'],
  ['la misma dirección', '/aqui'],
])('si %s reemplaza a una salida que no termina, sigue aquí', async (_name, path) => {
  const { router, answer } = await open()
  void router.push('/lenta')
  await flushPromises()
  expect(await answer()).toBe('espera')
  await router.push(path)
  expect(await answer()).toBe(true)
})

it('si otra salida reemplaza a la primera, espera a la nueva', async () => {
  const { router, answer } = await open()
  void router.push('/prohibida')
  void router.push('/lenta')
  await flushPromises()
  expect(await answer()).toBe('espera')
  await router.push('/otra')
  expect(await answer()).toBe(false)
})

it('si la salida reemplazada no se descarga, espera a la nueva', async () => {
  const { router, answer, download } = await open()
  const replaced = router.push('/descarga')
  await flushPromises()
  void router.push('/lenta')
  download.reject(new TypeError('Failed to fetch dynamically imported module'))
  await expect(replaced).rejects.toThrow()
  expect(await answer()).toBe('espera')
})

it('si la pantalla se desmonta con una salida en camino, ya no está aquí', async () => {
  const { router, isStillHere, wrapper } = await open()
  void router.push('/lenta')
  await flushPromises()
  const result = vi.fn()
  void isStillHere().then(result)
  await flushPromises()
  expect(result).not.toHaveBeenCalled()
  wrapper.unmount()
  await flushPromises()
  expect(result).toHaveBeenCalledExactlyOnceWith(false)
})
