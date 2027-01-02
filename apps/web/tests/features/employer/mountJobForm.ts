import type { JobOfferForEmployer } from '@swipzen/shared/employer'
import { DOMWrapper, flushPromises } from '@vue/test-utils'
import { mountEmployer } from './mountEmployer'

// What is written in the form, as the API gets it and gives it back.
export const CONTENT = {
  title: 'Analista de datos',
  companyName: 'Panadería Tres Hornos',
  location: 'San Fernando',
  comunaCode: '06301',
  modality: 'HYBRID',
  contractType: 'Plazo fijo',
  workSchedule: 'Completa',
  experienceLevel: '1 a 3 años',
  educationLevel: 'Técnicos',
  language: 'Inglés',
  isInclusive: true,
  category: 'Tecnología y datos',
  salaryMin: 1_200_000,
  salaryMax: 1_500_000,
  salaryCurrency: 'CLP',
  summary: 'Vas a ordenar los datos de reservas.',
  sectionExperience: 'Un año con SQL.\nSe valora Python.',
  sectionProfile: 'Explicas lo técnico en simple.',
  sectionResponsibilities: 'Preparar los reportes de cada semana.',
  sectionBenefits: 'Horario flexible.',
} as const

export const JOB: JobOfferForEmployer = {
  ...CONTENT,
  id: '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69',
  imageFileId: null,
  status: 'DRAFT',
  publishedAt: null,
  questions: [],
  areQuestionsLocked: false,
}

export const NEW_PATH = '/empresa/ofertas/nueva'
export const EDIT_PATH = `/empresa/ofertas/${JOB.id}/editar`

// A browser drops the focus of what gets disabled or inert, and jsdom does not.
new MutationObserver(() => {
  const active = document.activeElement
  if (active instanceof HTMLElement && active.matches(':disabled, [inert] *')) active.blur()
}).observe(document, { subtree: true, attributeFilter: ['disabled', 'inert'] })

export async function mountJobForm(path: string) {
  // From the panel, as a person does, so that going back has somewhere to go.
  const { wrapper, router } = await mountEmployer('/empresa')
  await router.push(path)
  await flushPromises()

  const main = wrapper.get('main')
  // AppModal teleports to the body, out of the wrapper.
  const body = new DOMWrapper(document.body)
  const dialog = () => body.find('[role="dialog"]')
  const scope = () => (dialog().exists() ? dialog() : main)
  const button = (text: string) =>
    scope()
      .findAll('button')
      .find((item) => item.text() === text)
  const field = (label: string) => {
    const found = main.findAll('label').find((item) => item.text() === label)
    if (!found) throw new Error(`No hay un campo «${label}»`)
    const id = found.attributes('for')
    return id ? main.get<HTMLInputElement>(`[id="${id}"]`) : found.get<HTMLInputElement>('input')
  }

  return {
    main,
    menu: wrapper.get('nav'),
    router,
    dialog,
    button,
    field,
    path: () => router.currentRoute.value.path,
    click: async (text: string) => {
      const found = button(text)
      if (!found) throw new Error(`No hay un botón «${text}»`)
      // As a browser does, so that closing a modal can give the focus back.
      found.element.focus()
      await found.trigger('click')
      await flushPromises()
    },
    fill: async (values: Record<string, string>) => {
      for (const [label, value] of Object.entries(values)) await field(label).setValue(value)
    },
    buttons: () =>
      scope()
        .findAll('button')
        .map((item) => item.text()),
    options: (label: string) =>
      field(label)
        .findAll('option:not([disabled])')
        .map((option) => option.text()),
    // What a screen reader reads after the name of the field: first its error, then its hint.
    description: (label: string) =>
      field(label)
        .attributes('aria-describedby')
        ?.split(' ')
        .map((id) => main.get(`[id="${id}"]`).text())
        .join(' '),
    // What the line under the title says.
    status: () => main.find('header p').exists() && main.get('header p').text(),
    alert: () =>
      scope().find('[role="alert"]').exists() ? scope().get('[role="alert"]').text() : null,
  }
}
