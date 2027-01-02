import type { ApplicationForCandidate } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withdrawApplication } from '../../../src/api/candidate/applications'
import { confirmMatch } from '../../../src/api/candidate/matches'
import { countFeed, discardPending, getFeed, swipeOffer } from '../../../src/api/candidate/feed'
import { getOwnProfile } from '../../../src/api/candidate/profile'
import {
  discardOffer,
  saveDecision,
  sendMatch,
  sendWithdrawal,
} from '../../../src/features/candidate/deck/decisions'
import { deferred } from '../../deferred'
import {
  ALREADY_SWIPED,
  JOB_NOT_OPEN,
  matchDetail,
  mountExplore,
  NOT_FOUND,
  offerCard,
  OFFLINE,
  page,
  stubScreen,
} from './mountExplore'

vi.mock('../../../src/api/candidate/applications')
vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/matches')
vi.mock('../../../src/api/candidate/profile')

const application: ApplicationForCandidate = {
  id: '5d19b1f7-12c5-4533-83cf-9508df22dec9',
  status: 'ACCEPTED',
  submittedAt: '2026-12-27T12:00:00.000Z',
  decidedAt: null,
  jobOffer: offerCard(1),
}
const OPEN = '/candidato?filtros=1'

beforeEach(() => {
  vi.resetAllMocks()
  stubScreen()
  vi.mocked(getFeed).mockResolvedValue(page([offerCard(1), offerCard(2)]))
  vi.mocked(countFeed).mockResolvedValue(2)
  vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
  vi.mocked(swipeOffer).mockResolvedValue(undefined)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const lastCount = () => vi.mocked(countFeed).mock.lastCall![0]

describe('panel de filtros', () => {
  it('se abre con el foco en su título y, al cerrar, el foco vuelve al enlace', async () => {
    const { titles, follow, click, router } = await mountExplore()
    expect(titles()).not.toContain('Filtros')

    await follow('Filtros')
    expect(document.activeElement?.tagName).toBe('H1')
    expect(document.activeElement?.textContent).toContain('Filtros')

    await click('Ver 2 ofertas')
    await vi.waitFor(() => expect(titles()).not.toContain('Filtros'))
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/candidato')
    expect(document.activeElement?.textContent?.trim()).toBe('Filtros')
  })

  it('en escritorio su título va bajo el de Explorar, y al cambiar el ancho guarda el foco', async () => {
    let isWide = false
    const changes: (() => void)[] = []
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return isWide
      },
      addEventListener: (_type: string, listener: () => void) => changes.push(listener),
      removeEventListener: vi.fn(),
    }))
    const { follow } = await mountExplore()
    await follow('Filtros')
    const title = document.activeElement!
    expect(title.textContent!.trim()).toBe('Filtros')
    expect(title.getAttribute('aria-level')).toBeNull()

    isWide = true
    for (const change of changes) change()
    await flushPromises()
    expect(document.activeElement).toBe(title)
    expect(title.getAttribute('aria-level')).toBe('2')
  })

  it('el botón Atrás lo cierra y sigue en Explorar', async () => {
    const { titles, follow, go, router } = await mountExplore()
    await follow('Filtros')
    await go(-1)

    expect(titles()).toEqual(['Ofertas para ti'])
    expect(router.currentRoute.value.fullPath).toBe('/candidato')
    expect(document.activeElement?.textContent?.trim()).toBe('Filtros')
  })

  it('admite varias modalidades y las lee como frase', async () => {
    const { main, click, button, router } = await mountExplore(OPEN)
    expect(main.text()).toContain('Cualquier modalidad')

    await click('Híbrido')
    expect(main.text()).toContain('Solo híbrido')
    await click('Remoto')
    expect(main.text()).toContain('Híbrido o remoto')
    expect(button('Híbrido')!.attributes('aria-pressed')).toBe('true')
    expect(button('Presencial')!.attributes('aria-pressed')).toBe('false')
    expect(router.currentRoute.value.query.modalidad).toEqual(['hibrido', 'remoto'])
    expect(lastCount()).toEqual({ modality: ['HYBRID', 'REMOTE'] })

    await click('Híbrido')
    expect(main.text()).toContain('Solo remoto')
  })

  it('área, publicada y sueldo publicado pasan al momento a la URL y a la lista', async () => {
    const { field, click, button, router } = await mountExplore(OPEN)

    await field('Área').setValue('Salud')
    await flushPromises()
    await field('Publicada').setValue('semana')
    await flushPromises()
    await click('Con sueldo publicado')

    expect(button('Con sueldo publicado')!.attributes('aria-pressed')).toBe('true')
    expect(router.currentRoute.value.query).toEqual({
      area: 'Salud',
      publicada: 'semana',
      'con-sueldo': '1',
      filtros: '1',
    })
    expect(vi.mocked(getFeed).mock.lastCall![0]).toMatchObject({
      category: 'Salud',
      withSalary: true,
    })
  })

  it.each([
    ['Jornada', 'Por turnos', 'jornada', { workSchedule: 'Por turnos' }],
    ['Contrato', 'Práctica', 'contrato', { contractType: 'Práctica' }],
    ['Experiencia', '1 a 3 años', 'experiencia', { experienceLevel: '1 a 3 años' }],
    ['Estudios', 'Técnicos', 'estudios', { educationLevel: 'Técnicos' }],
    ['Otro idioma', 'Portugués', 'idioma', { language: 'Portugués' }],
    ['Otro idioma', 'No piden', 'idioma', { language: 'NONE' }],
  ])('%s, con «%s», filtra y se puede quitar', async (label, text, param, sent) => {
    const { field, router } = await mountExplore(OPEN)
    const choose = async (name: string) => {
      const option = field(label)
        .findAll<HTMLOptionElement>('option')
        .find((item) => item.text() === name)!
      await field(label).setValue(option.element.value)
      await flushPromises()
    }

    await choose(text)
    expect(router.currentRoute.value.query[param]).toBe(text === 'No piden' ? 'no-piden' : text)
    expect(lastCount()).toEqual(sent)

    await choose('Cualquiera')
    expect(router.currentRoute.value.query).toEqual({ filtros: '1' })
  })

  it.each([
    ['Inclusión laboral', 'inclusion', { inclusive: true }],
    ['Ocultar mi empresa actual', 'ocultar-mi-empresa', { hideCurrentEmployer: true }],
  ])('«%s» se pone y se quita', async (name, param, sent) => {
    const { click, button, router } = await mountExplore(OPEN)
    await click(name)
    expect(button(name)!.attributes('aria-pressed')).toBe('true')
    expect(router.currentRoute.value.query[param]).toBe('1')
    expect(lastCount()).toEqual(sent)

    await click(name)
    expect(button(name)!.attributes('aria-pressed')).toBe('false')
    expect(router.currentRoute.value.query).toEqual({ filtros: '1' })
  })

  it('«Cualquiera» quita el filtro', async () => {
    const { field, router } = await mountExplore(`${OPEN}&area=Salud&publicada=ayer`)
    const choose = async (label: string) => {
      const option = field(label)
        .findAll<HTMLOptionElement>('option')
        .find((item) => item.text() === 'Cualquiera')!
      await field(label).setValue(option.element.value)
      await flushPromises()
    }

    await choose('Área')
    await choose('Publicada')
    expect(router.currentRoute.value.query).toEqual({ filtros: '1' })
  })

  it('«Limpiar» quita todo, también un sueldo mal escrito', async () => {
    const { main, click, field, type, router } = await mountExplore(
      `${OPEN}&area=Salud&modalidad=remoto&moneda=USD&con-sueldo=1`,
    )
    await type('Sueldo desde', 'mucho')
    await vi.waitFor(() => expect(main.text()).toContain('Escribe el sueldo solo con números.'))

    await click('Limpiar')
    expect(router.currentRoute.value.query).toEqual({ filtros: '1' })
    expect(field('Sueldo desde').element.value).toBe('')
    expect(main.text()).not.toContain('Escribe el sueldo solo con números.')
  })
})

describe('historial', () => {
  const path = (router: Awaited<ReturnType<typeof mountExplore>>['router']) =>
    router.currentRoute.value.fullPath

  it.each([false, true])('Atrás conserva lo elegido (en escritorio: %s)', async (desktop) => {
    stubScreen({ desktop })
    const { follow, click, go, titles, router } = await mountExplore('/candidato?area=Salud', {
      before: '/candidato/matches',
    })
    await follow('1 filtro')
    await click('Remoto')
    await click('Con sueldo publicado')
    const chosen = '/candidato?modalidad=remoto&area=Salud&con-sueldo=1'
    vi.mocked(getFeed).mockClear()

    await go(-1)
    expect(titles()).toEqual(['Ofertas para ti'])
    expect(path(router)).toBe(chosen)
    // The old filters were not even asked for on the way.
    expect(getFeed).not.toHaveBeenCalled()

    await go(1)
    expect(path(router)).toBe(`${chosen}&filtros=1`)
    expect(titles()).toContain('Filtros')

    await go(-1)
    expect(path(router)).toBe(chosen)
    await go(-1)
    expect(path(router)).toBe('/candidato/matches')
  })

  it('cerrar con el botón no deja una entrada de más', async () => {
    const { follow, click, go, titles, router } = await mountExplore('/candidato', {
      before: '/candidato/matches',
    })
    await follow('Filtros')
    await click('Remoto')
    // Twice in a row, as an impatient finger would.
    void click('Ver 2 ofertas')
    await click('Ver 2 ofertas')
    await vi.waitFor(() => expect(titles()).toEqual(['Ofertas para ti']))
    await flushPromises()
    expect(path(router)).toBe('/candidato?modalidad=remoto')

    await go(-1)
    expect(path(router)).toBe('/candidato/matches')
  })

  it('con el panel abierto desde la dirección, Atrás sale de Explorar', async () => {
    const { click, go, router } = await mountExplore(OPEN, { before: '/candidato/matches' })
    await click('Remoto')
    await go(-1)
    expect(path(router)).toBe('/candidato/matches')
  })

  it('tocar «Explorar» en el menú con el panel abierto parte sin filtros', async () => {
    const { wrapper, follow, click, type, router } = await mountExplore()
    await follow('Filtros')
    await click('Remoto')
    await type('Sueldo desde', '800000')
    await wrapper.get('nav a').trigger('click')
    await flushPromises()
    expect(path(router)).toBe('/candidato')
  })

  it('un sueldo a medio escribir no cancela una salida', async () => {
    const { type, router } = await mountExplore(OPEN)
    const gate = deferred<void>()
    router.beforeEach((to) => (to.name === 'candidate.matches' ? gate.promise : undefined))
    vi.useFakeTimers()
    await type('Sueldo desde', '800000')
    const leaving = router.push('/candidato/matches')
    await vi.advanceTimersByTimeAsync(600)
    vi.useRealTimers()
    gate.resolve()
    await leaving

    expect(path(router)).toBe('/candidato/matches')
  })

  it('ni la segunda de dos salidas seguidas', async () => {
    const { type, router } = await mountExplore(OPEN)
    const matches = deferred<void>()
    const profile = deferred<void>()
    router.beforeEach((to) => {
      if (to.name === 'candidate.matches') return matches.promise
      if (to.name === 'candidate.profile') return profile.promise
    })
    vi.useFakeTimers()
    await type('Sueldo desde', '800000')
    const first = router.push('/candidato/matches')
    const second = router.push('/candidato/perfil')
    // The first one ends here, canceled by the second.
    matches.resolve()
    await first
    await vi.advanceTimersByTimeAsync(600)
    vi.useRealTimers()
    profile.resolve()
    await second

    expect(path(router)).toBe('/candidato/perfil')
  })

  it('dos toques seguidos en el botón vuelven una sola vez', async () => {
    const { follow, click, titles, router } = await mountExplore('/candidato', {
      before: '/candidato/matches',
    })
    await follow('Filtros')
    const back = vi.spyOn(router, 'back')
    void click('Ver 2 ofertas')
    await click('Ver 2 ofertas')
    await vi.waitFor(() => expect(titles()).toEqual(['Ofertas para ti']))

    expect(back).toHaveBeenCalledTimes(1)
    expect(path(router)).toBe('/candidato')
  })

  it('si falla la descarga de otra pantalla, los filtros siguen funcionando', async () => {
    const { click, router } = await mountExplore(OPEN)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new TypeError('Failed to fetch dynamically imported module')
    router.addRoute({
      path: '/candidato/rota',
      component: () => Promise.reject(failure),
    })
    await expect(router.push('/candidato/rota')).rejects.toBe(failure)
    expect(log).toHaveBeenCalledWith(failure)
    log.mockRestore()

    await click('Remoto')
    expect(path(router)).toContain('modalidad=remoto')
  })

  it('si la salida no se hizo, los filtros siguen funcionando', async () => {
    const { click, router } = await mountExplore(OPEN)
    const stop = router.beforeEach(() => false)
    await router.push('/candidato/matches')
    stop()
    await click('Remoto')
    expect(path(router)).toContain('modalidad=remoto')
  })
})

describe('altura de la página', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'scrollY')
  })

  // The router of the app goes to the top after every navigation.
  async function scrolled(path?: string) {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    const view = await mountExplore(path)
    let top = 0
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => top })
    view.router.afterEach(() => {
      top = 0
    })
    const scrollDown = () => {
      top = 150
    }
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    return { ...view, scrollTo, scrollDown, nextFrame }
  }

  it('un cambio de filtro la deja donde estaba', async () => {
    const { click, scrollTo, scrollDown, nextFrame } = await scrolled(OPEN)
    scrollDown()
    await click('Remoto')
    await nextFrame()
    expect(scrollTo).toHaveBeenLastCalledWith(0, 150)
  })

  it.each([['el enlace'], ['la dirección']])(
    'cerrar el panel abierto desde %s deja Explorar arriba',
    async (from) => {
      const { click, follow, type, titles, scrollTo, scrollDown, nextFrame } = await scrolled(
        from === 'la dirección' ? OPEN : undefined,
      )
      if (from === 'el enlace') await follow('Filtros')
      scrollDown()
      // Closing also applies this, and that change must not bring the scroll back.
      await type('Sueldo desde', '800000')
      await click('Ver 2 ofertas')
      await vi.waitFor(() => expect(titles()).toEqual(['Ofertas para ti']))
      await nextFrame()
      expect(scrollTo).not.toHaveBeenCalled()
      expect(document.activeElement?.textContent?.trim()).toBe('1 filtro')
    },
  )
})

describe('sueldo desde', () => {
  it('espera a que se deje de escribir', async () => {
    const { type, router } = await mountExplore(OPEN)
    vi.useFakeTimers()
    await type('Sueldo desde', '1.200')
    await vi.advanceTimersByTimeAsync(300)
    await type('Sueldo desde', '1.200.000')
    await vi.advanceTimersByTimeAsync(300)
    expect(router.currentRoute.value.query.sueldo).toBeUndefined()

    await vi.advanceTimersByTimeAsync(300)
    expect(router.currentRoute.value.query.sueldo).toBe('1200000')
    expect(lastCount()).toEqual({ salaryFrom: 1_200_000, salaryCurrency: 'CLP' })
  })

  it('uno inválido muestra su error y no se aplica', async () => {
    const { field, type, router, main } = await mountExplore(`${OPEN}&sueldo=900000`)
    expect(field('Sueldo desde').element.value).toBe('900.000')

    await type('Sueldo desde', 'mucho')
    await vi.waitFor(() => expect(main.text()).toContain('Escribe el sueldo solo con números.'))
    expect(field('Sueldo desde').attributes('aria-invalid')).toBe('true')
    expect(router.currentRoute.value.query.sueldo).toBe('900000')
  })

  it('lo último que se escribió se aplica aunque se cierre enseguida', async () => {
    const { type, click, router } = await mountExplore(OPEN)
    await type('Sueldo desde', '800000')
    await click('Ver 2 ofertas')

    expect(router.currentRoute.value.fullPath).toBe('/candidato?sueldo=800000')
  })

  it('ni con Atrás, si se sigue en Explorar', async () => {
    const { follow, click, type, go, router } = await mountExplore()
    await follow('Filtros')
    await click('Remoto')
    await type('Sueldo desde', '800.000')
    vi.mocked(getFeed).mockClear()
    await go(-1)

    expect(router.currentRoute.value.fullPath).toBe('/candidato?modalidad=remoto&sueldo=800000')
    expect(getFeed).toHaveBeenCalledOnce()
    expect(vi.mocked(getFeed).mock.lastCall![0]).toMatchObject({ salaryFrom: 800_000 })
  })

  it('con Atrás, uno inválido no se aplica', async () => {
    const { follow, type, go, router } = await mountExplore()
    await follow('Filtros')
    await type('Sueldo desde', 'mucho')
    await go(-1)
    expect(router.currentRoute.value.fullPath).toBe('/candidato')
  })

  it('si Atrás sale a otra pantalla, no se aplica', async () => {
    const { type, go, router } = await mountExplore(OPEN, { before: '/candidato/matches' })
    const replace = vi.spyOn(router, 'replace')
    await type('Sueldo desde', '800000')
    await go(-1)
    expect(router.currentRoute.value.fullPath).toBe('/candidato/matches')
    expect(replace).not.toHaveBeenCalled()
  })

  it('con un sueldo inválido no se cierra: lleva al campo', async () => {
    const { field, type, click, titles } = await mountExplore(OPEN)
    await type('Sueldo desde', 'mucho')
    await click('Ver 2 ofertas')

    expect(titles()).toContain('Filtros')
    expect(document.activeElement).toBe(field('Sueldo desde').element)
  })

  it('la moneda sola se recuerda, pero no pide la lista de nuevo', async () => {
    const { field, router } = await mountExplore(OPEN)
    await field('Moneda').setValue('USD')
    await flushPromises()

    expect(router.currentRoute.value.query.moneda).toBe('USD')
    expect(getFeed).toHaveBeenCalledTimes(1)
  })
})

describe('el botón dice cuántas ofertas hay', () => {
  it.each([
    [1, 'Ver 1 oferta'],
    [2, 'Ver 2 ofertas'],
  ])('con %i', async (count, label) => {
    vi.mocked(countFeed).mockResolvedValue(count)
    const { button } = await mountExplore(OPEN)
    expect(button(label)!.attributes('disabled')).toBeUndefined()
  })

  it.each([
    ['con filtros', `${OPEN}&area=Salud`, 'Ninguna oferta con estos filtros'],
    ['sin filtros', OPEN, 'Por ahora no hay ofertas'],
  ])('con cero lo dice y no cierra, %s', async (_name, path, label) => {
    vi.mocked(countFeed).mockResolvedValue(0)
    const { button } = await mountExplore(path)
    expect(button(label)!.attributes('aria-disabled')).toBe('true')
  })

  it('con cero no cierra, pero se llega con Tab y se anuncia', async () => {
    const { main, button, click, titles } = await mountExplore(OPEN)
    const live = () => main.findAll('[aria-live]').map((region) => region.text())
    expect(live().join()).not.toContain('Ninguna oferta')
    const counted = deferred<number>()
    vi.mocked(countFeed).mockReturnValue(counted.promise)
    await click('Remoto')
    const waiting = button('Ver ofertas')!.element as HTMLElement
    waiting.focus()
    counted.resolve(0)
    await flushPromises()

    const empty = button('Ninguna oferta con estos filtros')!
    expect(empty.attributes('aria-disabled')).toBe('true')
    // A disabled button would lose the focus and Tab would skip it.
    expect(empty.attributes('disabled')).toBeUndefined()
    expect(document.activeElement).toBe(empty.element)
    expect(live()).toContain('Ninguna oferta con estos filtros')
    await empty.trigger('click')
    expect(titles()).toContain('Filtros')
  })

  it('mientras cuenta no muestra el número anterior, y descarta un conteo viejo', async () => {
    const { button, click } = await mountExplore(OPEN)
    const slow = deferred<number>()
    vi.mocked(countFeed).mockReturnValueOnce(slow.promise)
    await click('Remoto')
    expect(button('Ver 2 ofertas')).toBeUndefined()
    expect(button('Ver ofertas')).toBeDefined()

    vi.mocked(countFeed).mockResolvedValueOnce(5)
    await click('Híbrido')
    slow.resolve(9)
    await flushPromises()
    expect(button('Ver 5 ofertas')).toBeDefined()
  })

  it('cuenta de nuevo al guardarse una decisión que venía de otra pantalla', async () => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    const { router, wrapper } = await mountExplore('/candidato/matches')
    void saveDecision(offerCard(1).id, 'LEFT')
    await router.push(OPEN)
    await flushPromises()
    expect(wrapper.text()).toContain('Ver 2 ofertas')

    vi.mocked(countFeed).mockResolvedValue(1)
    answer.resolve()
    await flushPromises()
    expect(wrapper.text()).toContain('Ver 1 oferta')
  })

  it.each<[string, (id: string) => Promise<unknown>, Error | null]>([
    ['una decisión que falla', (id) => saveDecision(id, 'LEFT'), OFFLINE],
    ['un descarte de Por completar', discardOffer, null],
    ['un retiro', () => sendWithdrawal(application), null],
    ['un Match', () => sendMatch(application), null],
  ])('no cuenta de nuevo al terminar %s', async (_name, send, error) => {
    const answer = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(answer.promise)
    vi.mocked(discardPending).mockReturnValueOnce(answer.promise)
    vi.mocked(withdrawApplication).mockImplementationOnce(() =>
      answer.promise.then(() => application),
    )
    vi.mocked(confirmMatch).mockImplementationOnce(() => answer.promise.then(() => matchDetail(1)))
    const { router } = await mountExplore('/candidato/matches')
    void send(offerCard(1).id).catch(() => {})
    await router.push(OPEN)
    await flushPromises()
    if (error) answer.reject(error)
    else answer.resolve()
    await flushPromises()
    expect(countFeed).toHaveBeenCalledOnce()
  })

  it('si el conteo falla sigue sirviendo', async () => {
    vi.mocked(countFeed).mockRejectedValue(OFFLINE)
    const { click, titles } = await mountExplore(OPEN)
    await click('Ver ofertas')
    expect(titles()).toEqual(['Ofertas para ti'])
  })

  it.each([
    ['guardada', undefined],
    ['ya decidida', ALREADY_SWIPED],
    ['no disponible', JOB_NOT_OPEN],
  ])('en escritorio cuenta de nuevo al decidir: %s', async (_name, error) => {
    stubScreen({ desktop: true })
    if (error) vi.mocked(swipeOffer).mockRejectedValueOnce(error)
    const { click, button } = await mountExplore(OPEN)
    vi.mocked(countFeed).mockResolvedValue(1)
    await click('Descartar')
    expect(button('Ver 1 oferta')).toBeDefined()
  })
})
