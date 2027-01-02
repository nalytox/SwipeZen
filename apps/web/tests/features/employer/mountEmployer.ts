import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { employerRoutes } from '../../../src/router/routes.employer'

// jsdom does not scroll.
Element.prototype.scrollIntoView ??= () => {}

// With reduced motion, so the deck changes card at once.
export function stubScreen({ desktop = false } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') || desktop,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  // jsdom does not scroll.
  vi.stubGlobal('scrollTo', vi.fn())
}

// Mounts the whole employer area, so route params and the layout work as in the app.
export async function mountEmployer(path: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({ history: createMemoryHistory(), routes: employerRoutes })
  await router.push(path)
  const wrapper = mount(RouterView, {
    attachTo: document.body,
    global: { plugins: [router, pinia] },
  })
  await flushPromises()
  return { wrapper, router }
}
