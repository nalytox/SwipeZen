import type { CandidateProfile } from '@swipzen/shared/candidate'
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { routes } from '../../../src/router'
import { useAuthStore } from '../../../src/stores/auth'

export const PROFILE: CandidateProfile = {
  id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
  firstName: 'Rocío',
  lastName: 'Paredes',
  phone: '+56 9 0000 0000',
  city: 'San Fernando',
  region: "O'Higgins",
  country: 'Chile',
  comunaCode: '06301',
  profession: 'Técnica en refrigeración',
  areaOfInterest: 'Operaciones y producción',
  skills: ['Soldadura', 'Lectura de planos'],
  bio: 'Reparo cámaras de frío desde 2019.',
  photoFileId: null,
  experiences: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      company: 'Frigorífico Sur',
      position: 'Jefa de mantención',
      startDate: '2023-01-01',
      endDate: null,
      description: 'Turnos y repuestos.',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      company: 'Hielos Andes',
      position: 'Ayudante técnica',
      startDate: '2019-03-01',
      endDate: '2022-12-31',
      description: null,
    },
  ],
  educations: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      institution: 'Liceo Industrial',
      degree: 'Técnica de nivel medio',
      field: 'Refrigeración',
      startDate: '2015-03-01',
      endDate: '2018-12-01',
    },
  ],
}

export const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
export const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')

// The API answered, so it is certain that it did not save.
export const REFUSED = new ApiRequestError(429, 'RATE_LIMITED', 'Demasiados intentos.')

export async function mountProfile(path = '/candidato/perfil') {
  const pinia = createPinia()
  setActivePinia(pinia)
  // As a login does: what another test left running belongs to another session.
  startNewSession()
  useAuthStore().user = {
    id: '9d3f7a10-52c4-4e8b-a6f1-0b2c4d6e8f13',
    email: 'rocio@example.com',
    role: 'CANDIDATE',
  }
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  const wrapper = mount(RouterView, {
    attachTo: document.body,
    global: { plugins: [router, pinia] },
  })
  await flushPromises()

  const main = wrapper.get('main')
  // AppModal teleports to the body, out of the wrapper.
  const body = new DOMWrapper(document.body)
  const dialog = () => body.find('[role="dialog"]')
  const scope = () => (dialog().exists() ? dialog() : main)
  // By accessible name: the buttons of each item say in it which one they act on.
  const button = (name: string) =>
    scope()
      .findAll('button')
      .find((item) => (item.attributes('aria-label') ?? item.text()) === name)
  const click = async (name: string) => {
    const found = button(name)
    if (!found) throw new Error(`No hay un botón «${name}»`)
    // As a browser does, so that closing a modal can give the focus back.
    found.element.focus()
    await found.trigger('click')
    await flushPromises()
  }
  const field = (label: string) => {
    const id = scope()
      .findAll('label')
      .find((item) => item.text() === label)
      ?.attributes('for')
    if (!id) throw new Error(`No hay un campo «${label}»`)
    return scope().get<HTMLInputElement>(`[id="${id}"]`)
  }
  return {
    main,
    router,
    leave: () => wrapper.unmount(),
    dialog,
    button,
    click,
    field,
    // What a screen reader reads after the name of the field: first its error, then its hint.
    description: (label: string) =>
      (field(label).attributes('aria-describedby') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((id) => scope().get(`[id="${id}"]`).text())
        .join(' '),
    value: (label: string) =>
      main
        .findAll('dt')
        .find((dt) => dt.text() === label)
        ?.element.parentElement?.querySelector('dd')
        ?.textContent?.trim(),
    submit: async () => {
      await scope().get('form').trigger('submit')
      await flushPromises()
    },
  }
}
