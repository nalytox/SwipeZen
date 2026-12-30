import { MatchDetailSchema } from '@swipzen/shared/common'
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getApplicants, getApplication } from '../../../src/api/employer/applications'
import { getJobs } from '../../../src/api/employer/jobs'
import { SAMPLE_MATCHES } from '../../../src/features/employer/sample'
import { mountEmployer } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/employer/applications')
vi.mock('../../../src/api/employer/jobs')

const application = SAMPLE_APPLICANTS[0]!

beforeEach(() => {
  // Reduced motion: the deck changes card at once.
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  // Half a second between clicks: one that comes sooner does not count.
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 500))
  vi.mocked(getJobs).mockResolvedValue([])
  vi.mocked(getApplicants).mockResolvedValue({ items: [], nextCursor: null })
  vi.mocked(getApplication).mockResolvedValue(application)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const toast of toasts.value) dismiss(toast.id)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('datos de ejemplo de la empresa', () => {
  it('cumplen los esquemas compartidos', () => {
    for (const match of SAMPLE_MATCHES) {
      expect(MatchDetailSchema.safeParse(match).error).toBeUndefined()
    }
  })
})

describe('pantallas de la empresa', () => {
  it('Matches muestra su título y el aviso de datos de ejemplo', async () => {
    const { wrapper } = await mountEmployer('/empresa/matches')

    expect(wrapper.findAll('h1').map((h) => h.text())).toEqual(['Matches'])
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
    [`/empresa/ofertas/${application.jobOffer.id}/postulantes`, 'true'],
    [`/empresa/postulaciones/${application.id}`, 'true'],
  ])('en %s el menú tiene encendida "Ofertas"', async (path, current) => {
    const { wrapper } = await mountEmployer(path)

    const lit = wrapper.get('nav').findAll('[aria-current]')
    expect(lit.map((a) => [a.text(), a.attributes('aria-current')])).toEqual([['Ofertas', current]])
  })
})

describe('contacto del candidato', () => {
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
