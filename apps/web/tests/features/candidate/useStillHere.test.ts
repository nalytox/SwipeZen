import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { useStillHere } from '../../../src/features/candidate/applications/useStillHere'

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
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/aqui', name: 'here', component: Here },
      { path: '/otra', name: 'other', component: Other },
      { path: '/desvio', component: Other, beforeEnter: () => '/aqui' },
      { path: '/desvio-doble', component: Other, beforeEnter: () => '/desvio' },
      { path: '/desvio-filtrado', component: Other, beforeEnter: () => '/aqui?area=IT' },
      { path: '/prohibida', component: Other, beforeEnter: () => false },
      // Its download never ends.
      { path: '/lenta', component: Other, beforeEnter: () => new Promise<void>(() => {}) },
    ],
  })
  await router.push('/aqui')
  mount(RouterView, { global: { plugins: [router] } })
  const answer = async () => {
    let result: boolean | 'espera' = 'espera'
    void isStillHere().then((value) => {
      result = value
    })
    await flushPromises()
    return result
  }
  return { router, answer }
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
