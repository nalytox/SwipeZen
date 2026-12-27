import type { PendingOffer } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discardPending, getPending } from '../../../src/api/candidate/feed'
import { ApiRequestError } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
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

    await click('Postular a Cargo 1')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe(`/candidato/ofertas/${idOf(1)}/postular`),
    )
    expect(messages()).toEqual([])
  })

  it('una que ya no está disponible lo dice y solo se puede quitar', async () => {
    const screen = await open()
    const card = screen.main.findAll('article')[2]!

    expect(card.text()).toContain('Ya no está disponible')
    expect(card.findAll('button, a').map((item) => item.text())).toEqual(['Quitar de la lista'])

    await screen.click('Quitar de la lista Cargo 3')
    expect(discardPending).toHaveBeenCalledExactlyOnceWith(idOf(3))
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2'])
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

describe('descartar', () => {
  it('espera la respuesta, no se envía dos veces y pasa el foco a la siguiente', async () => {
    const answer = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(answer.promise)

    const screen = await open()
    const button = screen.button('Descartar Cargo 1')!
    button.element.focus()
    // Both in the same tick, before the button is shown as disabled.
    void button.trigger('click')
    void button.trigger('click')
    await flushPromises()

    expect(discardPending).toHaveBeenCalledExactlyOnceWith(idOf(1))
    expect(button.attributes('aria-busy')).toBe('true')
    expect(screen.button('Postular a Cargo 1')!.attributes('disabled')).toBeDefined()
    expect(screen.button('Descartar Cargo 2')!.attributes('disabled')).toBeUndefined()
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])

    answer.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(focused()).toBe('Cargo 2')
    expect(messages()).toEqual([])
  })

  it('al quitar la última de la lista el foco pasa al título', async () => {
    vi.mocked(getPending).mockResolvedValue([pending(1)])
    const screen = await open()
    await screen.click('Descartar Cargo 1')

    expect(screen.main.text()).toContain('Nada por completar')
    expect(focused()).toBe('Por completar')
  })

  it('si la API dice que ya no está, también sale', async () => {
    vi.mocked(discardPending).mockRejectedValueOnce(NOT_FOUND)
    const screen = await open()
    await screen.click('Descartar Cargo 1')

    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(messages()).toEqual([])
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['con un error del servidor', new ApiRequestError(500, 'INTERNAL', 'Falló.')],
  ])('%s queda en la lista, avisa y deja reintentar desde el mismo botón', async (_name, error) => {
    vi.mocked(discardPending).mockRejectedValueOnce(error)
    const screen = await open()
    await screen.click('Descartar Cargo 1')

    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(messages()).toEqual(['No pudimos quitar «Cargo 1» de la lista. Inténtalo de nuevo.'])
    expect(document.activeElement).toBe(screen.button('Descartar Cargo 1')!.element)

    await screen.click('Descartar Cargo 1')
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
  })

  it('con dos a la vez cada una sale con su respuesta, y el foco sigue a la última', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const screen = await open()
    await screen.click('Descartar Cargo 1')
    await screen.click('Descartar Cargo 2')

    first.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(screen.button('Descartar Cargo 2')!.attributes('aria-busy')).toBe('true')

    second.reject(OFFLINE)
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(document.activeElement).toBe(screen.button('Descartar Cargo 2')!.element)
  })

  it('si el foco había pasado a una que también sale, sigue a la siguiente', async () => {
    const second = deferred<void>()
    vi.mocked(discardPending).mockReturnValueOnce(second.promise)
    const screen = await open()
    await screen.click('Descartar Cargo 2')
    await screen.click('Descartar Cargo 1')
    expect(focused()).toBe('Cargo 2')

    second.resolve()
    await flushPromises()
    expect(focused()).toBe('Cargo 3')
  })

  it.each(['resuelve', 'falla'])(
    'si la persona ya está en otra parte y %s, no la mueve',
    async (end) => {
      const answer = deferred<void>()
      vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
      const screen = await open()
      await screen.click('Descartar Cargo 1')
      const elsewhere = screen.button('Quitar de la lista Cargo 3')!.element
      elsewhere.focus()

      if (end === 'falla') answer.reject(OFFLINE)
      else answer.resolve()
      await flushPromises()
      expect(document.activeElement).toBe(elsewhere)
    },
  )
})
