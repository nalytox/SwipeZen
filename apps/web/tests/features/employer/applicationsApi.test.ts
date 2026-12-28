import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../src/api/employer/applications'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

const APPLICATION = SAMPLE_APPLICANTS[0]!
const JOB_ID = APPLICATION.jobOffer.id
const PAGE = { items: [APPLICATION], nextCursor: null }

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('API de postulantes de la empresa', () => {
  it.each([
    [undefined, '?status=PENDING'],
    ['abc+/=', '?status=PENDING&cursor=abc%2B%2F%3D'],
  ])(
    'pide las pendientes de una oferta, con cursor %s, y se puede cancelar',
    async (cursor, query) => {
      fetchMock.mockResolvedValue(Response.json(PAGE))
      const { signal } = new AbortController()

      await expect(api.getApplicants(JOB_ID, cursor, signal)).resolves.toEqual(PAGE)

      const [url, init] = fetchMock.mock.calls[0]!
      expect(String(url).endsWith(`/api/v1/employer/jobs/${JOB_ID}/applications${query}`)).toBe(
        true,
      )
      expect(init?.method).toBe('GET')
      expect(init?.signal).toBe(signal)
    },
  )

  it('pide una postulación y se puede cancelar', async () => {
    fetchMock.mockResolvedValue(Response.json(APPLICATION))
    const { signal } = new AbortController()

    await expect(api.getApplication(APPLICATION.id, signal)).resolves.toEqual(APPLICATION)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url).endsWith(`/api/v1/employer/applications/${APPLICATION.id}`)).toBe(true)
    expect(init?.signal).toBe(signal)
  })

  it('un id mal escrito en la dirección no llega a otra ruta de la API', async () => {
    fetchMock.mockImplementation(async () => Response.json(PAGE))

    await api.getApplicants('../../employers/me')
    await api.getApplication('../../employers/me').catch(() => undefined)

    const [list, detail] = fetchMock.mock.calls.map(([url]) => String(url))
    expect(list).toMatch(/\/employer\/jobs\/[^/]+\/applications\?status=PENDING$/)
    expect(detail).toMatch(/\/employer\/applications\/[^/]+$/)
  })

  it.each([
    ['la lista', () => api.getApplicants(JOB_ID), { items: [{ id: 'x' }], nextCursor: null }],
    ['el detalle', () => api.getApplication(APPLICATION.id), { ...APPLICATION, status: 'OTRO' }],
    [
      'una que trae el teléfono',
      () => api.getApplication(APPLICATION.id),
      { ...APPLICATION, candidate: { ...APPLICATION.candidate, phone: '+56 9 0000 0000' } },
    ],
  ])('si %s no cumple el esquema es un error', async (_name, call, answer) => {
    fetchMock.mockResolvedValue(Response.json(answer))

    await expect(call()).rejects.toMatchObject({ code: 'INTERNAL' })
  })
})
