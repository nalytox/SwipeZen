import type { PendingOffer } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../../../src/api/candidate/applications'
import { discardPending, getPending, swipeOffer } from '../../../src/api/candidate/feed'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { saveDecision, sendApplication } from '../../../src/features/candidate/deck/decisions'
import { deferred } from '../../deferred'
import { JOB_NOT_OPEN, mountExplore, NOT_FOUND, offerCard, OFFLINE } from './mountExplore'

vi.mock('../../../src/api/candidate/applications')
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
  // The screen is already open when it starts, as with a slow «Más tarde».
  async function decideWhileOpen(list: PendingOffer[] = []) {
    vi.mocked(getPending).mockResolvedValue(list)
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const screen = await open()
    void saveDecision(idOf(1), 'RIGHT').catch(() => {})
    await flushPromises()
    return { ...screen, answer }
  }
  const status = ({ main }: Awaited<ReturnType<typeof open>>) => main.find('[role="status"]')

  it('la lista vacía no dice que no hay nada, y la oferta aparece al guardarse', async () => {
    const screen = await decideWhileOpen()
    expect(status(screen).text()).toBe('Guardando tu decisión')
    expect(screen.main.text()).not.toContain('Nada por completar')

    const list = deferred<PendingOffer[]>()
    vi.mocked(getPending).mockReturnValueOnce(list.promise)
    screen.answer.resolve()
    await flushPromises()
    // Nor while it asks for the list again.
    expect(status(screen).text()).toBe('Buscando tus ofertas')

    list.resolve([pending(1)])
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1'])
  })

  it('si empezó antes de abrir la pantalla, la lista no la espera', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    vi.mocked(getPending).mockResolvedValueOnce([pending(2)])
    const { router, wrapper } = await mountExplore('/candidato/matches')
    void saveDecision(idOf(1), 'RIGHT')
    await router.push('/candidato/por-completar')
    await flushPromises()
    const titles = () => wrapper.findAll('article h2').map((h2) => h2.text())
    expect(titles()).toEqual(['Cargo 2'])

    vi.mocked(getPending).mockResolvedValue([pending(1), pending(2)])
    answer.resolve()
    await flushPromises()
    expect(titles()).toEqual(['Cargo 1', 'Cargo 2'])
  })

  it('si falla y no quedó guardada, dice que no hay nada', async () => {
    const screen = await decideWhileOpen()
    screen.answer.reject(OFFLINE)
    await flushPromises()
    expect(screen.main.text()).toContain('Nada por completar')
  })

  it('un descarte no cuenta', async () => {
    vi.mocked(getPending).mockResolvedValue([])
    vi.mocked(swipeOffer).mockResolvedValueOnce(undefined)
    const { main } = await open()
    await saveDecision(idOf(1), 'LEFT')
    await flushPromises()
    expect(main.text()).toContain('Nada por completar')
    expect(getPending).toHaveBeenCalledOnce()
  })

  it('la oferta nueva se suma sin mover el foco ni mostrar la carga', async () => {
    const screen = await decideWhileOpen([pending(2)])
    const button = screen.button('Descartar Cargo 2 de Nube Canela Software')!.element
    button.focus()
    const list = deferred<PendingOffer[]>()
    vi.mocked(getPending).mockReturnValueOnce(list.promise)
    screen.answer.resolve()
    await flushPromises()
    expect(status(screen).exists()).toBe(false)

    list.resolve([pending(1), pending(2)])
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2'])
    expect(document.activeElement).toBe(button)
  })

  it('si la lista no se puede pedir de nuevo, queda la que estaba', async () => {
    const screen = await decideWhileOpen([pending(2)])
    vi.mocked(getPending).mockRejectedValueOnce(OFFLINE)
    screen.answer.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2'])
    expect(screen.main.find('[role="alert"]').exists()).toBe(false)
    expect(messages()).toEqual([`No pudimos actualizar la lista. ${OFFLINE.message}`])
  })

  it('y si estaba vacía lo avisa, porque la oferta sí se guardó', async () => {
    const screen = await decideWhileOpen()
    vi.mocked(getPending).mockRejectedValueOnce(OFFLINE)
    screen.answer.resolve()
    await flushPromises()
    expect(screen.main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    vi.mocked(getPending).mockResolvedValue([pending(1)])
    await screen.click('Reintentar')
    expect(names(screen)).toEqual(['Cargo 1'])
  })

  it('una respuesta anterior que llega tarde no cuenta', async () => {
    const old = deferred<PendingOffer[]>()
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    vi.mocked(getPending)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue([pending(1)])
    const screen = await open()
    void saveDecision(idOf(1), 'RIGHT')
    await flushPromises()
    answer.resolve()
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1'])

    old.reject(OFFLINE)
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1'])
    expect(screen.main.find('[role="alert"]').exists()).toBe(false)
  })

  it('si la anterior llega mientras la nueva sigue en camino, sigue buscando', async () => {
    const old = deferred<PendingOffer[]>()
    const latest = deferred<PendingOffer[]>()
    vi.mocked(getPending).mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)
    const screen = await open()
    await saveDecision(idOf(1), 'RIGHT')
    await flushPromises()

    old.resolve([])
    await flushPromises()
    expect(status(screen).text()).toBe('Buscando tus ofertas')

    latest.resolve([pending(1)])
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1'])
  })

  it.each(['antes', 'después'])(
    'lo que se descarta a la vez no vuelve si la lista llega %s que el descarte',
    async (order) => {
      const screen = await decideWhileOpen([pending(2), pending(3)])
      const discarded = deferred<void>()
      vi.mocked(discardPending).mockReturnValueOnce(discarded.promise)
      await screen.click('Descartar Cargo 2 de Nube Canela Software')
      blurDisabled()
      const list = deferred<PendingOffer[]>()
      vi.mocked(getPending).mockReturnValueOnce(list.promise)
      screen.answer.resolve()
      await flushPromises()

      if (order === 'antes') {
        // Built after the discard, whose answer is still on its way.
        list.resolve([pending(1), pending(3)])
        await flushPromises()
        expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
        discarded.resolve()
      } else {
        discarded.resolve()
        await flushPromises()
        expect(names(screen)).toEqual(['Cargo 3'])
        list.resolve([pending(1), pending(2), pending(3)])
      }
      await flushPromises()
      expect(names(screen)).toEqual(['Cargo 1', 'Cargo 3'])
      expect(focused()).toBe('Cargo 3')
    },
  )
})

describe('con una postulación todavía en camino', () => {
  async function applyWhileOpen() {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const screen = await open()
    void sendApplication({ jobOfferId: idOf(1), answers: [], coverLetter: null }).catch(() => {})
    await flushPromises()
    return { ...screen, answer }
  }

  it('al enviarse sale de la lista, y si tenía el foco pasa al título', async () => {
    const screen = await applyWhileOpen()
    screen.button('Postular a Cargo 1 de Nube Canela Software')!.element.focus()
    vi.mocked(getPending).mockResolvedValue([pending(2), pending(3, false)])
    screen.answer.reject(OFFLINE)
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    expect(focused()).toBe('Por completar')
  })

  it('con la lista vacía no la pide de nuevo, y el foco sigue en su enlace', async () => {
    vi.mocked(getPending).mockResolvedValue([])
    const screen = await applyWhileOpen()
    const link = screen.link('Ir a Explorar')!.element
    link.focus()
    vi.mocked(getPending).mockReturnValueOnce(deferred<PendingOffer[]>().promise)
    screen.answer.reject(OFFLINE)
    await flushPromises()
    expect(getPending).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(link)
  })

  it('si termina mientras se carga la lista, la pide de nuevo', async () => {
    const old = deferred<PendingOffer[]>()
    vi.mocked(getPending)
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce([pending(2)])
    const screen = await applyWhileOpen()
    screen.answer.reject(OFFLINE)
    await flushPromises()
    old.resolve([pending(1), pending(2)])
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 2'])
  })

  it('si la oferta cerró, deja de ofrecer postular y el foco pasa al título', async () => {
    const screen = await applyWhileOpen()
    const name = 'Postular a Cargo 1 de Nube Canela Software'
    screen.button(name)!.element.focus()
    vi.mocked(getPending).mockResolvedValue([pending(1, false), pending(2), pending(3, false)])
    screen.answer.reject(JOB_NOT_OPEN)
    await flushPromises()
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(screen.button(name)).toBeUndefined()
    expect(focused()).toBe('Por completar')
  })

  it('si no se guardó, sigue ahí y nada mueve el foco', async () => {
    const screen = await applyWhileOpen()
    const button = screen.button('Postular a Cargo 1 de Nube Canela Software')!.element
    button.focus()
    screen.answer.reject(OFFLINE)
    await flushPromises()
    expect(getPending).toHaveBeenCalledTimes(2)
    expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(document.activeElement).toBe(button)
  })
})

describe('descartar', () => {
  const UNKNOWN =
    'No sabemos si quitamos «Cargo 1 de Nube Canela Software» de la lista. Inténtalo de nuevo.'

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
    ['sin conexión', OFFLINE, UNKNOWN],
    ['con un error del servidor', new ApiRequestError(500, 'INTERNAL', 'Falló.'), UNKNOWN],
    [
      'con un rechazo',
      new ApiRequestError(429, 'RATE_LIMITED', 'Espera un momento.'),
      'No pudimos quitar «Cargo 1 de Nube Canela Software» de la lista. Inténtalo de nuevo.',
    ],
  ])(
    '%s queda en la lista, avisa y deja reintentar desde el mismo botón',
    async (_name, error, notice) => {
      const answer = deferred<void>()
      vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
      const screen = await open()
      await screen.click('Descartar Cargo 1 de Nube Canela Software')
      blurDisabled()
      answer.reject(error)
      await flushPromises()

      expect(names(screen)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
      expect(messages()).toEqual([notice])
      expect(document.activeElement).toBe(
        screen.button('Descartar Cargo 1 de Nube Canela Software')!.element,
      )

      await screen.click('Descartar Cargo 1 de Nube Canela Software')
      expect(names(screen)).toEqual(['Cargo 2', 'Cargo 3'])
    },
  )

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

  describe('al salir y volver con el descarte en camino', () => {
    const DISCARD_1 = 'Descartar Cargo 1 de Nube Canela Software'

    async function comeBack(list = [pending(1), pending(2)]) {
      vi.mocked(getPending).mockResolvedValue(list)
      const answer = deferred<void>()
      vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
      const screen = await open()
      await screen.click(DISCARD_1)
      await screen.router.push('/candidato/matches')
      await screen.router.push('/candidato/por-completar')
      await flushPromises()
      expect(names(screen)).toContain('Cargo 1')
      expect(screen.button(DISCARD_1)!.attributes('aria-busy')).toBe('true')
      return { ...screen, answer }
    }

    it('la oferta sigue ocupada y sale al guardarse', async () => {
      const screen = await comeBack()
      vi.mocked(getPending).mockResolvedValue([pending(2)])
      screen.answer.resolve()
      await flushPromises()
      expect(names(screen)).toEqual(['Cargo 2'])
    })

    it('si era la única, no muestra la carga', async () => {
      const screen = await comeBack([pending(1)])
      const list = deferred<PendingOffer[]>()
      vi.mocked(getPending).mockReturnValueOnce(list.promise)
      screen.answer.resolve()
      await flushPromises()
      expect(screen.main.text()).not.toContain('Buscando tus ofertas')
      list.resolve([])
      await flushPromises()
      expect(screen.main.text()).toContain('Nada por completar')
    })

    it('si falla avisa y se puede descartar otra vez', async () => {
      const screen = await comeBack()
      screen.answer.reject(OFFLINE)
      await flushPromises()
      expect(messages()).toEqual([
        'No sabemos si quitamos «Cargo 1 de Nube Canela Software» de la lista. Revisa Por completar.',
      ])
      const calls = vi.mocked(getPending).mock.calls.length
      await screen.click(DISCARD_1)
      expect(names(screen)).toEqual(['Cargo 2'])
      expect(getPending).toHaveBeenCalledTimes(calls)
    })
  })

  it('al descartar no pide la lista de nuevo', async () => {
    const screen = await open()
    await screen.click('Descartar Cargo 1 de Nube Canela Software')
    expect(getPending).toHaveBeenCalledOnce()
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
