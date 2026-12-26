import type { JobOfferForEmployer, JobOfferInput } from '@swipzen/shared/employer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../src/api/employer/jobs'

const ID = '2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69'
const INPUT: JobOfferInput = {
  title: 'Analista de datos',
  companyName: 'Panadería Tres Hornos',
  location: 'San Fernando',
  comunaCode: '06301',
  modality: 'HYBRID',
  contractType: 'Indefinido',
  workSchedule: 'Completa',
  experienceLevel: '1 a 3 años',
  educationLevel: null,
  language: null,
  isInclusive: false,
  category: 'Tecnología y datos',
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  summary: 'Vas a ordenar los datos de reservas.',
  sectionExperience: 'Un año con SQL.',
  sectionProfile: 'Explicas lo técnico en simple.',
  sectionResponsibilities: 'Preparar los reportes de cada semana.',
  sectionBenefits: null,
}
const JOB: JobOfferForEmployer = {
  ...INPUT,
  id: ID,
  companyName: 'Panadería Tres Hornos',
  imageFileId: null,
  status: 'DRAFT',
  publishedAt: null,
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('API de las ofertas de la empresa', () => {
  it.each([
    ['POST', '', () => api.createJob(INPUT), JOB, INPUT],
    ['GET', `/${ID}`, () => api.getJob(ID), JOB, undefined],
    ['PUT', `/${ID}`, () => api.updateJob(ID, INPUT), JOB, INPUT],
    [
      'PATCH',
      `/${ID}/status`,
      () => api.changeJobStatus(ID, 'ACTIVE'),
      { ...JOB, status: 'ACTIVE', publishedAt: '2026-12-26T15:04:05.000Z' },
      { status: 'ACTIVE' },
    ],
    ['DELETE', `/${ID}`, () => api.deleteJob(ID), undefined, undefined],
  ])('%s /employer/jobs%s', async (method, path, call, answer, body) => {
    fetchMock.mockResolvedValue(
      answer ? Response.json(answer) : new Response(null, { status: 204 }),
    )

    await expect(call()).resolves.toEqual(answer)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toMatch(new RegExp(`/api/v1/employer/jobs${path}$`))
    expect(init?.method).toBe(method)
    expect(init?.body).toBe(body && JSON.stringify(body))
  })

  it('un id mal escrito en la dirección no llega a otra ruta de la API', async () => {
    fetchMock.mockResolvedValue(Response.json(JOB))

    await api.getJob('../../employers/me')

    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/employer\/jobs\/[^/]+$/)
  })
})
