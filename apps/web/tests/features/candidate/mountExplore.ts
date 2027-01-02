import {
  JobOfferCardSchema,
  type JobOfferCard,
  type JobOfferPublic,
  type MatchDetail,
} from '@swipzen/shared/common'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import { createRouter, createWebHistory, RouterView, type RouterHistory } from 'vue-router'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { routes } from '../../../src/router'
import { useAuthStore } from '../../../src/stores/auth'
import { SAMPLE_OFFERS } from './sampleOffers'

// Under each fixture, for the fields that these screens do not use.
const SAMPLE = SAMPLE_OFFERS[0]!
const SAMPLE_CARD = JobOfferCardSchema.parse(SAMPLE)

export function offerCard(number: number, changes: Partial<JobOfferCard> = {}): JobOfferCard {
  return {
    ...SAMPLE_CARD,
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    title: `Cargo ${number}`,
    companyName: 'Nube Canela Software',
    logoFileId: null,
    companyImageFileId: null,
    companyImageShape: null,
    imageFileId: null,
    location: 'Rancagua',
    modality: 'HYBRID',
    contractType: 'Indefinido',
    category: 'Tecnología y datos',
    salaryMin: 1_200_000,
    salaryMax: null,
    salaryCurrency: 'CLP',
    summary: `Resumen ${number}`,
    publishedAt: '2026-12-24T15:04:05.000Z',
    ...changes,
  }
}

export function publicOffer(number: number, changes: Partial<JobOfferPublic> = {}): JobOfferPublic {
  return {
    ...SAMPLE,
    ...offerCard(number),
    sectionResponsibilities: `Funciones ${number}`,
    sectionExperience: 'Un año con SQL.',
    sectionProfile: 'Explicas lo técnico en simple.',
    sectionBenefits: 'Viernes corto.',
    employer: {
      ...SAMPLE.employer,
      id: '7a9d2c1b-3e4f-4a5b-8c6d-0e1f2a3b4c5d',
      companyName: 'Nube Canela Software',
      description: 'Hacemos reservas en línea.',
      city: 'Rancagua',
      country: 'Chile',
      website: null,
      logoFileId: null,
    },
    questions: [
      {
        id: 'c3b2a190-4d5e-4f60-9a7b-8c9d0e1f2a3b',
        text: '¿Tienes experiencia con SQL?',
        position: 1,
        isRequired: true,
      },
    ],
    ...changes,
  }
}

export const matchDetail = (number: number): MatchDetail => ({
  id: `00000000-0000-4000-a000-${String(number).padStart(12, '0')}`,
  createdAt: '2026-12-28T12:00:00.000Z',
  applicationId: `00000000-0000-4000-b000-${String(number).padStart(12, '0')}`,
  jobOffer: { id: offerCard(number).id, title: `Cargo ${number}` },
  counterpart: { name: `Empresa ${number}`, avatarFileId: null },
  counterpartContact: { email: `empresa${number}@example.com`, phone: '+56 9 1234 5678' },
})

export const page = (items: JobOfferCard[], nextCursor: string | null = null) => ({
  items,
  nextCursor,
})

export const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
export const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
export const ALREADY_SWIPED = new ApiRequestError(409, 'ALREADY_SWIPED', 'Ya respondiste.')
export const JOB_NOT_OPEN = new ApiRequestError(409, 'JOB_NOT_OPEN', 'Ya no está disponible.')
export const PROFILE_INCOMPLETE = new ApiRequestError(422, 'PROFILE_INCOMPLETE', 'Completa.')

// Without animation, so a decided card leaves at once.
export function stubScreen({ desktop = false, short = false } = {}) {
  // Half a second between clicks: one that comes sooner does not count.
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 500))
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-height')
      ? !short
      : query.includes('prefers-reduced-motion') || desktop,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

export const USER_ID = '9d3f7a10-52c4-4e8b-a6f1-0b2c4d6e8f13'

let history: RouterHistory | undefined

// With the history of the browser, because the one in memory drops what is ahead on every replace.
export async function mountExplore(
  path = '/candidato',
  { before, userId = USER_ID }: { before?: string; userId?: string } = {},
) {
  history?.destroy()
  window.history.replaceState(null, '', '/')
  history = createWebHistory()
  startNewSession()
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { id: userId, email: 'rocio@example.com', role: 'CANDIDATE' }
  const router = createRouter({ history, routes })
  if (before) await router.push(before)
  await router.push(path)
  const wrapper = mount(RouterView, {
    attachTo: document.body,
    global: { plugins: [router, pinia] },
  })
  await flushPromises()

  const main = wrapper.get('main')
  const find = (selector: string, name: string) =>
    main
      .findAll<HTMLElement>(selector)
      .find((item) => (item.attributes('aria-label') ?? item.text()) === name)
  const get = (selector: string, name: string) => {
    const found = find(selector, name)
    if (!found) throw new Error(`No hay «${name}» en ${selector}`)
    return found
  }
  const press = async (selector: string, name: string) => {
    const found = get(selector, name)
    // As a browser does, to follow where the focus goes.
    found.element.focus()
    await found.trigger('click')
    await flushPromises()
  }

  const field = (label: string) => {
    const id = get('label', label).attributes('for')
    return main.get<HTMLInputElement>(`[id="${id}"]`)
  }

  return {
    wrapper,
    router,
    main,
    button: (name: string) => find('button', name),
    link: (name: string) => find('a', name),
    click: (name: string) => press('button', name),
    follow: (name: string) => press('a', name),
    titles: () => main.findAll('h1').map((h1) => h1.text()),
    topCard: () => main.find('[data-swipe-card]'),
    field,
    // Without the change event, which setValue adds and a browser sends only on leaving the field.
    type: async (label: string, text: string) => {
      const input = field(label)
      input.element.value = text
      await input.trigger('input')
    },
    // The browser answers later, and what a guard sends elsewhere takes one more step.
    go: async (delta: number) => {
      const settled = new Promise<void>((resolve) => {
        const stop = router.afterEach(() => {
          stop()
          resolve()
        })
      })
      router.go(delta)
      await settled
      await flushPromises()
    },
  }
}
