import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  countFeed,
  discardPending,
  getFeed,
  getOffer,
  getPending,
  swipeOffer,
} from '../../../src/api/candidate/feed'
import { offerCard, page, publicOffer } from './mountExplore'

const fetchMock = vi.fn<typeof fetch>()
const OFFER = publicOffer(1)

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const sentUrl = () => new URL(String(fetchMock.mock.calls[0]![0]))

describe('API de explorar', () => {
  it('pide la primera página sin nada en la query si no hay filtros', async () => {
    const answer = page([offerCard(1)], 'cursor-1')
    fetchMock.mockResolvedValue(Response.json(answer))

    await expect(getFeed({})).resolves.toEqual(answer)
    expect(sentUrl().pathname).toBe('/api/v1/feed/jobs')
    expect(sentUrl().search).toBe('')
  })

  it('manda los filtros en uso, las modalidades repetidas y el cursor', async () => {
    fetchMock.mockResolvedValue(Response.json(page([])))

    await getFeed(
      {
        modality: ['HYBRID', 'REMOTE'],
        category: 'Tecnología y datos',
        salaryFrom: 1_000_000,
        salaryCurrency: 'CLP',
        withSalary: true,
        publishedAfter: '2026-12-24T03:00:00.000Z',
        distanceKm: 25,
        comunaCode: '06101',
        inclusive: true,
      },
      'a+b/=',
    )

    expect([...sentUrl().searchParams]).toEqual([
      ['modality', 'HYBRID'],
      ['modality', 'REMOTE'],
      ['category', 'Tecnología y datos'],
      ['salaryFrom', '1000000'],
      ['salaryCurrency', 'CLP'],
      ['withSalary', 'true'],
      ['publishedAfter', '2026-12-24T03:00:00.000Z'],
      ['distanceKm', '25'],
      ['comunaCode', '06101'],
      ['inclusive', 'true'],
      ['cursor', 'a+b/='],
    ])
  })

  it('cuenta las ofertas con los mismos filtros', async () => {
    fetchMock.mockResolvedValue(Response.json({ count: 12 }))

    await expect(countFeed({ category: 'Salud' })).resolves.toBe(12)
    expect(sentUrl().pathname).toBe('/api/v1/feed/jobs/count')
    expect(sentUrl().search).toBe('?category=Salud')
  })

  it('pide una oferta y deja cancelar', async () => {
    fetchMock.mockResolvedValue(Response.json(OFFER))
    const { signal } = new AbortController()

    await expect(getOffer(OFFER.id, signal)).resolves.toEqual(OFFER)
    expect(sentUrl().pathname).toBe(`/api/v1/jobs/${OFFER.id}`)
    expect(fetchMock.mock.calls[0]![1]?.signal).toBe(signal)
  })

  it('un id con una barra no cambia de endpoint', async () => {
    fetchMock.mockResolvedValue(Response.json(OFFER))

    await getOffer('../feed/jobs')
    expect(sentUrl().pathname).toBe('/api/v1/jobs/..%2Ffeed%2Fjobs')
  })

  it('manda la decisión', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(swipeOffer(OFFER.id, 'RIGHT')).resolves.toBeUndefined()
    expect(sentUrl().pathname).toBe(`/api/v1/feed/jobs/${OFFER.id}/swipe`)
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      method: 'POST',
      body: '{"direction":"RIGHT"}',
    })
  })

  it('pide las ofertas por completar y deja cancelar', async () => {
    const answer = [{ offer: offerCard(1), isOpen: false }]
    fetchMock.mockResolvedValue(Response.json(answer))
    const { signal } = new AbortController()

    await expect(getPending(signal)).resolves.toEqual(answer)
    expect(sentUrl().pathname).toBe('/api/v1/feed/pending')
    expect(fetchMock.mock.calls[0]![1]?.signal).toBe(signal)
  })

  it('descarta una por completar', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(discardPending(OFFER.id)).resolves.toBeUndefined()
    expect(sentUrl().pathname).toBe(`/api/v1/feed/pending/${OFFER.id}/discard`)
    expect(fetchMock.mock.calls[0]![1]?.method).toBe('POST')
  })
})
