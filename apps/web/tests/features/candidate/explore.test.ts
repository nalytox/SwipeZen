import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../../../src/api/candidate/applications'
import {
  countFeed,
  discardPending,
  getFeed,
  getOffer,
  swipeOffer,
} from '../../../src/api/candidate/feed'
import { ApiRequestError, fileUrl, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import {
  discardOffer,
  saveDecision,
  sendApplication,
} from '../../../src/features/candidate/deck/decisions'
import { createAuthGuard } from '../../../src/router/guards'
import { useAuthStore } from '../../../src/stores/auth'
import { deferred } from '../../deferred'
import {
  ALREADY_SWIPED,
  JOB_NOT_OPEN,
  mountExplore,
  NOT_FOUND,
  offerCard,
  OFFLINE,
  page,
  PROFILE_INCOMPLETE,
  publicOffer,
  stubScreen,
} from './mountExplore'

vi.mock('../../../src/api/candidate/applications')
vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/profile')

const APPLICATION_DUPLICATE = new ApiRequestError(409, 'APPLICATION_DUPLICATE', 'Ya postulaste.')

const NOT_CHANGED = 'Ya había una decisión guardada sobre «Cargo 1» y no se cambió.'

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const cards = (...numbers: number[]) => numbers.map((number) => offerCard(number))
type FeedPage = ReturnType<typeof page>

// The first download of a screen may take longer than what a test waits for it.
beforeAll(async () => {
  await import('../../../src/features/candidate/profile/ProfileView.vue')
}, 60_000)

beforeEach(() => {
  vi.resetAllMocks()
  stubScreen()
  vi.mocked(getFeed).mockResolvedValue(page(cards(1, 2)))
  vi.mocked(countFeed).mockResolvedValue(2)
  vi.mocked(swipeOffer).mockResolvedValue(undefined)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('imágenes de las empresas', () => {
  const requested: string[] = []
  const image = (number: number) => `00000000-0000-4000-9000-00000000000${number}`
  const withImage = (number: number) =>
    offerCard(number, { companyImageFileId: image(number), companyImageShape: 'WIDE' })

  beforeEach(() => {
    requested.length = 0
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          requested.push(url)
        }
      },
    )
  })

  it('en una pantalla muy baja, donde no se muestran, no las pide', async () => {
    stubScreen({ short: true })
    vi.mocked(getFeed).mockResolvedValue(page([withImage(1), withImage(2)]))
    await mountExplore()
    expect(requested).toEqual([])
  })

  it('pide antes las de las dos ofertas siguientes', async () => {
    vi.mocked(getFeed).mockResolvedValue(
      page([withImage(1), offerCard(2), withImage(3), withImage(4)]),
    )

    const { click } = await mountExplore()
    expect(requested).toEqual([fileUrl(image(3))])

    await click('Descartar')
    expect(requested).toContain(fileUrl(image(4)))
    expect(requested).not.toContain(fileUrl(image(1)))
  })
})

describe('explorar', () => {
  it('avisa que carga y muestra la primera oferta, sin aviso de ejemplo', async () => {
    const answer = deferred<FeedPage>()
    vi.mocked(getFeed).mockReturnValueOnce(answer.promise)

    const { main, titles, topCard } = await mountExplore()
    expect(titles()).toEqual(['Ofertas para ti'])
    expect(main.get('[role="status"]').text()).toBe('Buscando ofertas')

    answer.resolve(page(cards(1, 2)))
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(topCard().text()).toContain('Cargo 1')
    expect(main.find('[role="note"]').exists()).toBe(false)
  })

  it('si no carga, avisa y deja reintentar', async () => {
    vi.mocked(getFeed).mockRejectedValueOnce(OFFLINE)

    const { main, click, topCard } = await mountExplore()
    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')

    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(topCard().text()).toContain('Cargo 1')
  })

  it('sin ofertas dice que por ahora es todo, sin ofrecer volver a empezar', async () => {
    vi.mocked(getFeed).mockResolvedValue(page([]))

    const { main, button } = await mountExplore()
    expect(main.get('h2').text()).toBe('Por ahora es todo')
    expect(button('Quitar filtros')).toBeUndefined()
    expect(main.text()).not.toContain('Volver a empezar')
  })

  it('la tarjeta dice la empresa, el cargo, el sueldo y el resumen', async () => {
    const { topCard } = await mountExplore()

    for (const text of ['Nube Canela Software', 'Cargo 1', 'Desde $1.200.000', 'Resumen 1']) {
      expect(topCard().text()).toContain(text)
    }
  })

  it('«Ver detalle» conserva los filtros y sigue a la oferta de arriba', async () => {
    const { topCard, click } = await mountExplore('/candidato?area=Salud')
    const href = () => topCard().get('a').attributes('href')
    expect(href()).toBe(`/candidato/ofertas/${offerCard(1).id}?area=Salud`)

    await click('Descartar')
    expect(href()).toBe(`/candidato/ofertas/${offerCard(2).id}?area=Salud`)
  })

  it('el menú tiene encendida "Explorar", como la página actual', async () => {
    const { wrapper } = await mountExplore()
    const lit = wrapper.get('nav').findAll('[aria-current]')
    expect(lit.map((link) => [link.text(), link.attributes('aria-current')])).toEqual([
      ['Explorar', 'page'],
    ])
  })

  it('en el teléfono no pide el detalle', async () => {
    await mountExplore()
    expect(getOffer).not.toHaveBeenCalled()
  })
})

describe('páginas', () => {
  it('pide la siguiente cuando quedan 3, con los mismos filtros', async () => {
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(1, 2, 3, 4, 5), 'cursor-1'))
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(6)))

    const { click } = await mountExplore('/candidato?area=Salud')
    await click('Descartar')
    expect(getFeed).toHaveBeenCalledTimes(1)

    await click('Descartar')
    expect(getFeed).toHaveBeenCalledTimes(2)
    expect(vi.mocked(getFeed).mock.calls[1]!.slice(0, 2)).toEqual([
      { category: 'Salud' },
      'cursor-1',
    ])
  })

  it('no dice que es todo mientras falta una página', async () => {
    const next = deferred<FeedPage>()
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(1), 'cursor-1'))
    vi.mocked(getFeed).mockReturnValueOnce(next.promise)

    const { main, click, topCard } = await mountExplore()
    await click('Descartar')
    expect(main.text()).not.toContain('Por ahora es todo')
    expect(main.get('[role="status"]').text()).toBe('Buscando ofertas')

    next.resolve(page(cards(2)))
    await flushPromises()
    expect(topCard().text()).toContain('Cargo 2')

    await click('Descartar')
    expect(main.text()).toContain('Por ahora es todo')
  })

  it('si la siguiente falla no molesta, y al acabarse las tarjetas se puede reintentar', async () => {
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(1), 'cursor-1'))
    vi.mocked(getFeed).mockRejectedValueOnce(OFFLINE).mockRejectedValueOnce(OFFLINE)

    const { main, click, topCard } = await mountExplore()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(messages()).toEqual([])

    await click('Descartar')
    expect(main.text()).not.toContain('Por ahora es todo')
    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')

    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(2)))
    await click('Reintentar')
    expect(vi.mocked(getFeed).mock.lastCall![1]).toBe('cursor-1')
    expect(topCard().text()).toContain('Cargo 2')
  })
})

describe('decidir', () => {
  it.each([
    ['Descartar', 'LEFT'],
    ['Me interesa', 'RIGHT'],
  ] as const)('«%s» guarda la decisión y pasa a la siguiente', async (name, direction) => {
    const { click, topCard } = await mountExplore()
    await click(name)

    expect(swipeOffer).toHaveBeenCalledExactlyOnceWith(offerCard(1).id, direction)
    expect(topCard().text()).toContain('Cargo 2')
    expect(messages()).toEqual([])
  })

  it('si no se guarda, un aviso dice cuál y la tarjeta vuelve detrás de la que está a la vista', async () => {
    const answer = deferred<void>()
    vi.mocked(getFeed).mockResolvedValue(page(cards(1, 2, 3)))
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)

    const { click, topCard } = await mountExplore()
    await click('Me interesa')
    answer.reject(OFFLINE)
    await flushPromises()

    expect(topCard().text()).toContain('Cargo 2')
    expect(messages()).toEqual([
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
    ])

    await click('Descartar')
    expect(topCard().text()).toContain('Cargo 1')
    await click('Me interesa')
    expect(swipeOffer).toHaveBeenLastCalledWith(offerCard(1).id, 'RIGHT')
    expect(topCard().text()).toContain('Cargo 3')
  })

  it('vuelve también si falla mientras la tarjeta aún sale', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    const { main, click, topCard } = await mountExplore()
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    vi.useFakeTimers()
    await click('Me interesa')
    await vi.advanceTimersByTimeAsync(100)
    answer.reject(OFFLINE)
    await vi.advanceTimersByTimeAsync(100)
    expect(messages()).toHaveLength(1)
    expect(topCard().text()).toContain('Cargo 1')

    await vi.advanceTimersByTimeAsync(2000)
    vi.useRealTimers()
    expect(main.findAll('[data-swipe-card]')).toHaveLength(1)
    expect(topCard().text()).toContain('Cargo 2')

    // And it can be decided again.
    await click('Descartar')
    await vi.waitFor(() => expect(topCard().text()).toContain('Cargo 1'))
    await click('Descartar')
    expect(swipeOffer).toHaveBeenLastCalledWith(offerCard(1).id, 'LEFT')
  })

  it('vuelve también si era la última', async () => {
    const answer = deferred<void>()
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)

    const { main, click, topCard } = await mountExplore()
    await click('Descartar')
    expect(main.text()).toContain('Por ahora es todo')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(topCard().text()).toContain('Cargo 1')
  })

  it('si ya estaba decidida no dice nada y sigue', async () => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(ALREADY_SWIPED)

    const { click, topCard } = await mountExplore()
    await click('Descartar')

    expect(topCard().text()).toContain('Cargo 2')
    expect(messages()).toEqual([])
  })

  // The API may save a decision whose answer never arrives.
  it.each([
    [
      'Me interesa',
      'Descartar',
      ['Ya había una decisión guardada sobre «Cargo 1» y no se cambió.'],
    ],
    ['Descartar', 'Descartar', []],
  ])(
    'si falla «%s» y al elegir «%s» ya estaba decidida, avisa solo si cambió',
    async (first, second, expected) => {
      vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
      vi.mocked(swipeOffer).mockRejectedValueOnce(OFFLINE).mockRejectedValueOnce(ALREADY_SWIPED)

      const { click, topCard } = await mountExplore()
      await click(first)
      for (const { id } of [...toasts.value]) dismiss(id)
      await click(second)

      expect(topCard().exists()).toBe(false)
      expect(messages()).toEqual(expected)
    },
  )

  it('una respuesta perdida de otra oferta no cuenta para esta', async () => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(OFFLINE).mockRejectedValueOnce(ALREADY_SWIPED)
    const { click, topCard } = await mountExplore()
    await click('Me interesa')
    for (const { id } of [...toasts.value]) dismiss(id)
    expect(topCard().text()).toContain('Cargo 2')
    await click('Descartar')
    expect(swipeOffer).toHaveBeenLastCalledWith(offerCard(2).id, 'LEFT')
    expect(messages()).toEqual([])
  })

  it('avisa también si la que era distinta falló antes que otra igual', async () => {
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
    vi.mocked(swipeOffer)
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(ALREADY_SWIPED)

    const { click } = await mountExplore()
    await click('Me interesa')
    await click('Descartar')
    await click('Descartar')

    expect(messages().at(-1)).toBe('Ya había una decisión guardada sobre «Cargo 1» y no se cambió.')
  })

  // The list was built before the API saved it, on a screen that the person already left.
  it.each<[string, string, string[], (id: string) => Promise<unknown>]>([
    ['un descarte', 'Me interesa', [NOT_CHANGED], (id) => saveDecision(id, 'LEFT')],
    ['un descarte', 'Descartar', [], (id) => saveDecision(id, 'LEFT')],
    ['un «Me interesa»', 'Descartar', [NOT_CHANGED], (id) => saveDecision(id, 'RIGHT')],
    [
      'una postulación',
      'Descartar',
      [NOT_CHANGED],
      (id) => sendApplication({ jobOfferId: id, answers: [], coverLetter: null }),
    ],
  ])(
    'si %s de otra pantalla se guardó sin respuesta, «%s» avisa solo si cambió',
    async (_name, second, expected, send) => {
      vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
      const answer = deferred<never>()
      vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
      vi.mocked(apply).mockReturnValueOnce(answer.promise)
      const { router, wrapper } = await mountExplore('/candidato/matches')
      void send(offerCard(1).id).catch(() => {})
      await router.push('/candidato')
      await flushPromises()
      answer.reject(OFFLINE)
      await flushPromises()

      vi.mocked(swipeOffer).mockReset()
      vi.mocked(swipeOffer).mockRejectedValueOnce(ALREADY_SWIPED)
      await wrapper
        .findAll('main button')
        .find((button) => button.text() === second)!
        .trigger('click')
      await flushPromises()
      expect(swipeOffer).toHaveBeenCalledOnce()
      expect(messages()).toEqual(expected)
    },
  )

  it('si la primera se rechazó sin guardarse, la contraria no avisa', async () => {
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
    vi.mocked(swipeOffer)
      .mockRejectedValueOnce(new ApiRequestError(429, 'RATE_LIMITED', 'Espera un momento.'))
      .mockRejectedValueOnce(ALREADY_SWIPED)
    const { click } = await mountExplore()
    await click('Me interesa')
    for (const { id } of [...toasts.value]) dismiss(id)
    await click('Descartar')
    expect(swipeOffer).toHaveBeenCalledTimes(2)
    expect(messages()).toEqual([])
  })

  it('un descarte de Por completar sin respuesta no cuenta como un «Me interesa»', async () => {
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
    vi.mocked(discardPending).mockRejectedValueOnce(OFFLINE)
    vi.mocked(swipeOffer).mockRejectedValueOnce(ALREADY_SWIPED)
    const { click } = await mountExplore()
    await expect(discardOffer(offerCard(1).id)).rejects.toThrow()
    await click('Descartar')
    expect(messages()).toEqual([])
  })

  it('lo que quedó sin respuesta no se le cuenta a la cuenta siguiente', async () => {
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))
    vi.mocked(swipeOffer).mockRejectedValueOnce(OFFLINE)
    const first = await mountExplore()
    await first.click('Me interesa')
    for (const { id } of [...toasts.value]) dismiss(id)
    first.wrapper.unmount()

    vi.mocked(swipeOffer).mockRejectedValueOnce(ALREADY_SWIPED)
    const { click } = await mountExplore()
    await click('Descartar')
    expect(messages()).toEqual([])
  })

  describe('con el envío todavía en camino', () => {
    async function leaveWhileSending() {
      const answer = deferred<void>()
      vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
      const screen = await mountExplore()
      await screen.click('Me interesa')
      await screen.router.push('/candidato/matches')
      await flushPromises()
      const comeBack = async () => {
        await screen.router.push('/candidato')
        await flushPromises()
        expect(getFeed).toHaveBeenCalledTimes(2)
        return screen.wrapper.get('[data-swipe-card]').text()
      }
      return { ...screen, answer, comeBack }
    }

    it('la oferta no reaparece al volver, ni cambia la que está a la vista si falla', async () => {
      const { answer, comeBack, wrapper } = await leaveWhileSending()
      expect(await comeBack()).toContain('Cargo 2')

      answer.reject(OFFLINE)
      await flushPromises()
      expect(wrapper.get('[data-swipe-card]').text()).toContain('Cargo 2')
      expect(messages()).toHaveLength(1)
    })

    it('si falló antes de volver, está de nuevo', async () => {
      const { answer, comeBack } = await leaveWhileSending()
      answer.reject(OFFLINE)
      await flushPromises()
      expect(await comeBack()).toContain('Cargo 1')
    })

    it.each<[string, ApiRequestError, string[]]>([
      ['no se envía', OFFLINE, ['Cargo 2', 'Cargo 1']],
      ['ya había postulado', APPLICATION_DUPLICATE, ['Cargo 2']],
    ])(
      'una postulación oculta su oferta, y si %s quedan las que se pueden decidir',
      async (_name, error, left) => {
        const answer = deferred<ApplicationForCandidate>()
        vi.mocked(apply).mockReturnValueOnce(answer.promise)
        const { router, wrapper, click } = await mountExplore('/candidato/matches')
        const input = { jobOfferId: offerCard(1).id, answers: [], coverLetter: null }
        void sendApplication(input).catch(() => {})
        await router.push('/candidato')
        await flushPromises()
        const card = () => wrapper.find('[data-swipe-card]')
        expect(card().text()).toContain('Cargo 2')

        answer.reject(error)
        await flushPromises()
        const seen: string[] = []
        while (card().exists()) {
          seen.push(card().get('h2').text())
          await click('Descartar')
        }
        expect(seen).toEqual(left)
      },
    )

    it('la cuenta siguiente sí la ve', async () => {
      const { wrapper } = await leaveWhileSending()
      wrapper.unmount()
      const { topCard } = await mountExplore('/candidato', {
        userId: '1b0c6a52-7f3e-4d19-9a84-5e2d3c4b6f70',
      })
      expect(topCard().text()).toContain('Cargo 1')
    })
  })

  it.each([JOB_NOT_OPEN, NOT_FOUND])(
    'si ya no está disponible avisa y no vuelve',
    async (error) => {
      vi.mocked(swipeOffer).mockRejectedValueOnce(error)

      const { click, topCard } = await mountExplore()
      await click('Me interesa')

      expect(topCard().text()).toContain('Cargo 2')
      expect(messages()).toEqual(['«Cargo 1» ya no está disponible.'])
    },
  )

  it('sin perfil avisa una vez y lleva a completarlo', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)

    const { click, router } = await mountExplore()
    await click('Me interesa')
    await click('Me interesa')
    first.reject(PROFILE_INCOMPLETE)
    second.reject(PROFILE_INCOMPLETE)
    await flushPromises()

    expect(messages()).toEqual(['Completa tu perfil para empezar a decidir.'])
    // The screen is loaded on demand.
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.profile'))
  })

  // Who creates an account has that screen right before this one.
  it('sin perfil, lleva a completarlo también después de un Atrás a Ingresar', async () => {
    vi.mocked(swipeOffer).mockRejectedValue(PROFILE_INCOMPLETE)
    const { click, go, router } = await mountExplore('/candidato', { before: '/ingresar' })
    const auth = useAuthStore()
    auth.accessToken = 'access-1'
    router.beforeEach(createAuthGuard(auth))
    await go(-1)
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/candidato'))
    await click('Me interesa')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.profile'))
  })

  it('si no se llega al perfil, la tarjeta vuelve y otro intento avisa de nuevo', async () => {
    vi.mocked(swipeOffer).mockRejectedValue(PROFILE_INCOMPLETE)

    const { click, router, topCard } = await mountExplore()
    router.beforeEach((to) => to.name !== 'candidate.profile')
    await click('Me interesa')
    await click('Me interesa')

    expect(topCard().text()).toContain('Cargo 1')
    expect(messages()).toHaveLength(2)
  })

  it('un error que llega después de salir avisa igual, sin mover a nadie', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)

    const { click, router } = await mountExplore()
    await click('Me interesa')
    await router.push('/candidato/matches')
    await flushPromises()
    answer.reject(PROFILE_INCOMPLETE)
    await flushPromises()

    expect(messages()).toHaveLength(1)
    expect(router.currentRoute.value.name).toBe('candidate.matches')
  })

  it('sin perfil, no desvía a quien ya iba a otra pantalla', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router } = await mountExplore()
    await click('Me interesa')
    // As a screen that takes a while to download.
    const download = deferred<void>()
    router.beforeResolve((to) => (to.name === 'candidate.matches' ? download.promise : undefined))
    const leaving = router.push('/candidato/matches')
    await flushPromises()
    answer.reject(PROFILE_INCOMPLETE)
    await flushPromises()
    download.resolve()
    await leaving
    await flushPromises()

    expect(messages()).toHaveLength(1)
    expect(router.currentRoute.value.name).toBe('candidate.matches')
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['sin perfil', PROFILE_INCOMPLETE],
  ])('si entró otra cuenta y falla %s, no le avisa ni la mueve', async (_name, error) => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router } = await mountExplore()
    const push = vi.spyOn(router, 'push')
    await click('Descartar')
    startNewSession()
    answer.reject(error)
    await flushPromises()

    expect(messages()).toEqual([])
    expect(push).not.toHaveBeenCalled()
  })
})

describe('filtros puestos', () => {
  it('el enlace los cuenta', async () => {
    const none = await mountExplore()
    expect(none.link('Filtros')).toBeDefined()
    none.wrapper.unmount()

    const one = await mountExplore('/candidato?area=Salud')
    expect(one.link('1 filtro')).toBeDefined()
    one.wrapper.unmount()

    const two = await mountExplore('/candidato?area=Salud&modalidad=remoto&modalidad=hibrido')
    expect(two.link('2 filtros')).toBeDefined()
  })

  it('sin resultados deja cambiarlos o quitarlos', async () => {
    vi.mocked(getFeed).mockResolvedValueOnce(page([]))

    const { main, link, click, topCard, router } = await mountExplore('/candidato?area=Salud')
    expect(main.get('h2').text()).toBe('Nada con estos filtros')
    expect(link('Cambiar filtros')!.attributes('href')).toContain('filtros=1')

    await click('Quitar filtros')
    expect(router.currentRoute.value.fullPath).toBe('/candidato')
    expect(vi.mocked(getFeed).mock.lastCall![0]).toEqual({})
    expect(topCard().text()).toContain('Cargo 1')
    expect(document.activeElement?.textContent).toContain('Ofertas para ti')
  })

  it('al cambiarlos parte de cero y descarta la respuesta de los anteriores', async () => {
    const old = deferred<FeedPage>()
    vi.mocked(getFeed).mockReturnValueOnce(old.promise)
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(7)))

    const { main, router, topCard } = await mountExplore()
    await router.replace('/candidato?area=Salud')
    await flushPromises()
    expect(topCard().text()).toContain('Cargo 7')

    old.resolve(page(cards(1), 'cursor-viejo'))
    await flushPromises()
    expect(main.text()).not.toContain('Cargo 1')
    expect(getFeed).toHaveBeenCalledTimes(2)
  })

  it('un error de los filtros anteriores tampoco se muestra', async () => {
    const old = deferred<FeedPage>()
    vi.mocked(getFeed).mockReturnValueOnce(old.promise)
    vi.mocked(getFeed).mockReturnValueOnce(deferred<FeedPage>().promise)

    const { main, router } = await mountExplore()
    await router.replace('/candidato?area=Salud')
    old.reject(OFFLINE)
    await flushPromises()

    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.find('[role="status"]').exists()).toBe(true)
  })

  it('lo recién decidido no vuelve aunque la lista nueva aún lo traiga', async () => {
    vi.mocked(swipeOffer).mockReturnValueOnce(deferred<void>().promise)

    const { click, router, topCard } = await mountExplore()
    await click('Descartar')
    await router.replace('/candidato?area=Salud')
    await flushPromises()

    expect(topCard().text()).toContain('Cargo 2')
  })

  it('al decidir la última con filtros también deja cambiarlos o quitarlos', async () => {
    vi.mocked(getFeed).mockResolvedValueOnce(page(cards(1)))
    const { main, click, link, router } = await mountExplore('/candidato?area=Salud')
    await click('Descartar')
    expect(main.get('h2').text()).toBe('Por ahora es todo')
    expect(main.text()).toContain('Viste todas las ofertas con estos filtros.')
    expect(link('Cambiar filtros')!.attributes('href')).toContain('filtros=1')

    await click('Quitar filtros')
    expect(router.currentRoute.value.fullPath).toBe('/candidato')
    expect(document.activeElement?.textContent).toContain('Ofertas para ti')
  })

  it('una decisión que falla tras cambiar los filtros devuelve la tarjeta', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    vi.mocked(getFeed).mockResolvedValue(page(cards(1)))

    const { main, click, router, topCard } = await mountExplore()
    await click('Me interesa')
    await router.replace('/candidato?area=Salud')
    await flushPromises()
    expect(topCard().exists()).toBe(false)
    expect(main.text()).not.toContain('Nada con estos filtros')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(topCard().text()).toContain('Cargo 1')
    expect(messages()).toEqual([
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
    ])
  })

  it.each([
    ['trae', [1, 2]],
    ['ya no trae', [2]],
  ])(
    'si la lista nueva %s la oferta que falló, no cambia la que está a la vista',
    async (_case, ids) => {
      const answer = deferred<void>()
      vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)

      const { click, router, topCard } = await mountExplore()
      await click('Me interesa')
      vi.mocked(getFeed).mockResolvedValue(page(cards(...ids)))
      await router.replace('/candidato?area=Salud')
      await flushPromises()
      answer.reject(OFFLINE)
      await flushPromises()

      expect(topCard().text()).toContain('Cargo 2')
      expect(messages()).toHaveLength(1)
    },
  )

  it('una página que trae solo lo ya decidido pasa a la siguiente', async () => {
    vi.mocked(swipeOffer).mockReturnValueOnce(deferred<void>().promise)
    vi.mocked(getFeed)
      .mockResolvedValueOnce(page(cards(1)))
      .mockResolvedValueOnce(page(cards(1), 'cursor-1'))
      .mockResolvedValueOnce(page(cards(2)))

    const { click, router, topCard } = await mountExplore()
    await click('Descartar')
    await router.replace('/candidato?area=Salud')
    await flushPromises()

    expect(vi.mocked(getFeed).mock.lastCall![1]).toBe('cursor-1')
    expect(topCard().text()).toContain('Cargo 2')
  })

  it('al irse a otra pantalla no pide la lista sin filtros', async () => {
    const { router } = await mountExplore('/candidato?area=Salud')
    await router.push('/candidato/matches')
    await flushPromises()

    expect(getFeed).toHaveBeenCalledTimes(1)
  })
})

describe('en escritorio', () => {
  beforeEach(() => {
    stubScreen({ desktop: true })
    vi.mocked(getOffer).mockImplementation((id) =>
      Promise.resolve(publicOffer(Number(id.slice(-12)))),
    )
  })

  const detail = (main: Awaited<ReturnType<typeof mountExplore>>['main']) =>
    main.get('[aria-label="Detalle de la oferta"]')

  it('muestra al lado el detalle de la oferta de arriba', async () => {
    const { main, click, topCard } = await mountExplore()
    expect(detail(main).text()).toContain('Funciones 1')
    expect(topCard().find('a').exists()).toBe(false)

    await click('Descartar')
    expect(detail(main).text()).toContain('Funciones 2')
  })

  it('tiene su propia carga y su propio error', async () => {
    const answer = deferred<ReturnType<typeof publicOffer>>()
    vi.mocked(getOffer).mockReturnValueOnce(answer.promise)

    const { main, click } = await mountExplore()
    expect(detail(main).get('[role="status"]').text()).toBe('Cargando el detalle')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(detail(main).get('[role="alert"]').text()).toContain('No pudimos conectar')

    await click('Reintentar')
    expect(document.activeElement).toBe(detail(main).element)
    expect(detail(main).text()).toContain('Funciones 1')
  })

  it('los filtros van en el lugar del detalle, con la tarjeta a la vista', async () => {
    const { main, follow, topCard } = await mountExplore()
    await follow('Filtros')

    expect(main.find('[aria-label="Detalle de la oferta"]').exists()).toBe(false)
    expect(main.text()).toContain('Cualquier modalidad')
    expect(topCard().exists()).toBe(true)
  })

  it('sin resultados y con los filtros abiertos solo ofrece quitarlos', async () => {
    vi.mocked(getFeed).mockResolvedValue(page([]))
    const { main, link, button } = await mountExplore('/candidato?area=Salud&filtros=1')

    expect(main.text()).toContain('Nada con estos filtros')
    expect(link('Cambiar filtros')).toBeUndefined()
    expect(button('Quitar filtros')).toBeDefined()
  })
})
