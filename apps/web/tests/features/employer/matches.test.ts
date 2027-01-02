import type { MatchDetail, Paginated } from '@swipzen/shared/common'
import type { JobOfferSummary } from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../../../src/api/client'
import { getJobs } from '../../../src/api/employer/jobs'
import { getMatches } from '../../../src/api/employer/matches'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'

vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/matches')

type Page = Paginated<MatchDetail>

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

const matchDetail = (number: number): MatchDetail => ({
  id: idOf(number),
  createdAt: '2026-12-14T18:00:00.000Z',
  applicationId: idOf(200 + number),
  jobOffer: { id: idOf(100), title: `Cargo ${number}` },
  counterpart: { name: `Persona ${number}`, avatarFileId: null },
  counterpartContact: { email: `persona${number}@example.com`, phone: null },
})
const pageOf = (numbers: number[], nextCursor: string | null = null): Page => ({
  items: numbers.map(matchDetail),
  nextCursor,
})
const withContact = (email: string, phone: string | null): Page => ({
  items: [{ ...matchDetail(1), counterpartContact: { email, phone } }],
  nextCursor: null,
})
const job = (number: number, matches: number): JobOfferSummary => ({
  id: idOf(100 + number),
  title: `Oferta ${number}`,
  status: 'ACTIVE',
  counts: { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: matches },
})
// Seven Matches in two offers, and one offer without any.
const FILTERABLE = [job(2, 4), job(3, 0), job(1, 3)]

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()

async function open(path = '/empresa/matches') {
  const { wrapper, router } = await mountEmployer(path)
  const main = wrapper.get('main')
  const button = (text: string) => main.findAll('button').find((b) => b.text() === text)
  const link = (text: string) => main.findAll('a').find((a) => a.text() === text)
  const click = async (text: string) => {
    const target = button(text)!
    // As a real click does, which trigger() leaves out.
    target.element.focus()
    await target.trigger('click')
    await flushPromises()
  }
  const choose = async (value: string) => {
    await main.get('select').setValue(value)
    await flushPromises()
  }
  const names = () => main.findAll('article h2').map((h2) => h2.text())
  const hrefs = () => main.findAll('article dl a').map((a) => a.attributes('href'))
  return { wrapper, router, main, button, link, click, choose, names, hrefs }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getJobs).mockResolvedValue([])
  vi.mocked(getMatches).mockResolvedValue(pageOf([1, 2]))
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('matches de la empresa', () => {
  it('avisa que carga y los muestra en el orden de la API, sin datos de ejemplo', async () => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const screen = await open()
    expect(screen.main.get('h1').text()).toBe('Matches')
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus Matches')

    answer.resolve(pageOf([2, 1]))
    await flushPromises()
    expect(screen.names()).toEqual(['Persona 2', 'Persona 1'])
    expect(screen.main.findAll('article')[0]!.text()).toContain('Cargo 2')
    expect(screen.main.find('[role="status"]').exists()).toBe(false)
    expect(screen.main.find('[role="note"]').exists()).toBe(false)
    expect(screen.main.text()).not.toContain('Match desde')
    expect(screen.button('Ver más')).toBeUndefined()
  })

  it('el correo y el teléfono son enlaces', async () => {
    vi.mocked(getMatches).mockResolvedValue(withContact('hola@example.com', '+56 9 1234 5678'))
    const screen = await open()
    expect(screen.hrefs()).toEqual(['mailto:hola@example.com', 'tel:+56912345678'])
    expect(screen.link('hola@example.com')).toBeDefined()
    expect(screen.link('+56 9 1234 5678')).toBeDefined()
  })

  it('el nombre lleva a su postulación, con el CV y la carta', async () => {
    const { link } = await open()
    expect(link('Persona 2')!.attributes('href')).toBe(`/empresa/postulaciones/${idOf(202)}`)
  })

  it.each([
    ['con Matches', pageOf([1, 2])],
    ['sin ninguno', pageOf([])],
  ])('%s, lleva a quienes faltan por confirmar', async (_case, page) => {
    vi.mocked(getMatches).mockResolvedValue(page)
    const { link } = await open()
    expect(link('Por confirmar')!.attributes('href')).toBe('/empresa/matches/por-confirmar')
  })

  it('codifica el correo en su enlace', async () => {
    vi.mocked(getMatches).mockResolvedValue(withContact('ana+cv&x=1?y#z%@example.com', null))
    const screen = await open()
    expect(screen.hrefs()).toEqual(['mailto:ana%2Bcv%26x%3D1%3Fy%23z%25@example.com'])
  })

  it('sin teléfono no hay fila para él', async () => {
    vi.mocked(getMatches).mockResolvedValue(withContact('hola@example.com', null))
    const { main } = await open()
    expect(main.findAll('article dl a')).toHaveLength(1)
    expect(main.findAll('article dt').map((dt) => dt.text())).toEqual(['Correo'])
  })

  it('sin Matches lo dice y lleva a Ofertas', async () => {
    vi.mocked(getMatches).mockResolvedValue(pageOf([]))
    const { main, link } = await open()
    expect(main.get('h2').text()).toBe('Aún no tienes Matches')
    expect(main.text()).toContain(
      'Cuando una persona que aceptaste confirme, verás aquí su contacto.',
    )
    expect(link('Ir a Ofertas')!.attributes('href')).toBe('/empresa')
  })

  it('si falla la carga deja reintentar, con el foco en el título', async () => {
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    expect(screen.main.get('[role="alert"]').text()).toContain('No pudimos cargar tus Matches')
    expect(screen.main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await screen.click('Reintentar')
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    expect(focused()).toBe('Matches')
  })

  it('al salir cancela, y una respuesta tardía no hace nada', async () => {
    const answer = deferred<Page>()
    const jobs = deferred<JobOfferSummary[]>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    vi.mocked(getJobs).mockReturnValueOnce(jobs.promise)
    const { wrapper } = await open()
    const signals = [
      vi.mocked(getMatches).mock.calls[0]![1]!,
      vi.mocked(getJobs).mock.calls[0]![0]!,
    ]
    expect(signals.map(({ aborted }) => aborted)).toEqual([false, false])

    wrapper.unmount()
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true])
    answer.reject(OFFLINE)
    jobs.reject(OFFLINE)
    await flushPromises()
    expect(messages()).toEqual([])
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
    expect(getMatches).toHaveBeenLastCalledWith({ cursor: 'cursor-2' }, expect.any(AbortSignal))
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    expect(button.attributes('disabled')).toBeDefined()

    answer.resolve(pageOf([2, 3, 4], 'cursor-4'))
    await flushPromises()
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2', 'Persona 3', 'Persona 4'])
    expect(focused()).toBe('Persona 3')

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([5]))
    await screen.click('Ver más')
    expect(getMatches).toHaveBeenLastCalledWith({ cursor: 'cursor-4' }, expect.any(AbortSignal))
    expect(focused()).toBe('Persona 5')
    expect(screen.button('Ver más')).toBeUndefined()
  })

  it.each([
    ['sigue habiendo más', 'cursor-3', 'Ver más'],
    ['no queda nada', null, 'Persona 2'],
  ])('si no llega ninguno nuevo y %s, el foco no se pierde', async (_case, cursor, expected) => {
    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([2], cursor))
    const screen = await open()
    await screen.click('Ver más')
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    expect(focused()).toBe(expected)
  })

  it('no mueve el foco si la persona ya lo llevó a otro lugar', async () => {
    const answer = deferred<Page>()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    const screen = await open()
    await screen.click('Ver más')
    screen.link('persona1@example.com')!.element.focus()
    answer.resolve(pageOf([3]))
    await flushPromises()
    expect(screen.names()).toHaveLength(3)
    expect(focused()).toBe('persona1@example.com')
  })

  it('si falla avisa, conserva la lista y deja reintentar', async () => {
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    await screen.click('Ver más')
    expect(messages()).toEqual(['No pudimos cargar más Matches. Inténtalo de nuevo.'])
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    expect(screen.main.find('[role="alert"]').exists()).toBe(false)
    expect(focused()).toBe('Ver más')

    vi.mocked(getMatches).mockResolvedValueOnce(pageOf([3]))
    await screen.click('Ver más')
    expect(getMatches).toHaveBeenLastCalledWith({ cursor: 'cursor-2' }, expect.any(AbortSignal))
    expect(focused()).toBe('Persona 3')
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

describe('filtro por oferta', () => {
  beforeEach(() => {
    vi.mocked(getJobs).mockResolvedValue(FILTERABLE)
  })

  it.each([
    ['con seis Matches', [job(1, 3), job(2, 3)]],
    ['con siete en una sola oferta', [job(1, 7), job(2, 0)]],
  ])('no está %s', async (_case, jobs) => {
    vi.mocked(getJobs).mockResolvedValue(jobs)
    const { main, names } = await open()
    expect(main.find('select').exists()).toBe(false)
    expect(names()).toHaveLength(2)
  })

  it('con siete en dos ofertas las ofrece en el orden de la API', async () => {
    const { main } = await open()
    expect(main.get('label').text()).toBe('Oferta')
    const options = main.findAll('option:not([disabled])')
    expect(options.map((option) => option.text())).toEqual(['Todas', 'Oferta 2', 'Oferta 1'])
    expect(main.get('select').element.value).toBe('ALL')
  })

  it('espera las dos respuestas antes de mostrar la lista', async () => {
    const jobs = deferred<JobOfferSummary[]>()
    vi.mocked(getJobs).mockReturnValueOnce(jobs.promise)
    const { main, names } = await open()
    expect(main.get('[role="status"]').text()).toBe('Buscando tus Matches')
    expect(names()).toEqual([])

    jobs.resolve(FILTERABLE)
    await flushPromises()
    expect(main.find('select').exists()).toBe(true)
    expect(names()).toHaveLength(2)
  })

  it('elegir una pide la lista de esa oferta, y "Todas" vuelve', async () => {
    const answer = deferred<Page>()
    const screen = await open()
    vi.mocked(getMatches).mockReturnValueOnce(answer.promise)
    await screen.choose(idOf(101))
    expect(getMatches).toHaveBeenLastCalledWith({ jobOfferId: idOf(101) }, expect.any(AbortSignal))
    expect(screen.names()).toEqual([])
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus Matches')
    expect(screen.main.find('select').exists()).toBe(true)

    answer.resolve(pageOf([3]))
    await flushPromises()
    expect(screen.names()).toEqual(['Persona 3'])

    await screen.choose('ALL')
    expect(getMatches).toHaveBeenLastCalledWith({}, expect.any(AbortSignal))
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
  })

  it('si falla la lista de una oferta, el selector sigue y se puede reintentar', async () => {
    const screen = await open()
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    await screen.choose(idOf(101))
    expect(screen.main.get('[role="alert"]').text()).toContain('No pudimos cargar tus Matches')
    expect(screen.main.get('select').element.value).toBe(idOf(101))

    await screen.click('Reintentar')
    expect(getMatches).toHaveBeenLastCalledWith({ jobOfferId: idOf(101) }, expect.any(AbortSignal))
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    // Without the chosen offer among the new ones, the filter would not say what is on the screen.
    expect(getJobs).toHaveBeenCalledOnce()
  })

  it.each(['llega', 'falla'])(
    'cambiar de oferta descarta lo que venía de "Todas" y después %s',
    async (end) => {
      const old = deferred<Page>()
      vi.mocked(getMatches)
        .mockResolvedValueOnce(pageOf([1, 2], 'cursor-2'))
        .mockReturnValueOnce(old.promise)
        .mockResolvedValueOnce(pageOf([5], 'cursor-5'))
      const screen = await open()
      await screen.click('Ver más')
      const signal = vi.mocked(getMatches).mock.calls[1]![1]!
      await screen.choose(idOf(101))
      expect(signal.aborted).toBe(true)
      // From its first page: the cursor of the other list would skip some.
      expect(getMatches).toHaveBeenLastCalledWith(
        { jobOfferId: idOf(101) },
        expect.any(AbortSignal),
      )

      if (end === 'llega') old.resolve(pageOf([3], 'cursor-3'))
      else old.reject(OFFLINE)
      await flushPromises()
      expect(screen.names()).toEqual(['Persona 5'])
      expect(messages()).toEqual([])
      expect(screen.button('Ver más')!.attributes('disabled')).toBeUndefined()

      vi.mocked(getMatches).mockResolvedValueOnce(pageOf([6]))
      await screen.click('Ver más')
      expect(getMatches).toHaveBeenLastCalledWith(
        { jobOfferId: idOf(101), cursor: 'cursor-5' },
        expect.any(AbortSignal),
      )
      expect(screen.names()).toEqual(['Persona 5', 'Persona 6'])
    },
  )

  it('sin conexión no llega nada, y "Reintentar" trae también el filtro', async () => {
    const jobs = deferred<JobOfferSummary[]>()
    vi.mocked(getJobs).mockRejectedValueOnce(OFFLINE).mockReturnValueOnce(jobs.promise)
    vi.mocked(getMatches).mockRejectedValueOnce(OFFLINE)
    const screen = await open()
    expect(screen.main.find('select').exists()).toBe(false)

    await screen.click('Reintentar')
    expect(screen.names()).toEqual([])
    expect(screen.main.get('[role="status"]').text()).toBe('Buscando tus Matches')

    jobs.resolve(FILTERABLE)
    await flushPromises()
    expect(screen.names()).toEqual(['Persona 1', 'Persona 2'])
    expect(screen.main.find('select').exists()).toBe(true)
  })

  it('si no llegan las ofertas, la lista se ve sin filtro', async () => {
    vi.mocked(getJobs).mockRejectedValue(OFFLINE)
    const { main, names } = await open()
    expect(main.find('select').exists()).toBe(false)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(names()).toEqual(['Persona 1', 'Persona 2'])
  })
})

describe('el filtro en la dirección', () => {
  beforeEach(() => {
    vi.mocked(getJobs).mockResolvedValue(FILTERABLE)
  })

  const FILTERED = `/empresa/matches?oferta=${idOf(101)}`

  it('elegir una la deja en la dirección sin sumar historial, y "Todas" la quita', async () => {
    const screen = await open()
    const push = vi.spyOn(screen.router, 'push')
    const replace = vi.spyOn(screen.router, 'replace')

    await screen.choose(idOf(101))
    expect(screen.router.currentRoute.value.fullPath).toBe(FILTERED)
    await screen.choose('ALL')
    expect(screen.router.currentRoute.value.fullPath).toBe('/empresa/matches')
    expect(replace).toHaveBeenCalledTimes(2)
    expect(push).not.toHaveBeenCalled()
  })

  it('con la oferta en la dirección la pide una sola vez, ya filtrada', async () => {
    const jobs = deferred<JobOfferSummary[]>()
    vi.mocked(getJobs).mockReturnValueOnce(jobs.promise)
    const { main } = await open(FILTERED)
    expect(getMatches).not.toHaveBeenCalled()

    jobs.resolve(FILTERABLE)
    await flushPromises()
    expect(vi.mocked(getMatches).mock.calls.map(([query]) => query)).toEqual([
      { jobOfferId: idOf(101), cursor: undefined },
    ])
    expect(main.get('select').element.value).toBe(idOf(101))
  })

  it.each([
    ['mal formada', 'oferta=cualquiera'],
    ['que no es suya', `oferta=${idOf(999)}`],
    ['sin Matches', `oferta=${idOf(103)}`],
    ['repetida', `oferta=${idOf(101)}&oferta=${idOf(102)}`],
  ])('una oferta %s cuenta como sin filtro y no se pide', async (_case, query) => {
    const { main, names } = await open(`/empresa/matches?${query}`)
    expect(vi.mocked(getMatches).mock.calls.map(([asked]) => asked)).toEqual([{}])
    expect(main.get('select').element.value).toBe('ALL')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(names()).toHaveLength(2)
  })

  it('si no llegan las ofertas, no pide con la de la dirección', async () => {
    vi.mocked(getJobs).mockRejectedValue(OFFLINE)
    const { names } = await open(FILTERED)
    expect(vi.mocked(getMatches).mock.calls.map(([asked]) => asked)).toEqual([{}])
    expect(names()).toHaveLength(2)
  })

  it('el nombre lleva a la postulación con la oferta elegida, para volver con ella', async () => {
    const screen = await open(FILTERED)
    expect(screen.link('Persona 2')!.attributes('href')).toBe(
      `/empresa/postulaciones/${idOf(202)}?oferta=${idOf(101)}`,
    )
  })
})
