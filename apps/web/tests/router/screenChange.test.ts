import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { routes as appRoutes } from '../../src/router'
import { announceScreens } from '../../src/router/screenChange'

const Form = { template: '<h1>Formulario</h1>' }

const routes: RouteRecordRaw[] = [
  { path: '/', component: { template: '<h1>Inicio</h1><a href="#">Enlace</a>' } },
  {
    path: '/lista',
    meta: { nav: { label: 'Postulaciones', icon: 'applications', order: 0 } },
    component: { template: '<h1>Tus postulaciones</h1>' },
  },
  {
    path: '/ingresar',
    meta: { title: 'Ingresar' },
    component: {
      template: '<h1>Bienvenida</h1><input>',
      mounted() {
        document.querySelector('input')?.focus()
      },
    },
  },
  { path: '/nueva', component: Form },
  { path: '/filtros', component: { template: '<h1 :key="$route.fullPath">Filtros</h1>' } },
  { path: '/editar', component: Form },
  { path: '/sin-titulo', component: { template: '<p>Cargando</p>' } },
]

async function start(path = '/') {
  const router = createRouter({ history: createMemoryHistory(), routes })
  announceScreens(router)
  // As the app does: the first screen arrives with the page already mounted.
  mount({ template: '<RouterView />' }, { attachTo: document.body, global: { plugins: [router] } })
  await router.push(path)
  await flushPromises()
  return router
}

const title = () => document.querySelector('h1')

enableAutoUnmount(afterEach)
beforeEach(() => {
  document.title = 'SwipeZen'
})

describe('el foco', () => {
  it('va al título de la pantalla nueva si nadie lo tiene', async () => {
    const router = await start()
    await router.push('/lista')
    await flushPromises()
    expect(title()?.textContent).toBe('Tus postulaciones')
    expect(document.activeElement).toBe(title())
    // An outline there would look like something to press.
    expect(title()?.style.outlineStyle).toBe('none')
  })

  it('si después la pantalla lo devuelve al título, el contorno se ve', async () => {
    const router = await start()
    await router.push('/lista')
    await flushPromises()
    title()?.blur()
    title()?.focus()
    expect(document.activeElement).toBe(title())
    expect(title()?.style.outlineStyle).toBe('')
  })

  it('en la carga inicial se queda donde está', async () => {
    await start('/lista')
    expect(document.activeElement).toBe(document.body)
  })

  it('no se mueve si solo cambia la consulta', async () => {
    const router = await start('/filtros')
    await router.push('/filtros?orden=fecha')
    await flushPromises()
    expect(document.activeElement).toBe(document.body)
  })

  it('no se le quita a la pantalla que ya lo puso en otra parte', async () => {
    const router = await start()
    await router.push('/ingresar')
    await flushPromises()
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('no se mueve si la misma pantalla solo cambia de dirección, como al crear una oferta', async () => {
    const router = await start('/nueva')
    await router.replace('/editar')
    await flushPromises()
    expect(document.activeElement).toBe(document.body)
  })

  it('una pantalla sin título no da error', async () => {
    const router = await start()
    await router.push('/sin-titulo')
    await flushPromises()
    expect(document.activeElement).toBe(document.body)
  })
})

describe('el título del documento', () => {
  it('sale de meta.title o de la entrada del menú, también en la carga inicial', async () => {
    const router = await start('/ingresar')
    expect(document.title).toBe('Ingresar · SwipeZen')
    await router.push('/lista')
    expect(document.title).toBe('Postulaciones · SwipeZen')
    await router.push('/')
    expect(document.title).toBe('SwipeZen')
  })

  it('no cambia si la navegación no llegó a hacerse', async () => {
    const router = await start('/lista')
    router.beforeEach(() => false)
    await router.push('/ingresar')
    expect(document.title).toBe('Postulaciones · SwipeZen')
  })

  it('todas las pantallas de la app tienen uno', () => {
    const screens = appRoutes.flatMap((route) => [route, ...(route.children ?? [])])
    const untitled = screens.filter(({ name, meta }) => name && !(meta?.title ?? meta?.nav?.label))
    expect(untitled.map(({ name }) => name)).toEqual([])
  })
})
