import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../../src/api/employer/jobs'
import { CONTENT, JOB } from './mountJobForm'

const { id: ID } = JOB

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
    ['POST', '', () => api.createJob(CONTENT), JOB, CONTENT],
    ['GET', `/${ID}`, () => api.getJob(ID), JOB, undefined],
    ['PUT', `/${ID}`, () => api.updateJob(ID, CONTENT), JOB, CONTENT],
    [
      'PATCH',
      `/${ID}/status`,
      () => api.changeJobStatus(ID, 'ACTIVE'),
      { ...JOB, status: 'ACTIVE', publishedAt: '2026-12-26T15:04:05.000Z' },
      { status: 'ACTIVE' },
    ],
    [
      'PUT',
      `/${ID}/questions`,
      () => api.replaceQuestions(ID, { questions: [{ text: '¿Sabes SQL?', isRequired: false }] }),
      JOB,
      { questions: [{ text: '¿Sabes SQL?', isRequired: false }] },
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

  it('GET /employer/jobs trae el panel y se puede cancelar', async () => {
    const summary = {
      id: ID,
      title: 'Bodeguera o bodeguero',
      status: 'ACTIVE',
      counts: { PENDING: 1, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 2 },
    }
    fetchMock.mockResolvedValue(Response.json([summary]))
    const { signal } = new AbortController()

    await expect(api.getJobs(signal)).resolves.toEqual([summary])

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toMatch(/\/api\/v1\/employer\/jobs$/)
    expect(init?.method).toBe('GET')
    expect(init?.signal).toBe(signal)
  })

  it('un panel que no cumple el esquema es un error', async () => {
    fetchMock.mockResolvedValue(
      Response.json([{ id: ID, title: 'Bodeguera', status: 'ACTIVE', counts: { PENDING: 1 } }]),
    )

    await expect(api.getJobs()).rejects.toThrow()
  })

  it('un id mal escrito en la dirección no llega a otra ruta de la API', async () => {
    fetchMock.mockResolvedValue(Response.json(JOB))

    await api.getJob('../../employers/me')

    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/employer\/jobs\/[^/]+$/)
  })
})
