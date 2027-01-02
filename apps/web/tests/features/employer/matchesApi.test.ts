import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMatches } from '../../../src/api/employer/matches'

const PAGE = { items: [], nextCursor: null }
const JOB_ID = '855517d1-28ab-4a1a-a3c4-48aae4044226'
const CURSOR = '1f0ff8e4-bf87-4ff0-a1b5-a3a1f6541c71'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockResolvedValue(Response.json(PAGE))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('API de los Matches de la empresa', () => {
  it.each([
    [undefined, '/matches'],
    [{}, '/matches'],
    [{ jobOfferId: JOB_ID }, `/matches?jobOfferId=${JOB_ID}`],
    [{ cursor: CURSOR }, `/matches?cursor=${CURSOR}`],
    [{ jobOfferId: JOB_ID, cursor: CURSOR }, `/matches?jobOfferId=${JOB_ID}&cursor=${CURSOR}`],
  ])('con %o pide %s', async (query, path) => {
    const { signal } = new AbortController()

    await expect(getMatches(query, signal)).resolves.toEqual(PAGE)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url).endsWith(`/api/v1${path}`)).toBe(true)
    expect(init?.method ?? 'GET').toBe('GET')
    expect(init?.signal).toBe(signal)
  })
})
