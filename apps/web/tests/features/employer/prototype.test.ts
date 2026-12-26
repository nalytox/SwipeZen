import {
  APPLICATION_STATUSES,
  ApplicationForEmployerSchema,
  EmployerPublicSchema,
  JobStatusSchema,
  MatchDetailSchema,
} from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToast } from '../../../src/composables/useToast'
import { describeJob } from '../../../src/features/employer/format'
import {
  SAMPLE_APPLICANTS,
  SAMPLE_COMPANY,
  SAMPLE_JOBS,
  SAMPLE_MATCHES,
} from '../../../src/features/employer/sample'
import { mountEmployer } from './mountEmployer'

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

const pendingApplicants = SAMPLE_APPLICANTS.filter((a) => a.status === 'PENDING')
const firstPending = pendingApplicants[0]!
const jobWithPending = firstPending.jobOffer
const applicantsPath = `/empresa/ofertas/${jobWithPending.id}/postulantes`

function fullName(application: (typeof SAMPLE_APPLICANTS)[number]) {
  return `${application.candidate.firstName} ${application.candidate.lastName}`
}

type Wrapper = Awaited<ReturnType<typeof mountEmployer>>['wrapper']

const { toasts, dismiss } = useToast()

beforeEach(() => {
  // Reduced motion: the deck changes card at once.
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const toast of toasts.value) dismiss(toast.id)
  vi.unstubAllGlobals()
})

describe('datos de ejemplo de la empresa', () => {
  it('cumplen los esquemas compartidos', () => {
    for (const application of SAMPLE_APPLICANTS) {
      expect(ApplicationForEmployerSchema.safeParse(application).error).toBeUndefined()
    }
    for (const match of SAMPLE_MATCHES) {
      expect(MatchDetailSchema.safeParse(match).error).toBeUndefined()
    }
    for (const job of SAMPLE_JOBS) {
      expect(JobStatusSchema.safeParse(job.status).success).toBe(true)
    }
    const { contactEmail, phone, ...publicProfile } = SAMPLE_COMPANY
    expect(EmployerPublicSchema.safeParse(publicProfile).error).toBeUndefined()
    expect(contactEmail).toMatch(/@example\.com$/)
    expect(phone).toBeTruthy()
  })

  it('son coherentes entre ofertas, postulantes y Matches', () => {
    for (const job of SAMPLE_JOBS) {
      const applications = SAMPLE_APPLICANTS.filter((a) => a.jobOffer.id === job.id)
      for (const status of APPLICATION_STATUSES) {
        expect(job.counts[status]).toBe(applications.filter((a) => a.status === status).length)
      }
    }
    const matched = SAMPLE_APPLICANTS.filter((a) => a.status === 'MATCH')
    expect(SAMPLE_MATCHES.map((m) => [m.counterpart.name, m.jobOffer.id])).toEqual(
      matched.map((a) => [fullName(a), a.jobOffer.id]),
    )
  })
})

describe('pantallas de la empresa', () => {
  it.each([
    ['/empresa', 'Ofertas'],
    [applicantsPath, 'Postulantes'],
    [`/empresa/postulaciones/${firstPending.id}`, fullName(firstPending)],
    ['/empresa/matches', 'Matches'],
  ])('%s muestra su título y el aviso de datos de ejemplo', async (path, title) => {
    const { wrapper } = await mountEmployer(path)

    expect(wrapper.findAll('h1').map((h) => h.text())).toEqual([title])
    expect(wrapper.get('[role="note"]').text()).toContain('Datos de ejemplo')
  })

  it('el menú muestra Ofertas, Matches y Perfil', async () => {
    const { wrapper } = await mountEmployer('/empresa')

    expect(
      wrapper
        .get('nav')
        .findAll('a')
        .map((a) => a.text()),
    ).toEqual(['Ofertas', 'Matches', 'Perfil'])
  })

  it.each([
    ['/empresa', 'page'],
    [applicantsPath, 'true'],
    [`/empresa/postulaciones/${firstPending.id}`, 'true'],
  ])('en %s el menú tiene encendida "Ofertas"', async (path, current) => {
    const { wrapper } = await mountEmployer(path)

    const lit = wrapper.get('nav').findAll('[aria-current]')
    expect(lit.map((a) => [a.text(), a.attributes('aria-current')])).toEqual([['Ofertas', current]])
  })

  it.each([`/empresa/ofertas/${UNKNOWN_ID}/postulantes`, `/empresa/postulaciones/${UNKNOWN_ID}`])(
    '%s muestra el estado vacío con un enlace para volver',
    async (path) => {
      const { wrapper } = await mountEmployer(path)

      expect(wrapper.get('main h2').text()).toContain('No encontramos')
      expect(wrapper.get('main a').attributes('href')).toBe('/empresa')
    },
  )
})

describe('panel de ofertas', () => {
  it('separa las que tienen postulantes por revisar y resume todas en una frase', async () => {
    const { wrapper } = await mountEmployer('/empresa')

    const cards = wrapper.findAll('main li')
    expect(cards).toHaveLength(SAMPLE_JOBS.length)
    for (const job of SAMPLE_JOBS) {
      const card = cards.find((item) => item.text().includes(job.title))!
      expect(card.text()).toContain(describeJob(job))
      expect(card.get('a').attributes('href')).toBe(`/empresa/ofertas/${job.id}/postulantes`)

      const { PENDING } = job.counts
      if (PENDING > 0) expect(card.text()).toContain(`${PENDING} por revisar`)
      else expect(card.get('h2 a').text()).toBe(job.title)
    }
    expect(wrapper.find('main a[href="/empresa/ofertas/nueva"]').exists()).toBe(true)
  })
})

describe('mazo de postulantes', () => {
  it('muestra solo las pendientes de la oferta y avanza con los botones', async () => {
    const { wrapper } = await mountEmployer(applicantsPath)

    const ofThisJob = pendingApplicants.filter((a) => a.jobOffer.id === jobWithPending.id)
    for (const [index, application] of ofThisJob.entries()) {
      const card = wrapper.get('[data-swipe-card]')
      const { profession, bio, skills, city, country } = application.candidate
      expect(card.text()).toContain(fullName(application))
      for (const text of [profession, bio, skills.join(', '), `${city}, ${country}`]) {
        if (text) expect(card.text()).toContain(text)
      }
      expect(card.get('a').attributes('href')).toBe(`/empresa/postulaciones/${application.id}`)
      const action = index % 2 === 0 ? 'Aceptar' : 'Rechazar'
      await wrapper
        .findAll('button')
        .find((button) => button.text() === action)!
        .trigger('click')
      await flushPromises()
    }

    expect(wrapper.find('[data-swipe-card]').exists()).toBe(false)
    expect(wrapper.get('main h2').text()).toBe('No quedan postulantes por revisar')
  })
})

describe('contacto del candidato', () => {
  it('no aparece en el mazo ni en el detalle', async () => {
    const paths = [
      applicantsPath,
      ...SAMPLE_APPLICANTS.map((application) => `/empresa/postulaciones/${application.id}`),
    ]
    const contacts = SAMPLE_MATCHES.flatMap((m) => Object.values(m.counterpartContact))
    for (const path of paths) {
      const { wrapper } = await mountEmployer(path)
      expect(wrapper.find('a[href^="mailto:"], a[href^="tel:"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('@')
      for (const contact of contacts) if (contact) expect(wrapper.text()).not.toContain(contact)
      wrapper.unmount()
    }
  })

  it('aparece en Matches, sin fila para el dato que falta', async () => {
    const { wrapper } = await mountEmployer('/empresa/matches')

    const cards = wrapper.findAll('main li')
    expect(cards).toHaveLength(SAMPLE_MATCHES.length)
    expect(SAMPLE_MATCHES.some((m) => m.counterpartContact.phone === null)).toBe(true)
    for (const [index, { counterpartContact }] of SAMPLE_MATCHES.entries()) {
      const hrefs = cards[index]!.findAll('a').map((a) => a.attributes('href'))
      const { email, phone } = counterpartContact
      expect(hrefs).toEqual([
        ...(email ? [`mailto:${email}`] : []),
        ...(phone ? [`tel:${phone.replaceAll(' ', '')}`] : []),
      ])
    }
  })
})

describe('detalle de postulación', () => {
  const button = (wrapper: Wrapper, text: string) =>
    wrapper.findAll('main button').find((item) => item.text() === text)

  it('muestra perfil, respuestas y carta, y avisa que el CV llega después', async () => {
    const { wrapper } = await mountEmployer(`/empresa/postulaciones/${firstPending.id}`)

    const text = wrapper.get('main').text()
    expect(text).toContain(fullName(firstPending))
    expect(text).toContain(firstPending.jobOffer.title)
    expect(text).toContain(firstPending.coverLetter)
    expect(text).toContain(firstPending.candidate.experiences[0]!.position)
    expect(text).toContain(firstPending.candidate.educations[0]!.degree)
    for (const { questionText } of firstPending.answers) expect(text).toContain(questionText)
    expect(wrapper.get('main a').attributes('href')).toBe(applicantsPath)

    await button(wrapper, 'Ver su CV')!.trigger('click')
    expect(toasts.value.map((t) => t.message)).toEqual(['Disponible pronto'])
  })

  it.each(['Rechazar', 'Aceptar'])('una pendiente se puede %s', async (action) => {
    const { wrapper } = await mountEmployer(`/empresa/postulaciones/${firstPending.id}`)

    await button(wrapper, action)!.trigger('click')

    expect(toasts.value.map((t) => t.message)).toEqual(['Disponible pronto'])
  })

  it.each([
    ['ACCEPTED', (name: string) => `Falta que ${name} confirme`],
    ['MATCH', (name: string) => `Hiciste Match con ${name}`],
    ['REJECTED', () => 'Rechazaste esta postulación'],
    ['WITHDRAWN', (name: string) => `${name} se retiró`],
  ] as const)('con estado %s ya no se decide: dice en qué va', async (status, phrase) => {
    const application = SAMPLE_APPLICANTS.find((a) => a.status === status)!
    const { wrapper } = await mountEmployer(`/empresa/postulaciones/${application.id}`)

    expect(wrapper.get('main').text()).toContain(phrase(fullName(application)))
    expect(button(wrapper, 'Rechazar')).toBeUndefined()
    expect(button(wrapper, 'Aceptar')).toBeUndefined()
  })

  it.each(APPLICATION_STATUSES)(
    'con estado %s ofrece el CV solo si D-008 lo permite',
    async (s) => {
      const application = SAMPLE_APPLICANTS.find((a) => a.status === s)!
      const { wrapper } = await mountEmployer(`/empresa/postulaciones/${application.id}`)

      const visible = s !== 'REJECTED' && s !== 'WITHDRAWN'
      expect(button(wrapper, 'Ver su CV') !== undefined).toBe(visible)
    },
  )
})
