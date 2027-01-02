import type { ApplicationForCandidate, MatchDetail, Paginated } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmMatch, getMatches } from '../../../src/api/candidate/matches'
import { useToast } from '../../../src/composables/useToast'
import { sendMatch } from '../../../src/features/candidate/deck/decisions'
import { deferred } from '../../deferred'
import { matchDetail, mountExplore, offerCard, OFFLINE } from './mountExplore'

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

describe('con un Match confirmándose desde Postulaciones', () => {
  const accepted: ApplicationForCandidate = {
    id: '5d19b1f7-12c5-4533-83cf-9508df22dec9',
    status: 'ACCEPTED',
    submittedAt: '2026-12-20T12:00:00.000Z',
    decidedAt: null,
    jobOffer: offerCard(3),
  }

  // With the screen open, which is what starts the session.
  function confirm(application = accepted) {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    sendMatch(application).catch(() => {})
    return answer
  }

  it.each([
    ['al guardarse', (answer: ReturnType<typeof confirm>) => answer.resolve(matchDetail(3))],
    ['si se perdió la respuesta', (answer: ReturnType<typeof confirm>) => answer.reject(OFFLINE)],
  ])('%s aparece primero, sin perder lo que ya se veía', async (_case, finish) => {
    vi.mocked(getMatches)
      .mockResolvedValueOnce(pageOf([2], 'cursor-2'))
      .mockResolvedValueOnce(pageOf([1], 'cursor-1'))
    const screen = await open()
    const answer = confirm()
    await screen.click('Ver más')
    screen.link('empresa1@example.com')!.element.focus()
    expect(getMatches).toHaveBeenCalledTimes(2)

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([3, 2], 'cursor-2'))
    finish(answer)
    await flushPromises()
    expect(getMatches).toHaveBeenLastCalledWith(undefined, expect.any(AbortSignal))
    expect(names(screen)).toEqual(['Empresa 3', 'Empresa 2', 'Empresa 1'])
    expect(focused()).toBe('empresa1@example.com')

    // The page that follows is still the one after the last shown.
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([4]))
    await screen.click('Ver más')
    expect(getMatches).toHaveBeenLastCalledWith('cursor-1', expect.any(AbortSignal))
    expect(focused()).toBe('Empresa 4')
  })

  it('si es el primero, no dice que no hay ninguno mientras espera', async () => {
    const latest = deferred<Page>()
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([])).mockReturnValueOnce(latest.promise)
    const screen = await open()
    const answer = confirm()
    await flushPromises()
    const waiting = () => screen.main.find('[role="status"]')
    expect(waiting().text()).toBe('Confirmando tu Match')
    expect(screen.main.text()).not.toContain('Aún no tienes Matches')

    answer.resolve(matchDetail(3))
    await flushPromises()
    expect(waiting().text()).toBe('Confirmando tu Match')

    latest.resolve(pageOf([3], 'cursor-3'))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3'])
    expect(screen.button('Ver más')).toBeDefined()
    expect(waiting().exists()).toBe(false)
  })

  it('si el primero no se confirmó, dice que no hay ninguno', async () => {
    vi.mocked(getMatches).mockResolvedValue(pageOf([]))
    const screen = await open()
    confirm().reject(OFFLINE)
    await flushPromises()
    expect(screen.main.text()).toContain('Aún no tienes Matches')
  })

  it.each(['llega', 'falla'])(
    'si se guarda antes de la primera respuesta, que después %s, queda en la lista',
    async (end) => {
      const first = deferred<Page>()
      vi.mocked(getMatches)
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(pageOf([3, 2, 1]))
      const screen = await open()
      const answer = confirm()
      answer.resolve(matchDetail(3))
      await flushPromises()
      if (end === 'llega') first.resolve(pageOf([2, 1]))
      else first.reject(OFFLINE)
      await flushPromises()
      expect(names(screen)).toEqual(['Empresa 3', 'Empresa 2', 'Empresa 1'])
      expect(screen.main.find('[role="alert"]').exists()).toBe(false)
    },
  )

  it('si la primera carga falla antes de que llegue la lista nueva, no queda el error', async () => {
    const first = deferred<Page>()
    const latest = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(first.promise).mockReturnValueOnce(latest.promise)
    const screen = await open()
    const answer = confirm()
    answer.resolve(matchDetail(3))
    await flushPromises()
    first.reject(OFFLINE)
    await flushPromises()
    screen.button('Reintentar')!.element.focus()

    latest.resolve(pageOf([3, 2]))
    await flushPromises()
    expect(screen.main.find('[role="alert"]').exists()).toBe(false)
    expect(names(screen)).toEqual(['Empresa 3', 'Empresa 2'])
    expect(focused()).toBe('Matches')
  })

  it('una primera carga que llega tarde no devuelve «Ver más»', async () => {
    const first = deferred<Page>()
    vi.mocked(getMatches)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(pageOf([3, 2], 'cursor-2'))
      .mockResolvedValueOnce(pageOf([1]))
    const screen = await open()
    const answer = confirm()
    answer.resolve(matchDetail(3))
    await flushPromises()
    await screen.click('Ver más')
    first.resolve(pageOf([2, 1], 'cursor-1'))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3', 'Empresa 2', 'Empresa 1'])
    expect(screen.button('Ver más')).toBeUndefined()
  })

  it('si llega mientras se piden más, el foco va al primero de los que se pidieron', async () => {
    const more = deferred<Page>()
    vi.mocked(getMatches)
      .mockResolvedValueOnce(pageOf([2, 1], 'cursor-1'))
      .mockReturnValueOnce(more.promise)
      .mockResolvedValueOnce(pageOf([3, 2]))
    const screen = await open()
    const answer = confirm()
    const button = screen.button('Ver más')!
    button.element.focus()
    await button.trigger('click')
    answer.resolve(matchDetail(3))
    await flushPromises()
    more.resolve(pageOf([5]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3', 'Empresa 2', 'Empresa 1', 'Empresa 5'])
    expect(focused()).toBe('Empresa 5')
  })

  it('si no se puede actualizar avisa y conserva la lista', async () => {
    const screen = await open()
    const answer = confirm()
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    answer.resolve(matchDetail(3))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 1', 'Empresa 2'])
    expect(messages()).toEqual([`No pudimos actualizar la lista. ${OFFLINE.message}`])
  })

  it('si no se puede actualizar una lista vacía, muestra el error y deja reintentar', async () => {
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([])).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    confirm().reject(OFFLINE)
    await flushPromises()
    expect(screen.main.text()).not.toContain('Aún no tienes Matches')
    expect(screen.main.get('[role="alert"]').text()).toContain('No pudimos cargar tus Matches')
    expect(messages()).toEqual([])

    const again = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(again.promise)
    await screen.click('Reintentar')
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus Matches')
    again.resolve(pageOf([3]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3'])
  })

  it('tampoco dice que no hay ninguno si la primera carga llega vacía después', async () => {
    const first = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(first.promise).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    confirm().reject(OFFLINE)
    await flushPromises()
    first.resolve(pageOf([]))
    await flushPromises()
    expect(screen.main.find('[role="alert"]').exists()).toBe(true)

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([3]))
    await screen.click('Reintentar')
    expect(names(screen)).toEqual(['Empresa 3'])
  })

  it('si la primera carga llega vacía mientras se reintenta, queda lo que trae el reintento', async () => {
    const first = deferred<Page>()
    const again = deferred<Page>()
    vi.mocked(getMatches)
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(OFFLINE)
      .mockReturnValueOnce(again.promise)
    const screen = await open()
    confirm().reject(OFFLINE)
    await flushPromises()
    await screen.click('Reintentar')
    first.resolve(pageOf([]))
    await flushPromises()
    again.resolve(pageOf([3]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3'])
  })

  it('si la primera carga trae Matches después de no poder actualizar, los muestra', async () => {
    const first = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(first.promise).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    confirm().reject(OFFLINE)
    await flushPromises()
    first.resolve(pageOf([1]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 1'])
  })

  it('con dos confirmándose, el que no trae nada no corta la espera del otro', async () => {
    const early = deferred<Page>()
    const latest = deferred<Page>()
    vi.mocked(getMatches)
      .mockResolvedValueOnce(pageOf([]))
      .mockReturnValueOnce(early.promise)
      .mockReturnValueOnce(latest.promise)
    const screen = await open()
    const first = confirm()
    const second = confirm({ ...accepted, jobOffer: offerCard(4) })
    first.reject(OFFLINE)
    await flushPromises()
    second.resolve(matchDetail(3))
    await flushPromises()
    early.resolve(pageOf([]))
    await flushPromises()
    expect(screen.main.get('[role="status"]').text()).toBe('Confirmando tu Match')
    latest.resolve(pageOf([3]))
    await flushPromises()
    expect(names(screen)).toEqual(['Empresa 3'])
  })

  it('con el error en pantalla espera a «Reintentar»', async () => {
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    const answer = confirm()
    answer.resolve(matchDetail(3))
    await flushPromises()
    expect(getMatches).toHaveBeenCalledTimes(1)
    expect(screen.main.find('[role="alert"]').exists()).toBe(true)
  })
})
