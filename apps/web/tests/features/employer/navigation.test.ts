import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getApplicants, getApplication } from '../../../src/api/employer/applications'
import { getJobs } from '../../../src/api/employer/jobs'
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('menú de la empresa', () => {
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
