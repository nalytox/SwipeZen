import type { ApplicationInput } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  apply,
  getApplications,
  withdrawApplication,
} from '../../../src/api/candidate/applications'
import { offerCard } from './mountExplore'

const fetchMock = vi.fn<typeof fetch>()

const INPUT: ApplicationInput = {
  jobOfferId: offerCard(1).id,
  answers: [{ questionId: 'c3b2a190-4d5e-4f60-9a7b-8c9d0e1f2a3b', answer: false }],
  coverLetter: null,
}
const APPLICATION: ApplicationForCandidate = {
  id: '5d19b1f7-12c5-4533-83cf-9508df22dec9',
  status: 'PENDING',
  submittedAt: '2026-12-27T12:00:00.000Z',
  decidedAt: null,
  jobOffer: offerCard(1),
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock))

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

it('envía la postulación y devuelve la que quedó', async () => {
  fetchMock.mockResolvedValue(Response.json(APPLICATION, { status: 201 }))

  await expect(apply(INPUT)).resolves.toEqual(APPLICATION)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(new URL(String(url)).pathname).toBe('/api/v1/applications')
  expect(init?.method).toBe('POST')
  expect(JSON.parse(String(init?.body))).toEqual(INPUT)
})

it('rechaza con el código del error', async () => {
  const error = { code: 'APPLICATION_DUPLICATE', message: 'Ya postulaste a esta oferta.' }
  fetchMock.mockResolvedValue(Response.json({ error }, { status: 409 }))

  await expect(apply(INPUT)).rejects.toMatchObject(error)
})

it('pide las postulaciones propias y se puede cancelar', async () => {
  fetchMock.mockResolvedValue(Response.json([APPLICATION]))
  const { signal } = new AbortController()

  await expect(getApplications(signal)).resolves.toEqual([APPLICATION])
  const [url, init] = fetchMock.mock.calls[0]!
  expect(new URL(String(url)).pathname).toBe('/api/v1/applications/mine')
  expect(init?.method).toBe('GET')
  expect(init?.signal).toBe(signal)
})

it('retira una postulación y devuelve cómo quedó', async () => {
  const withdrawn = { ...APPLICATION, status: 'WITHDRAWN' }
  fetchMock.mockResolvedValue(Response.json(withdrawn))

  await expect(withdrawApplication(APPLICATION.id)).resolves.toEqual(withdrawn)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(new URL(String(url)).pathname).toBe(`/api/v1/applications/${APPLICATION.id}/withdraw`)
  expect(init?.method).toBe('POST')
})
