import type { PendingOffer } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discardPending, getPending, swipeOffer } from '../../../src/api/candidate/feed'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { saveDecision } from '../../../src/features/candidate/deck/decisions'
import { deferred } from '../../deferred'
import { mountExplore, NOT_FOUND, offerCard, OFFLINE } from './mountExplore'

vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/profile')

const pending = (number: number, isOpen = true): PendingOffer => ({
  offer: offerCard(number),
  isOpen,
})
const idOf = (number: number) => offerCard(number).id

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()

// As a browser does with a disabled button, which in jsdom keeps the focus.
function blurDisabled() {
  const active = document.activeElement
  if (active instanceof HTMLElement && active.matches(':disabled')) active.blur()
  expect(document.activeElement).toBe(document.body)
}

const open = () => mountExplore('/candidato/por-completar')
const names = ({ main }: Awaited<ReturnType<typeof open>>) =>
  main.findAll('article h2').map((h2) => h2.text())

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getPending).mockResolvedValue([pending(1), pending(2), pending(3, false)])
  vi.mocked(discardPending).mockResolvedValue(undefined)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.useRealTimers()
})

describe('por completar', () => {
  it('avisa que carga y muestra las ofertas en el orden de la API', async () => {
    const answer = deferred<PendingOffer[]>()
    vi.mocked(getPending).mockReturnValueOnce(answer.promise)

    const screen = await open()
    expect(screen.titles()).toEqual(['Por completar'])
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus ofertas')

    answer.resolve([pending(2), pending(1, false)])
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 1'])
    expect(screen.main.find('[role="status"]').exists()).toBe(false)
    expect(screen.main.find('[role="note"]').exists()).toBe(false)
  })

  it('una abierta muestra la empresa y el lugar, y se puede postular o descartar', async () => {
    const { main, click, router } = await open()
    const card = main.findAll('article')[0]!

    expect(card.text()).toContain('Nube Canela Software')
    expect(card.text()).toContain('Híbrido en Rancagua')
    expect(card.findAll('button').map((item) => item.text())).toEqual(['Descartar', 'Postular'])

    await click('Postular a Cargo 1 de Nube Canela Software')
    // The first load of the lazy screen may take more than the default second.
    await vi.waitFor(
      () => expect(router.currentRoute.value.path).toBe(`/candidato/ofertas/${idOf(1)}/postular`),
      4000,
    )
    expect(messages()).toEqual([])
  })

  it('una que ya no está disponible lo dice y solo se puede quitar', async () => {
    const screen = await open()
    const card = screen.main.findAll('article')[2]!

    expect(card.text()).toContain('Ya no está disponible')
    expect(card.findAll('button, a').map((item) => item.text())).toEqual(['Quitar de la lista'])

    await screen.click('Quitar de la lista Cargo 3 de Nube Canela Software')
    expect(discardPending).toHaveBeenCalledExactlyOnceWith(idOf(3))
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2'])
  })

  it('con el mismo cargo en dos empresas, cada botón dice de cuál es', async () => {
    vi.mocked(getPending).mockResolvedValue([
      { offer: offerCard(1, { title: 'Vendedor', companyName: 'Tienda Uno' }), isOpen: true },
      { offer: offerCard(2, { title: 'Vendedor', companyName: 'Tienda Dos' }), isOpen: true },
      { offer: offerCard(3, { title: 'Vendedor', companyName: 'Tienda Tres' }), isOpen: false },
    ])
    const { main } = await open()
    expect(main.findAll('article button').map((item) => item.attributes('aria-label'))).toEqual([
      'Descartar Vendedor de Tienda Uno',
      'Postular a Vendedor de Tienda Uno',
      'Descartar Vendedor de Tienda Dos',
      'Postular a Vendedor de Tienda Dos',
      'Quitar de la lista Vendedor de Tienda Tres',
    ])
  })

  it('sin ofertas lo dice y lleva a explorar', async () => {
    vi.mocked(getPending).mockResolvedValue([])

    const { main, link } = await open()
    expect(main.get('h2').text()).toBe('Nada por completar')
    expect(link('Ir a Explorar')!.attributes('href')).toBe('/candidato')
  })

  it('si falla la carga deja reintentar', async () => {
    vi.mocked(getPending).mockRejectedValueOnce(OFFLINE)

    const screen = await open()
    expect(screen.main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await screen.click('Reintentar')
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(focused()).toBe('Por completar')
  })

  it('al salir cancela la carga', async () => {
    vi.mocked(getPending).mockReturnValueOnce(deferred<PendingOffer[]>().promise)
    const { wrapper } = await open()
    const signal = vi.mocked(getPending).mock.calls[0]![0]!

    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })
})

describe('con una decisión todavía en camino', () => {
  async function openWhileSaving() {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const screen = await mountExplore('/candidato/matches')
    const saving = saveDecision(idOf(1), 'RIGHT').catch(() => {})
    await screen.router.push('/candidato/por-completar')
    await flushPromises()
    return { ...screen, main: screen.wrapper.get('main'), answer, saving }
  }

  it.each(['se guarda', 'falla'])('pide la lista cuando %s', async (end) => {
    const { main, answer } = await openWhileSaving()
    expect(main.get('[role="status"]').text()).toBe('Buscando tus ofertas')
    expect(getPending).not.toHaveBeenCalled()

    if (end === 'falla') answer.reject(OFFLINE)
    else answer.resolve()
    await flushPromises()
    expect(getPending).toHaveBeenCalledOnce()
    expect(main.findAll('article')).toHaveLength(3)
  })

  it('si no responde, la pide igual después de diez segundos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { main } = await openWhileSaving()
    await vi.advanceTimersByTimeAsync(9_900)
    expect(getPending).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(100)
    vi.useRealTimers()
    await flushPromises()
    expect(main.findAll('article')).toHaveLength(3)
  })

  it('si la persona ya se fue, no la pide', async () => {
    const { answer, router } = await openWhileSaving()
    await router.push('/candidato/matches')
    answer.resolve()
    await flushPromises()
    expect(getPending).not.toHaveBeenCalled()
  })
})

describe('descartar', () => {
  it('espera la respuesta, no se envía dos veces y pasa el foco a la siguiente', async () => {
    const answer = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(answer.promise)

    const screen = await open()
    const button = screen.button('Descartar Cargo 1 de Nube Canela Software')!
    button.element.focus()
    // Both in the same tick, before the button is shown as disabled.
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()

    expect(discardPending).toHaveBeenCalledExactlyOnceWith(idOf(1))
    expect(button.attributes('aria-busy')).toBe('true')
    expect(
      screen.button('Postular a Cargo 1 de Nube Canela Software')!.attributes('disabled'),
    ).toBeDefined()
    expect(
      screen.button('Descartar Cargo 2 de Nube Canela Software')!.attributes('disabled'),
    ).toBeUndefined()
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])

    blurDisabled()
    answer.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(focused()).toBe('Cargo 2')
    expect(messages()).toEqual([])
  })

  it('al quitar la última de la lista el foco pasa al título', async () => {
    vi.mocked(getPending).mockResolvedValue([pending(1)])
    const screen = await open()
    await screen.click('Descartar Cargo 1 de Nube Canela Software')

    expect(screen.main.text()).toContain('Nada por completar')
    expect(focused()).toBe('Por completar')
  })

  it('si la API dice que ya no está, también sale', async () => {
    vi.mocked(discardPending).mockRejectedValueOnce(NOT_FOUND)
    const screen = await open()
    await screen.click('Descartar Cargo 1 de Nube Canela Software')

    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(messages()).toEqual([])
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['con un error del servidor', new ApiRequestError(500, 'INTERNAL', 'Falló.')],
  ])('%s queda en la lista, avisa y deja reintentar desde el mismo botón', async (_name, error) => {
    const answer = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
    const screen = await open()
    await screen.click('Descartar Cargo 1 de Nube Canela Software')
    blurDisabled()
    answer.reject(error)
    await flushPromises()

    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(messages()).toEqual([
      'No pudimos quitar «Cargo 1 de Nube Canela Software» de la lista. Inténtalo de nuevo.',
    ])
    expect(document.activeElement).toBe(
      screen.button('Descartar Cargo 1 de Nube Canela Software')!.element,
    )

    await screen.click('Descartar Cargo 1 de Nube Canela Software')
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
  })

  it('con dos a la vez cada una sale con su respuesta, y el foco sigue a la última', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const screen = await open()
    await screen.click('Descartar Cargo 1 de Nube Canela Software')
    await screen.click('Descartar Cargo 2 de Nube Canela Software')
    blurDisabled()

    first.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(
      screen.button('Descartar Cargo 2 de Nube Canela Software')!.attributes('aria-busy'),
    ).toBe('true')
    // The first one does not take the focus that the second is going to need.
    expect(document.activeElement).toBe(document.body)

    second.reject(OFFLINE)
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(document.activeElement).toBe(
      screen.button('Descartar Cargo 2 de Nube Canela Software')!.element,
    )
  })

  it('si el foco había pasado a una que también sale, sigue a la siguiente', async () => {
    const second = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(second.promise)
    const screen = await open()
    await screen.click('Descartar Cargo 2 de Nube Canela Software')
    await screen.click('Descartar Cargo 1 de Nube Canela Software')
    expect(focused()).toBe('Cargo 2')

    second.resolve()
    await flushPromises()
    expect(focused()).toBe('Cargo 3')
  })

  it('si entró otra cuenta mientras tanto, no le avisa', async () => {
    const answer = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click('Descartar Cargo 1 de Nube Canela Software')
    startNewSession()
    await router.push('/candidato/matches')
    answer.reject(OFFLINE)
    await flushPromises()

    expect(messages()).toEqual([])
  })

  it.each(['resuelve', 'falla'])(
    'si la persona ya está en otra parte y %s, no la mueve',
    async (end) => {
      const answer = deferred<void>()
      vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
      const screen = await open()
      await screen.click('Descartar Cargo 1 de Nube Canela Software')
      const elsewhere = screen.button('Quitar de la lista Cargo 3 de Nube Canela Software')!.element
      elsewhere.focus()

      if (end === 'falla') answer.reject(OFFLINE)
      else answer.resolve()
      await flushPromises()
      expect(document.activeElement).toBe(elsewhere)
    },
  )
})
