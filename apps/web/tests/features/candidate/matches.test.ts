import type { MatchDetail, Paginated } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMatches } from '../../../src/api/candidate/matches'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { matchDetail, mountExplore, OFFLINE } from './mountExplore'

vi.mock('../../../src/api/candidate/matches')

type Page = Paginated<MatchDetail>
const pageOf = (numbers: number[], nextCursor: string | null = null): Page => ({
  items: numbers.map(matchDetail),
  nextCursor,
})
const withContact = (email: string | null, phone: string | null): Page => ({
  items: [{ ...matchDetail(1), counterpartContact: { email, phone } }],
  nextCursor: null,
})

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()

const open = () => mountExplore('/candidato/matches')
type Screen = Awaited<ReturnType<typeof open>>
const names = ({ main }: Screen) => main.findAll('article h2').map((h2) => h2.text())
const hrefs = ({ main }: Screen) => main.findAll('article a').map((a) => a.attributes('href'))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getMatches).mockResolvedValue(pageOf([1, 2]))
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('matches', () => {
  it('avisa que carga y los muestra en el orden de la API', async () => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const screen = await open()
    expect(screen.titles()).toEqual(['Matches'])
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus Matches')

    answer.resolve(pageOf([2, 1]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 2', 'Empresa 1'])
    expect(screen.main.findAll('article')[0]!.text()).toContain('Cargo 2')
    expect(screen.main.find('[role="status"]').exists()).toBe(false)
    expect(screen.main.find('[role="note"]').exists()).toBe(false)
    expect(screen.button('Ver más')).toBeUndefined()
  })

  it('el correo y el teléfono son enlaces', async () => {
    vi.mocked(getMatches).mockResolvedValue(withContact('hola@example.com', '+56 9 1234 5678'))
    const screen = await open()
    expect(hrefs(screen)).toEqual(['mailto:hola@example.com', 'tel:+56912345678'])
    expect(screen.link('hola@example.com')).toBeDefined()
    expect(screen.link('+56 9 1234 5678')).toBeDefined()
  })

  it.each([
    ['ana+cv&x=1?y#z%@example.com', null, 'mailto:ana%2Bcv%26x%3D1%3Fy%23z%25@example.com'],
    [null, '(02) 2345-6789', 'tel:0223456789'],
    [null, '+44 (0)20 7946 0000', 'tel:+442079460000'],
    [null, '+56\u00a0(9) 1234-5678', 'tel:+56912345678'],
  ])('arma bien el enlace de %s %s', async (email, phone, href) => {
    vi.mocked(getMatches).mockResolvedValue(withContact(email, phone))
    expect(hrefs(await open())).toEqual([href])
  })

  it.each([
    ['hola@example.com', null, /teléfono/i],
    [null, '+56 9 1234 5678', /correo|email/i],
  ])('con un solo contacto no menciona el otro', async (email, phone, other) => {
    vi.mocked(getMatches).mockResolvedValue(withContact(email, phone))
    const { main } = await open()
    expect(main.findAll('article a')).toHaveLength(1)
    expect(main.get('article').text()).not.toMatch(other)
    expect(main.text()).not.toContain('Todavía no publica')
  })

  it('sin contacto lo dice', async () => {
    vi.mocked(getMatches).mockResolvedValue(withContact(null, null))
    const screen = await open()
    expect(hrefs(screen)).toEqual([])
    expect(screen.main.get('article').text()).toContain('Todavía no publica sus datos de contacto.')
  })

  it('sin Matches lo dice y lleva a Postulaciones', async () => {
    vi.mocked(getMatches).mockResolvedValue(pageOf([]))
    const { main, link } = await open()
    expect(main.get('h2').text()).toBe('Aún no tienes Matches')
    expect(link('Ir a Postulaciones')!.attributes('href')).toBe('/candidato/postulaciones')
  })

  it('si falla la carga deja reintentar, con el foco en el título', async () => {
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    expect(screen.main.get('[role="alert"]').text()).toContain('No pudimos cargar tus Matches')
    expect(screen.main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await screen.click('Reintentar')
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2'])
    expect(focused()).toBe('Matches')
  })

  it('al salir cancela la carga', async () => {
    vi.mocked(getMatches).mockReturnValueOnce(deferred<Page>().promise)
    const { wrapper } = await open()
    const signal = vi.mocked(getMatches).mock.calls[0]![1]!
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })

  it('el menú lleva a las cinco pantallas principales, en orden', async () => {
    const { wrapper } = await open()
    const labels = wrapper.get('nav').findAll('a')
    expect(labels.map((link) => link.text())).toEqual([
      'Explorar',
      'Por completar',
      'Postulaciones',
      'Matches',
      'Perfil',
    ])
  })
})

describe('ver más', () => {
  beforeEach(() => {
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([1, 2], 'cursor-2'))
  })

  it('agrega la página siguiente, sin repetidos, y enfoca el primero nuevo', async () => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const screen = await open()
    const button = screen.button('Ver más')!
    button.element.focus()
    // Both before the screen can disable it.
    void button.trigger('click')
    await button.trigger('click')
    expect(getMatches).toHaveBeenCalledTimes(2)
    expect(getMatches).toHaveBeenLastCalledWith('cursor-2', expect.any(AbortSignal))
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2'])
    expect(button.attributes('disabled')).toBeDefined()

    answer.resolve(pageOf([2, 3, 4], 'cursor-4'))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2', 'Empresa 3', 'Empresa 4'])
    expect(focused()).toBe('Empresa 3')

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([5]))
    await screen.click('Ver más')
    expect(getMatches).toHaveBeenLastCalledWith('cursor-4', expect.any(AbortSignal))
    expect(focused()).toBe('Empresa 5')
    expect(screen.button('Ver más')).toBeUndefined()
  })

  it.each([
    ['sigue habiendo más', 'cursor-3', 'Ver más'],
    ['no queda nada', null, 'Empresa 2'],
  ])('si no llega ninguno nuevo y %s, el foco no se pierde', async (_case, cursor, expected) => {
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([2], cursor))
    const screen = await open()
    await screen.click('Ver más')
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2'])
    expect(focused()).toBe(expected)
  })

  it('no mueve el foco si la persona ya lo llevó a otro lugar', async () => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const screen = await open()
    await screen.click('Ver más')
    screen.link('empresa1@example.com')!.element.focus()
    answer.resolve(pageOf([3]))
    await flushPromises()
    expect(names(screen)).toHaveLength(3)
    expect(focused()).toBe('empresa1@example.com')
  })

  it('si falla avisa, conserva la lista y deja reintentar', async () => {
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    await screen.click('Ver más')
    expect(messages()).toEqual(['No pudimos cargar más Matches. Inténtalo de nuevo.'])
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2'])
    expect(focused()).toBe('Ver más')

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([3]))
    await screen.click('Ver más')
    expect(getMatches).toHaveBeenLastCalledWith('cursor-2', expect.any(AbortSignal))
    expect(focused()).toBe('Empresa 3')
  })

  it.each(['llega', 'falla'])('una respuesta que %s después de salir no hace nada', async (end) => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const { wrapper, click } = await open()
    await click('Ver más')
    const signal = vi.mocked(getMatches).mock.calls[1]![1]!
    wrapper.unmount()
    expect(signal.aborted).toBe(true)

    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    if (end === 'llega') answer.resolve(pageOf([3]))
    else answer.reject(OFFLINE)
    await flushPromises()
    expect(focus).not.toHaveBeenCalled()
    expect(messages()).toEqual([])
    focus.mockRestore()
  })
})
