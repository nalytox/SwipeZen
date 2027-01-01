import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { confirmMatch, getMatch, getMatches } from '../../../src/api/candidate/matches'
import { matchDetail } from './mountExplore'

const fetchMock = vi.fn<typeof fetch>()
const MATCH = matchDetail(1)

beforeEach(() => vi.stubGlobal('fetch', fetchMock))

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

it('confirma el Match de una postulación y lo devuelve', async () => {
  fetchMock.mockResolvedValue(Response.json(MATCH, { status: 201 }))
  const applicationId = '5d19b1f7-12c5-4533-83cf-9508df22dec9'

  await expect(confirmMatch(applicationId)).resolves.toEqual(MATCH)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(new URL(String(url)).pathname).toBe('/api/v1/matches')
  expect(init?.method).toBe('POST')
  expect(JSON.parse(String(init?.body))).toEqual({ applicationId })
})

it('rechaza con el código del error', async () => {
  const error = { code: 'INVALID_TRANSITION', message: 'Ya no se puede.' }
  fetchMock.mockResolvedValue(Response.json({ error }, { status: 409 }))

  await expect(confirmMatch(MATCH.id)).rejects.toMatchObject(error)
})

it('pide un Match y se puede cancelar', async () => {
  fetchMock.mockResolvedValue(Response.json(MATCH))
  const { signal } = new AbortController()

  await expect(getMatch(MATCH.id, signal)).resolves.toEqual(MATCH)
  const [url, init] = fetchMock.mock.calls[0]!
  expect(new URL(String(url)).pathname).toBe(`/api/v1/matches/${MATCH.id}`)
  expect(init?.method).toBe('GET')
  expect(init?.signal).toBe(signal)
})

it('pide los Matches con su contacto, y la página siguiente con el cursor', async () => {
  const first = { items: [MATCH], nextCursor: MATCH.id }
  fetchMock.mockImplementation(async () => Response.json(first))
  const { signal } = new AbortController()

  await expect(getMatches(undefined, signal)).resolves.toEqual(first)
  await getMatches('a&b', signal)
  const urls = fetchMock.mock.calls.map(([url]) => new URL(String(url)))
  expect(urls.map(({ pathname }) => pathname)).toEqual(['/api/v1/matches', '/api/v1/matches'])
  expect(urls.map(({ search }) => search)).toEqual(['', '?cursor=a%26b'])
  expect(fetchMock.mock.calls.map(([, init]) => init?.signal)).toEqual([signal, signal])
})

it('un id con signos de una dirección no cambia lo que se pide', async () => {
  fetchMock.mockResolvedValue(Response.json(MATCH))

  await getMatch('../a?b#c')
  const { pathname, search, hash } = new URL(String(fetchMock.mock.calls[0]![0]))
  expect([pathname, search, hash]).toEqual(['/api/v1/matches/..%2Fa%3Fb%23c', '', ''])
})
