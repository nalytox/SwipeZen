import type { MatchDetail } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMatch } from '../../../src/api/candidate/matches'
import { deferred } from '../../deferred'
import { matchDetail, mountExplore, NOT_FOUND, OFFLINE, stubScreen } from './mountExplore'

vi.mock('../../../src/api/candidate/matches')

const MATCH = matchDetail(1)
const PATH = `/candidato/matches/${MATCH.id}`
const focused = () => document.activeElement?.textContent?.trim()

beforeEach(() => {
  vi.resetAllMocks()
  stubScreen()
  vi.mocked(getMatch).mockResolvedValue(MATCH)
})

enableAutoUnmount(afterEach)

afterEach(() => vi.unstubAllGlobals())

describe('Hay Match', () => {
  it('avisa que carga y muestra la empresa, el cargo y las dos salidas, sin menú', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(getMatch).mockReturnValueOnce(answer.promise)
    const { wrapper, main, titles, link } = await mountExplore(PATH)
    expect(main.get('[role="status"]').text()).toBe('Cargando tu Match')
    expect(titles()).toEqual(['Match'])
    expect(focused()).toBe('Match')

    answer.resolve(MATCH)
    await flushPromises()
    expect(getMatch).toHaveBeenCalledExactlyOnceWith(MATCH.id, expect.any(AbortSignal))
    expect(titles()).toEqual(['Hay Match'])
    expect(focused()).toBe('Hay Match')
    expect(main.text()).toContain('con Empresa 1')
    expect(main.text()).toContain('Cargo 1')
    expect(link('Ver contacto')!.attributes('href')).toBe('/candidato/matches')
    expect(link('Seguir explorando')!.attributes('href')).toBe('/candidato')
    expect(wrapper.find('nav').exists()).toBe(false)
  })

  it('no muestra el contacto, que está en Matches', async () => {
    const { main } = await mountExplore(PATH)
    expect(main.html()).not.toContain(MATCH.counterpartContact.email)
    expect(main.html()).not.toContain(MATCH.counterpartContact.phone)
  })

  it('en una pantalla ancha la empresa es el título de la mitad de abajo', async () => {
    stubScreen({ desktop: true })
    const { main } = await mountExplore(PATH)
    expect(main.get('h2').text()).toBe('Empresa 1')
    expect(main.text()).not.toContain('con Empresa 1')
  })

  it('si falla la carga deja reintentar o ir a Matches', async () => {
    vi.mocked(getMatch).mockRejectedValueOnce(OFFLINE)
    const { main, titles, link, click } = await mountExplore(PATH)
    expect(main.get('[role="alert"]').text()).toContain('No pudimos cargar tu Match')
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)
    expect(titles()).toEqual(['Match'])
    expect(link('Ir a Matches')!.attributes('href')).toBe('/candidato/matches')

    const answer = deferred<MatchDetail>()
    vi.mocked(getMatch).mockReturnValueOnce(answer.promise)
    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(focused()).toBe('Match')
    answer.resolve(MATCH)
    await flushPromises()
    expect(titles()).toEqual(['Hay Match'])
    expect(focused()).toBe('Hay Match')
  })

  it('si no existe lo dice y lleva a Matches, sin reintentar', async () => {
    vi.mocked(getMatch).mockRejectedValue(NOT_FOUND)
    const { main, titles, link, button } = await mountExplore(PATH)
    expect(main.get('[role="alert"] h2').text()).toBe('No encontramos este Match')
    expect(titles()).toEqual(['Match'])
    expect(link('Ir a Matches')!.attributes('href')).toBe('/candidato/matches')
    expect(button('Reintentar')).toBeUndefined()
  })

  it.each(['llega', 'falla'])(
    'al cambiar de Match, la respuesta del anterior que %s tarde no pisa la nueva',
    async (end) => {
      const old = deferred<MatchDetail>()
      vi.mocked(getMatch).mockReturnValueOnce(old.promise)
      vi.mocked(getMatch).mockResolvedValueOnce(matchDetail(2))
      const { main, router } = await mountExplore(PATH)
      await router.push(`/candidato/matches/${matchDetail(2).id}`)
      await flushPromises()
      if (end === 'llega') old.resolve(MATCH)
      else old.reject(NOT_FOUND)
      await flushPromises()

      expect(vi.mocked(getMatch).mock.calls[0]![1]!.aborted).toBe(true)
      expect(main.text()).toContain('con Empresa 2')
      expect(main.text()).not.toContain('Empresa 1')
      expect(main.find('[role="alert"]').exists()).toBe(false)
    },
  )

  it('al salir cancela la carga', async () => {
    vi.mocked(getMatch).mockReturnValueOnce(deferred<MatchDetail>().promise)
    const { wrapper } = await mountExplore(PATH)
    const signal = vi.mocked(getMatch).mock.calls[0]![1]!
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })
})
