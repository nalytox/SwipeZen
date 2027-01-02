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

  it('pide las aceptadas de todas las ofertas, con cursor, y se puede cancelar', async () => {
    fetchMock.mockImplementation(async () => Response.json(PAGE))
    const { signal } = new AbortController()

    await expect(api.getAccepted(undefined, signal)).resolves.toEqual(PAGE)
    await api.getAccepted('abc+/=', signal)

    const [first, second] = fetchMock.mock.calls
    expect(String(first![0])).toMatch(/\/api\/v1\/employer\/applications\?status=ACCEPTED$/)
    expect(String(second![0])).toMatch(/\?status=ACCEPTED&cursor=abc%2B%2F%3D$/)
    expect(first![1]?.signal).toBe(signal)
  })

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

    await api.reviewApplication('../../employers/me', 'ACCEPT').catch(() => undefined)

    const [list, detail, review] = fetchMock.mock.calls.map(([url]) => String(url))
    expect(review).toMatch(/\/employer\/applications\/[^/]+\/review$/)
    expect(list).toMatch(/\/employer\/jobs\/[^/]+\/applications\?status=PENDING$/)
    expect(detail).toMatch(/\/employer\/applications\/[^/]+$/)
  })

  it('envía la decisión sobre una postulación', async () => {
    const reviewed = { ...APPLICATION, status: 'REJECTED', decidedAt: '2026-12-28T12:30:00.000Z' }
    fetchMock.mockResolvedValue(Response.json(reviewed))

    await expect(api.reviewApplication(APPLICATION.id, 'REJECT')).resolves.toEqual(reviewed)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url).endsWith(`/api/v1/employer/applications/${APPLICATION.id}/review`)).toBe(
      true,
    )
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({ decision: 'REJECT' })
  })

  it.each([
    [
      'la evaluada',
      () => api.reviewApplication(APPLICATION.id, 'ACCEPT'),
      { ...APPLICATION, status: 'OTRO' },
    ],
    ['la lista', () => api.getApplicants(JOB_ID), { items: [{ id: 'x' }], nextCursor: null }],
    ['la de aceptadas', () => api.getAccepted(), { items: [{ id: 'x' }], nextCursor: null }],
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
