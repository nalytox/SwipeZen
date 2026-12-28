import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getApplicants } from '../../../src/api/employer/applications'
import { getJob } from '../../../src/api/employer/jobs'
import { ApiRequestError } from '../../../src/api/client'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/employer/applications')
vi.mock('../../../src/api/employer/jobs')

type Page = Paginated<ApplicationForEmployer>

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
const NOT_SAVED = 'Tus decisiones todavía no se guardan. Esa parte llega pronto.'
const JOB = SAMPLE_APPLICANTS[0]!.jobOffer
const OTHER_JOB = { id: 'e51bfb9d-9cf9-4867-aaa3-b0a2f774bd4f', title: 'Soporte' }
const pathOf = (jobId: string) => `/empresa/ofertas/${jobId}/postulantes`

function applicant(number: number, jobOffer = JOB): ApplicationForEmployer {
  const sample = SAMPLE_APPLICANTS[0]!
  return {
    ...sample,
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    candidate: { ...sample.candidate, firstName: `Persona ${number}` },
    jobOffer,
  }
}

const page = (numbers: number[], nextCursor: string | null = null): Page => ({
  items: numbers.map((number) => applicant(number)),
  nextCursor,
})

async function open(jobId = JOB.id) {
  const { wrapper, router } = await mountEmployer(pathOf(jobId))
  const main = wrapper.get('main')
  const card = () => main.get('[data-swipe-card]')
  const name = () => card().get('h2').text()
  const click = async (text: string) => {
    await main
      .findAll('button')
      .find((button) => button.text() === text)!
      .trigger('click')
    await flushPromises()
  }
  const link = (text: string) => main.findAll('a').find((a) => a.text() === text)
  const deckLabel = () => main.get('section').attributes('aria-label')
  return { wrapper, router, main, card, name, click, link, deckLabel }
}

beforeEach(() => {
  vi.resetAllMocks()
  // Reduced motion: the deck changes card at once.
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.mocked(getApplicants).mockResolvedValue(page([1, 2]))
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mazo de postulantes', () => {
  it('avisa que carga y después muestra a la primera persona', async () => {
    const answer = deferred<Page>()
    vi.mocked(getApplicants).mockReturnValueOnce(answer.promise)

    const { main, name, deckLabel, link } = await open()
    expect(main.get('h1').text()).toBe('Postulantes')
    expect(main.get('[role="status"]').text()).toBe('Buscando postulantes')
    expect(deckLabel()).toBe('Postulantes')

    answer.resolve(page([1]))
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(name()).toBe('Persona 1 Solbrisa')
    expect(deckLabel()).toBe(`Postulantes de ${JOB.title}`)
    expect(link('Ver oferta')!.attributes('href')).toBe(`/empresa/ofertas/${JOB.id}/editar`)
    expect(vi.mocked(getApplicants).mock.calls[0]!.slice(0, 2)).toEqual([JOB.id, undefined])
  })

  it('muestra a quienes devuelve la API, en ese orden, y avanza con los botones', async () => {
    vi.mocked(getApplicants).mockResolvedValue(page([3, 1, 2]))
    const { main, card, name, click, deckLabel } = await open()

    for (const [index, number] of [3, 1, 2].entries()) {
      const { id, candidate } = applicant(number)
      const { profession, bio, skills, city, country } = candidate
      expect(name()).toBe(`Persona ${number} Solbrisa`)
      for (const text of [profession, bio, skills.join(', '), `${city}, ${country}`]) {
        expect(card().text()).toContain(text)
      }
      expect(card().get('a').attributes('href')).toBe(`/empresa/postulaciones/${id}`)
      await click(index % 2 === 0 ? 'Aceptar' : 'Rechazar')
    }

    expect(main.find('[data-swipe-card]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('No quedan postulantes por revisar')
    expect(main.text()).toContain('Cuando alguien más postule a esta oferta, aparecerá aquí.')
    expect(main.get('section a').attributes('href')).toBe('/empresa')
    expect(deckLabel()).toBe(`Postulantes de ${JOB.title}`)
  })

  it('dice que las decisiones todavía no se guardan', async () => {
    const { main } = await open()

    expect(main.get('[role="note"]').text()).toBe(NOT_SAVED)
  })

  it('pide la página siguiente con el cursor cuando quedan tres, una sola vez', async () => {
    const next = deferred<Page>()
    vi.mocked(getApplicants)
      .mockResolvedValueOnce(page([1, 2, 3, 4, 5], 'segunda'))
      .mockReturnValueOnce(next.promise)
    const { name, click } = await open()

    await click('Aceptar')
    expect(getApplicants).toHaveBeenCalledOnce()
    await click('Rechazar')
    expect(getApplicants).toHaveBeenCalledTimes(2)
    expect(vi.mocked(getApplicants).mock.calls[1]!.slice(0, 2)).toEqual([JOB.id, 'segunda'])
    await click('Aceptar')
    expect(getApplicants).toHaveBeenCalledTimes(2)

    next.resolve(page([6]))
    await flushPromises()
    expect(name()).toBe('Persona 4 Solbrisa')
    await click('Aceptar')
    await click('Aceptar')
    expect(name()).toBe('Persona 6 Solbrisa')
    expect(getApplicants).toHaveBeenCalledTimes(2)
  })

  it('sin postulantes lo dice', async () => {
    vi.mocked(getApplicants).mockResolvedValue(page([]))

    const { main, link, deckLabel } = await open()

    expect(main.get('h2').text()).toBe('No quedan postulantes por revisar')
    expect(deckLabel()).toBe('Postulantes')
    expect(link('Ver oferta')).toBeDefined()
  })

  it('si falla al partir deja reintentar, con el foco en el título', async () => {
    vi.mocked(getApplicants).mockRejectedValueOnce(OFFLINE)
    const { main, name, click } = await open()

    const alert = main.get('[role="alert"]')
    expect(alert.text()).toContain('No pudimos cargar a tus postulantes')
    expect(alert.text()).toContain(OFFLINE.message)

    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(name()).toBe('Persona 1 Solbrisa')
    expect(document.activeElement?.textContent?.trim()).toBe('Postulantes')
  })

  it('si falla a mitad de camino lo dice al terminar las cargadas y deja reintentar', async () => {
    vi.mocked(getApplicants)
      .mockResolvedValueOnce(page([1], 'segunda'))
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(OFFLINE)
      .mockResolvedValueOnce(page([2]))
    const { main, name, click } = await open()
    expect(name()).toBe('Persona 1 Solbrisa')

    await click('Aceptar')
    const alert = main.get('[role="alert"]')
    expect(alert.text()).toContain('No pudimos cargar más postulantes')

    await click('Reintentar')
    expect(name()).toBe('Persona 2 Solbrisa')
    expect(vi.mocked(getApplicants).mock.lastCall!.slice(0, 2)).toEqual([JOB.id, 'segunda'])
  })

  it('una oferta que no existe lo dice, sin el enlace "Ver oferta"', async () => {
    vi.mocked(getApplicants).mockRejectedValue(NOT_FOUND)

    const { main, link } = await open()

    expect(main.get('h2').text()).toBe('No encontramos esta oferta')
    expect(main.find('[role="alert"], [role="note"]').exists()).toBe(false)
    expect(link('Ver oferta')).toBeUndefined()
    expect(link('Volver a mis ofertas')!.attributes('href')).toBe('/empresa')
  })

  it('al cambiar de oferta vuelve a cargar y descarta la respuesta atrasada', async () => {
    const late = deferred<Page>()
    vi.mocked(getApplicants)
      .mockReturnValueOnce(late.promise)
      .mockResolvedValueOnce({ items: [applicant(9, OTHER_JOB)], nextCursor: null })
    const { main, router, name, deckLabel } = await open()
    const signal = vi.mocked(getApplicants).mock.calls[0]![2]!

    await router.push(pathOf(OTHER_JOB.id))
    await flushPromises()
    expect(signal.aborted).toBe(true)
    late.resolve(page([1], 'segunda'))
    await flushPromises()

    expect(main.findAll('[data-swipe-card]')).toHaveLength(1)
    expect(name()).toBe('Persona 9 Solbrisa')
    expect(deckLabel()).toBe('Postulantes de Soporte')
    expect(getApplicants).toHaveBeenCalledTimes(2)
  })

  it('no arrastra de una oferta a otra ni las tarjetas ni el "no encontrada"', async () => {
    vi.mocked(getApplicants)
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce({ items: [applicant(9, OTHER_JOB)], nextCursor: null })
      .mockResolvedValueOnce(page([1]))
    const { router, name, click } = await open(OTHER_JOB.id)

    await router.push(pathOf(JOB.id))
    await flushPromises()
    expect(name()).toBe('Persona 9 Solbrisa')
    await click('Aceptar')

    await router.push(pathOf(OTHER_JOB.id))
    await flushPromises()
    expect(name()).toBe('Persona 1 Solbrisa')
  })

  it('al salir mientras carga cancela la petición', async () => {
    vi.mocked(getApplicants).mockReturnValueOnce(deferred<Page>().promise)
    const { router } = await open()
    const signal = vi.mocked(getApplicants).mock.calls[0]![2]!

    vi.mocked(getJob).mockRejectedValue(OFFLINE)
    await router.push('/empresa/matches')
    await flushPromises()

    expect(signal.aborted).toBe(true)
  })

  it('no muestra correos ni teléfonos', async () => {
    const { wrapper } = await open()

    expect(wrapper.find('a[href^="mailto:"], a[href^="tel:"]').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/@|\+\d[\d ]{6,}/)
  })
})
