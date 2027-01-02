import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getFeed, getOffer, getPending, swipeOffer } from '../../../src/api/candidate/feed'
import { getOwnProfile, getResumes } from '../../../src/api/candidate/profile'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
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
import { PROFILE } from './mountProfile'

vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/profile')

const OFFER = publicOffer(1)
const PATH = `/candidato/ofertas/${OFFER.id}`

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)

type Screen = Awaited<ReturnType<typeof mountExplore>>

// As a screen that takes a while to download.
function holdNavigation(router: Screen['router']) {
  const download = deferred<void>()
  router.beforeResolve(() => download.promise)
  return download
}

// A browser takes the focus from a button when it is disabled, and jsdom does not.
function dropFocus(element: HTMLElement) {
  expect(element.matches(':disabled')).toBe(true)
  element.blur()
  expect(document.activeElement).toBe(document.body)
}

// Its first load may take longer than vi.waitFor does.
beforeAll(async () => {
  await import('../../../src/features/candidate/applications/ApplyView.vue')
}, 60_000)

beforeEach(() => {
  vi.resetAllMocks()
  stubScreen()
  vi.mocked(getOffer).mockResolvedValue(OFFER)
  vi.mocked(getFeed).mockResolvedValue(page([]))
  vi.mocked(getPending).mockResolvedValue([])
  vi.mocked(swipeOffer).mockResolvedValue(undefined)
  vi.mocked(getOwnProfile).mockResolvedValue(PROFILE)
  vi.mocked(getResumes).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.unstubAllGlobals()
})

describe('detalle de la oferta', () => {
  it('avisa que carga y muestra todo, sin llevar a postular', async () => {
    const answer = deferred<typeof OFFER>()
    vi.mocked(getOffer).mockReturnValueOnce(answer.promise)

    const { main, titles } = await mountExplore(PATH)
    expect(main.get('[role="status"]').text()).toBe('Cargando la oferta')

    answer.resolve(OFFER)
    await flushPromises()
    expect(titles()).toEqual(['Cargo 1'])
    expect(main.findAll('h2').map((h2) => h2.text())).toEqual([
      'Qué harás',
      'Qué piden',
      'A quién buscan',
      'Qué ofrecen',
      'Te van a preguntar',
      'Sobre Nube Canela Software',
    ])
    for (const text of [
      'Desde $1.200.000',
      'Híbrido en Rancagua',
      'Contrato indefinido',
      'Resumen 1',
      'Funciones 1',
      '¿Tienes experiencia con SQL?',
      'Hacemos reservas en línea.',
    ]) {
      expect(main.text()).toContain(text)
    }
    expect(main.find('a[href*="postular"]').exists()).toBe(false)
  })

  it('el menú tiene encendida "Explorar"', async () => {
    const { wrapper } = await mountExplore(PATH)
    const lit = wrapper.get('nav').findAll('[aria-current]')
    expect(lit.map((link) => [link.text(), link.attributes('aria-current')])).toEqual([
      ['Explorar', 'true'],
    ])
  })

  it('omite lo que la oferta no trae', async () => {
    vi.mocked(getOffer).mockResolvedValue({
      ...OFFER,
      contractType: 'Plazo fijo, 6 meses',
      sectionBenefits: null,
      questions: [],
      employer: { ...OFFER.employer, description: null, city: null, country: null },
    })

    const { main } = await mountExplore(PATH)
    expect(main.findAll('h2').map((h2) => h2.text())).toEqual([
      'Qué harás',
      'Qué piden',
      'A quién buscan',
    ])
    expect(main.text()).toContain('Plazo fijo, 6 meses')
  })

  it('si no existe lo dice y ofrece volver con los filtros', async () => {
    vi.mocked(getOffer).mockRejectedValue(NOT_FOUND)

    const { main, link } = await mountExplore(`${PATH}?area=Salud`)
    expect(main.text()).toContain('No encontramos esta oferta')
    expect(link('Volver a explorar')!.attributes('href')).toBe('/candidato?area=Salud')
  })

  it('si falla la carga deja reintentar', async () => {
    vi.mocked(getOffer).mockRejectedValueOnce(OFFLINE)

    const { main, click, titles } = await mountExplore(PATH)
    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')

    await click('Reintentar')
    expect(titles()).toEqual(['Cargo 1'])
    // On the screen itself: what had the focus is gone.
    expect(document.activeElement?.contains(main.get('h1').element)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('al cambiar de oferta carga la nueva y descarta la anterior', async () => {
    const old = deferred<typeof OFFER>()
    vi.mocked(getOffer).mockReturnValueOnce(old.promise)
    vi.mocked(getOffer).mockResolvedValueOnce(publicOffer(2))

    const { router, titles } = await mountExplore(PATH)
    await router.push(`/candidato/ofertas/${publicOffer(2).id}`)
    await flushPromises()
    old.resolve(OFFER)
    await flushPromises()

    expect(titles()).toEqual(['Cargo 2'])
  })

  it('la carga que se cancela al cambiar de oferta no muestra un error en la nueva', async () => {
    const old = deferred<typeof OFFER>()
    const latest = deferred<typeof OFFER>()
    vi.mocked(getOffer).mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise)

    const { main, router, titles } = await mountExplore(PATH)
    await router.push(`/candidato/ofertas/${publicOffer(2).id}`)
    old.reject(new DOMException('', 'AbortError'))
    await flushPromises()
    expect(main.find('[role="alert"]').exists()).toBe(false)

    latest.resolve(publicOffer(2))
    await flushPromises()
    expect(titles()).toEqual(['Cargo 2'])
  })
})

describe('decidir en el detalle', () => {
  it('espera la respuesta, no se envía dos veces y abre el asistente con los filtros', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)

    const { button, router } = await mountExplore(`${PATH}?area=Salud`)
    const accept = button('Me interesa')!
    const reject = button('Descartar')!
    // All in the same tick, before the buttons are shown as disabled.
    void accept.trigger('click')
    void accept.trigger('click')
    void reject.trigger('click')
    await flushPromises()

    expect(swipeOffer).toHaveBeenCalledExactlyOnceWith(OFFER.id, 'RIGHT')
    expect(accept.attributes('aria-busy')).toBe('true')
    expect(reject.attributes('disabled')).toBeDefined()
    expect(router.currentRoute.value.name).toBe('candidate.offer')

    answer.resolve()
    await flushPromises()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(`${PATH}/postular?area=Salud`),
    )
    expect(messages()).toEqual([])
  })

  it('volver atrás desde el asistente no abre la oferta ya decidida', async () => {
    const { click, router, go } = await mountExplore(PATH, { before: '/candidato' })
    await click('Me interesa')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.apply'))
    await go(-1)

    expect(router.currentRoute.value.name).toBe('candidate.home')
  })

  it('sin perfil, «Me interesa» lleva a completarlo para seguir con la postulación', async () => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(PROFILE_INCOMPLETE)
    const { click, router } = await mountExplore(PATH)
    await click('Me interesa')

    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(`/candidato/perfil?postular=${OFFER.id}`),
    )
  })

  it('«Descartar» vuelve con los filtros y sin aviso', async () => {
    const { click, router } = await mountExplore(`${PATH}?area=Salud`)
    await click('Descartar')

    expect(swipeOffer).toHaveBeenCalledExactlyOnceWith(OFFER.id, 'LEFT')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/candidato?area=Salud'))
    expect(messages()).toEqual([])
  })

  it('«Descartar» una ya decidida avisa y vuelve a Explorar', async () => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(ALREADY_SWIPED)
    const { click, router } = await mountExplore(PATH)
    await click('Descartar')

    expect(messages()).toEqual(['Ya habías decidido sobre esta oferta.'])
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.home'))
  })

  it.each([
    ['ya decidida, abre el asistente', ALREADY_SWIPED, [], 'candidate.apply'],
    ['pausada', JOB_NOT_OPEN, ['«Cargo 1» ya no está disponible.'], 'candidate.home'],
    ['borrada', NOT_FOUND, ['«Cargo 1» ya no está disponible.'], 'candidate.home'],
    [
      'sin perfil',
      PROFILE_INCOMPLETE,
      ['Completa tu perfil para empezar a decidir.'],
      'candidate.profile',
    ],
  ])('%s', async (_name, error, notices, destination) => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(error)
    const { click, router } = await mountExplore(PATH)
    await click('Me interesa')

    expect(messages()).toEqual(notices)
    // The screen is loaded on demand.
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe(destination))
  })

  it('si falla se queda, avisa y deja reintentar desde el mismo botón', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, button, router } = await mountExplore(PATH)
    const accept = button('Me interesa')!.element
    await click('Me interesa')
    dropFocus(accept)
    answer.reject(OFFLINE)
    await flushPromises()

    expect(messages()).toEqual([
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Inténtalo de nuevo.',
    ])
    expect(router.currentRoute.value.name).toBe('candidate.offer')
    expect(document.activeElement).toBe(accept)

    await click('Me interesa')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.apply'))
  })

  it('si la API la rechaza, dice que no se guardó', async () => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(
      new ApiRequestError(429, 'RATE_LIMITED', 'Espera un momento.'),
    )
    const { click } = await mountExplore(PATH)
    await click('Me interesa')
    expect(messages()).toEqual(['No se guardó tu decisión sobre «Cargo 1». Inténtalo de nuevo.'])
  })

  it('si falla y la persona ya movió el foco, no se lo quita', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, link } = await mountExplore(PATH)
    await click('Me interesa')
    const elsewhere = link('Volver a explorar')!.element
    elsewhere.focus()
    answer.reject(OFFLINE)
    await flushPromises()

    expect(document.activeElement).toBe(elsewhere)
  })

  it('ya guardada, no se puede decidir otra vez mientras se descarga el asistente', async () => {
    const { button, click, router } = await mountExplore(PATH)
    const download = holdNavigation(router)
    // Its name changes while it is busy.
    const accept = button('Me interesa')!
    await click('Me interesa')

    expect(router.currentRoute.value.name).toBe('candidate.offer')
    expect(accept.attributes('aria-busy')).toBe('true')
    expect(button('Descartar')!.attributes('disabled')).toBeDefined()

    download.resolve()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.apply'))
  })

  it.each([
    [
      'el asistente',
      'Me interesa',
      null,
      [
        '«Cargo 1» quedó en Por completar, pero no pudimos abrir la postulación. Inténtalo de nuevo.',
      ],
    ],
    [
      'el asistente de una ya decidida',
      'Me interesa',
      ALREADY_SWIPED,
      ['No pudimos abrir la postulación. Inténtalo de nuevo.'],
    ],
    [
      'el perfil',
      'Me interesa',
      PROFILE_INCOMPLETE,
      [
        'Completa tu perfil para empezar a decidir.',
        'No pudimos abrir tu perfil. Inténtalo de nuevo.',
      ],
    ],
    ['Explorar', 'Descartar', null, ['No pudimos abrir Explorar. Inténtalo de nuevo.']],
  ])(
    'si no se puede descargar %s, lo dice y deja reintentar',
    async (_name, action, error, notices) => {
      // The router warns about it by itself.
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      if (error) vi.mocked(swipeOffer).mockRejectedValueOnce(error)
      const { button, click, router } = await mountExplore(PATH)
      const download = holdNavigation(router)
      const pressed = button(action)!
      await click(action)
      dropFocus(pressed.element)
      download.reject(new TypeError('Failed to fetch dynamically imported module'))

      await vi.waitFor(() => expect(messages()).toEqual(notices))
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('candidate.offer')
      expect(pressed.attributes('disabled')).toBeUndefined()
      expect(document.activeElement).toBe(pressed.element)
    },
  )

  it('la decisión de una oferta no pasa a la siguiente', async () => {
    const first = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(first.promise)
    const second = publicOffer(2)
    const { click, button, router } = await mountExplore(PATH)
    await click('Me interesa')
    vi.mocked(getOffer).mockResolvedValue(second)
    await router.push(`/candidato/ofertas/${second.id}`)
    await flushPromises()

    expect(button('Me interesa')!.attributes('aria-busy')).toBeUndefined()
    expect(button('Descartar')!.attributes('disabled')).toBeUndefined()

    first.reject(OFFLINE)
    await flushPromises()
    expect(document.activeElement).not.toBe(button('Me interesa')!.element)
    expect(router.currentRoute.value.path).toContain(second.id)

    await click('Descartar')
    expect(swipeOffer).toHaveBeenLastCalledWith(second.id, 'LEFT')
  })

  it('si la persona ya está en otra oferta, la respuesta no la mueve', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const second = publicOffer(2)
    const { click, router } = await mountExplore(PATH)
    await click('Me interesa')
    vi.mocked(getOffer).mockResolvedValue(second)
    await router.push(`/candidato/ofertas/${second.id}`)
    answer.resolve()
    await flushPromises()

    expect(router.currentRoute.value.path).toBe(`/candidato/ofertas/${second.id}`)
    expect(messages()).toEqual(['«Cargo 1» quedó en Por completar.'])
  })

  it('si la persona ya se fue, la respuesta no la mueve', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router } = await mountExplore(PATH)
    await click('Me interesa')
    await router.push('/candidato/matches')
    await flushPromises()
    answer.resolve()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('candidate.matches')
    expect(messages()).toEqual(['«Cargo 1» quedó en Por completar.'])
  })

  it.each([
    ['se guarda', null],
    ['falla', OFFLINE],
  ])('si entró otra cuenta y %s, no le avisa', async (_name, error) => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router } = await mountExplore(PATH)
    await click('Me interesa')
    startNewSession()
    await router.push('/candidato/matches')
    if (error) answer.reject(error)
    else answer.resolve()
    await flushPromises()

    expect(messages()).toEqual([])
  })

  it('si vuelve a Explorar antes de la respuesta, la oferta no reaparece', async () => {
    vi.mocked(getFeed).mockResolvedValue(page([offerCard(1), offerCard(2)]))
    vi.mocked(swipeOffer).mockReturnValueOnce(deferred<void>().promise)
    const { click, router, wrapper } = await mountExplore(PATH)
    await click('Descartar')
    await router.push('/candidato')
    await flushPromises()

    expect(wrapper.get('[data-swipe-card]').text()).toContain('Cargo 2')
  })

  it.each<[string, number[], ApiRequestError, string[], string]>([
    [
      'no se guarda, vuelve detrás de la que está a la vista',
      [1, 2, 3],
      OFFLINE,
      ['Cargo 2', 'Cargo 1', 'Cargo 3'],
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
    ],
    [
      'no se guarda y era la única, vuelve',
      [1],
      OFFLINE,
      ['Cargo 1'],
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
    ],
    [
      'falta el perfil, vuelve',
      [1],
      PROFILE_INCOMPLETE,
      ['Cargo 1'],
      'Completa tu perfil para empezar a decidir.',
    ],
    [
      'ya no está disponible, no vuelve',
      [1, 2],
      JOB_NOT_OPEN,
      ['Cargo 2'],
      '«Cargo 1» ya no está disponible.',
    ],
  ])('con Explorar ya abierto, si %s', async (_name, offers, error, left, notice) => {
    vi.mocked(getFeed).mockResolvedValue(page(offers.map((number) => offerCard(number))))
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router, wrapper } = await mountExplore(PATH)
    await click('Me interesa')
    await router.push('/candidato')
    await flushPromises()
    answer.reject(error)
    await flushPromises()
    expect(messages()).toEqual([notice])

    const seen: string[] = []
    while (wrapper.find('[data-swipe-card]').exists()) {
      seen.push(wrapper.get('[data-swipe-card] h2').text())
      await click('Descartar')
    }
    expect(seen).toEqual(left)
  })

  it('ni si no se pudo descargar la pantalla siguiente', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { click, router } = await mountExplore(PATH)
    const download = holdNavigation(router)
    await click('Me interesa')
    startNewSession()
    download.reject(new TypeError('Failed to fetch dynamically imported module'))
    await flushPromises()

    expect(messages()).toEqual([])
  })

  it.each([
    ['Me interesa', ['«Cargo 1» quedó en Por completar.']],
    ['Descartar', []],
  ])('si ya iba a otra pantalla, la respuesta de «%s» no la desvía', async (action, notices) => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { click, router } = await mountExplore(PATH)
    const download = holdNavigation(router)
    await click(action)
    const leaving = router.push('/candidato/por-completar')
    await flushPromises()
    answer.resolve()
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('candidate.offer')

    download.resolve()
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('candidate.pending')
    expect(messages()).toEqual(notices)
  })
})
