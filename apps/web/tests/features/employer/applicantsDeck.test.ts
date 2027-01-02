import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFile } from '../../../src/api/candidate/files'
import {
  getApplicants,
  getApplication,
  reviewApplication,
} from '../../../src/api/employer/applications'
import { getJob, getJobs } from '../../../src/api/employer/jobs'
import { getMatches } from '../../../src/api/employer/matches'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountEmployer, stubScreen } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/candidate/files')
vi.mock('../../../src/api/employer/applications')
vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/matches')

type Page = Paginated<ApplicationForEmployer>

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
const ALREADY_REVIEWED = new ApiRequestError(409, 'ALREADY_REVIEWED', 'Ya fue evaluada.')
const notSaved = (number: number) =>
  `No sabemos si se guardó tu decisión sobre Persona ${number} Solbrisa. Si su tarjeta vuelve a aparecer, decide de nuevo.`

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ kind, message }) => [kind, message])

// Stands in for performance.now: a click right after a decision does not count.
let now = 0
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
  const clickNow = async (text: string) => {
    await main
      .findAll('button')
      .find((button) => button.text() === text)!
      .trigger('click')
    await flushPromises()
  }
  const click = async (text: string) => {
    now += 500
    await clickNow(text)
  }
  const deckLabel = () => main.get('section').attributes('aria-label')
  return { wrapper, router, main, card, name, click, clickNow, deckLabel }
}

beforeEach(() => {
  vi.resetAllMocks()
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  stubScreen()
  vi.mocked(getApplicants).mockResolvedValue(page([1, 2]))
  // Some tests leave the deck for Matches.
  vi.mocked(getMatches).mockResolvedValue({ items: [], nextCursor: null })
  vi.mocked(getJobs).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('mazo de postulantes', () => {
  it('avisa que carga y después muestra a la primera persona', async () => {
    const answer = deferred<Page>()
    vi.mocked(getApplicants).mockReturnValueOnce(answer.promise)

    const { main, name, deckLabel } = await open()
    expect(main.get('h1').text()).toBe('Postulantes')
    expect(main.get('[role="status"]').text()).toBe('Buscando postulantes')
    expect(deckLabel()).toBe('Postulantes')

    answer.resolve(page([1]))
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(name()).toBe('Persona 1 Solbrisa')
    expect(deckLabel()).toBe(`Postulantes de ${JOB.title}`)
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

  it('ya no avisa que las decisiones no se guardan', async () => {
    const { main } = await open()

    expect(main.find('[role="note"]').exists()).toBe(false)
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

    const { main, deckLabel } = await open()

    expect(main.get('h2').text()).toBe('No quedan postulantes por revisar')
    expect(deckLabel()).toBe('Postulantes')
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

  it('una oferta que no existe lo dice y lleva de vuelta', async () => {
    vi.mocked(getApplicants).mockRejectedValue(NOT_FOUND)

    const { main } = await open()

    expect(main.get('h2').text()).toBe('No encontramos esta oferta')
    expect(main.find('[role="alert"], [role="note"]').exists()).toBe(false)
    expect(main.get('section a').attributes('href')).toBe('/empresa')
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
})

describe('decidir en el mazo', () => {
  it.each([
    ['Aceptar', 'ACCEPT'],
    ['Rechazar', 'REJECT'],
  ])('%s guarda la decisión y la tarjeta sale sin esperar', async (button, decision) => {
    vi.mocked(reviewApplication).mockReturnValue(deferred<ApplicationForEmployer>().promise)
    const { name, click } = await open()

    await click(button)

    expect(reviewApplication).toHaveBeenCalledExactlyOnceWith(applicant(1).id, decision)
    expect(name()).toBe('Persona 2 Solbrisa')
    expect(messages()).toEqual([])
  })

  it.each([
    ['ArrowRight', 'ACCEPT'],
    ['ArrowLeft', 'REJECT'],
  ])('la flecha %s también guarda', async (key, decision) => {
    const { card } = await open()

    await card().trigger('keydown', { key })
    await flushPromises()

    expect(reviewApplication).toHaveBeenCalledExactlyOnceWith(applicant(1).id, decision)
  })

  it('si no se sabe si se guardó, la tarjeta vuelve detrás de la que está a la vista', async () => {
    vi.mocked(getApplicants).mockResolvedValue(page([1, 2, 3]))
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { name, click } = await open()
    await click('Aceptar')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(name()).toBe('Persona 2 Solbrisa')
    expect(messages()).toEqual([['error', notSaved(1)]])

    await click('Aceptar')
    expect(name()).toBe('Persona 1 Solbrisa')
    await click('Rechazar')
    expect(reviewApplication).toHaveBeenLastCalledWith(applicant(1).id, 'REJECT')
    expect(name()).toBe('Persona 3 Solbrisa')
  })

  it('si no quedaba ninguna a la vista, la que vuelve aparece', async () => {
    vi.mocked(getApplicants).mockResolvedValue(page([1]))
    vi.mocked(reviewApplication).mockRejectedValue(OFFLINE)
    const { name, click } = await open()

    await click('Aceptar')

    expect(name()).toBe('Persona 1 Solbrisa')
  })

  it('si ya estaba resuelta avisa y no vuelve', async () => {
    vi.mocked(reviewApplication).mockRejectedValue(ALREADY_REVIEWED)
    const { name, click } = await open()

    await click('Aceptar')

    expect(name()).toBe('Persona 2 Solbrisa')
    expect(messages()).toEqual([['info', 'Ya habías respondido a Persona 1 Solbrisa.']])
  })

  it('de dos decisiones seguidas solo vuelve la que falla', async () => {
    const first = deferred<ApplicationForEmployer>()
    const second = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const { main, name, click } = await open()
    await click('Aceptar')
    await click('Rechazar')

    second.resolve(applicant(2))
    first.reject(OFFLINE)
    await flushPromises()

    expect(name()).toBe('Persona 1 Solbrisa')
    expect(messages()).toEqual([['error', notSaved(1)]])
    await click('Aceptar')
    expect(main.find('[data-swipe-card]').exists()).toBe(false)
  })

  it('al cambiar de oferta y volver no olvida la decisión en camino', async () => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { router, name, click } = await open()
    await click('Aceptar')

    vi.mocked(getApplicants).mockResolvedValueOnce({
      items: [applicant(9, OTHER_JOB)],
      nextCursor: null,
    })
    await router.push(pathOf(OTHER_JOB.id))
    await flushPromises()
    await router.push(pathOf(JOB.id))
    await flushPromises()
    expect(name()).toBe('Persona 2 Solbrisa')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(name()).toBe('Persona 2 Solbrisa')
    await click('Aceptar')
    expect(name()).toBe('Persona 1 Solbrisa')
  })

  it('si la persona ya salió, el aviso aparece igual', async () => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { router, click } = await open()
    await click('Aceptar')

    vi.mocked(getJob).mockRejectedValue(OFFLINE)
    await router.push('/empresa/matches')
    answer.reject(OFFLINE)
    await flushPromises()

    expect(messages()).toEqual([['error', notSaved(1)]])
  })
})

describe('clics seguidos en el mazo', () => {
  it('un segundo clic antes de medio segundo no decide sobre la persona siguiente', async () => {
    const { name, click, clickNow } = await open()
    await click('Aceptar')

    now += 499
    await clickNow('Aceptar')
    await clickNow('Rechazar')
    expect(reviewApplication).toHaveBeenCalledOnce()
    expect(name()).toBe('Persona 2 Solbrisa')

    now += 1
    await clickNow('Rechazar')
    expect(reviewApplication).toHaveBeenLastCalledWith(applicant(2).id, 'REJECT')
  })

  it.each([
    ['tampoco abre el detalle de la persona siguiente', [1, 2]],
    ['con la última persona, tampoco sale de la pantalla', [1]],
  ])('%s ni recarga la página', async (_, people) => {
    vi.mocked(getApplicants).mockResolvedValue(page(people))
    const { router, main, click } = await open()
    await click('Aceptar')
    const push = vi.spyOn(router, 'push')

    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    main.get('section a').element.dispatchEvent(event)

    expect(push).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it('un clic que venía en camino no decide sobre la tarjeta que acaba de volver', async () => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    vi.mocked(getApplicants).mockResolvedValue(page([1]))
    const { name, click, clickNow } = await open()
    await click('Aceptar')

    now += 5000
    answer.reject(OFFLINE)
    await flushPromises()
    expect(name()).toBe('Persona 1 Solbrisa')
    await clickNow('Rechazar')
    expect(reviewApplication).toHaveBeenCalledOnce()

    await click('Rechazar')
    expect(reviewApplication).toHaveBeenLastCalledWith(applicant(1).id, 'REJECT')
  })

  it('si la tarjeta vuelve detrás de otra, un clic sobre la que está a la vista sí cuenta', async () => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { click, clickNow } = await open()
    await click('Aceptar')

    now += 5000
    answer.reject(OFFLINE)
    await flushPromises()
    await clickNow('Rechazar')

    expect(reviewApplication).toHaveBeenLastCalledWith(applicant(2).id, 'REJECT')
  })

  it('las flechas no esperan', async () => {
    const { card, click } = await open()
    await click('Aceptar')

    await card().trigger('keydown', { key: 'ArrowRight' })

    expect(reviewApplication).toHaveBeenCalledTimes(2)
  })
})

describe('una postulación que ya estaba respondida', () => {
  it.each([
    ['ACCEPTED', 'Ya habías aceptado a'],
    ['MATCH', 'Ya habías aceptado a'],
    ['REJECTED', 'Ya habías rechazado a'],
    ['WITHDRAWN', 'Ya habías respondido a'],
  ] as const)('con %s el aviso dice la respuesta que vale', async (status, notice) => {
    vi.mocked(reviewApplication)
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(ALREADY_REVIEWED)
    vi.mocked(getApplication).mockResolvedValue({ ...applicant(1), status })
    vi.mocked(getApplicants).mockResolvedValue(page([1]))
    const { main, click } = await open()
    await click('Aceptar')
    for (const { id } of [...toasts.value]) dismiss(id)

    await click('Rechazar')

    expect(vi.mocked(getApplication).mock.calls[0]![0]).toBe(applicant(1).id)
    expect(messages()).toEqual([['info', `${notice} Persona 1 Solbrisa.`]])
    expect(main.find('[data-swipe-card]').exists()).toBe(false)
  })

  it('si no se puede saber, lo dice igual', async () => {
    vi.mocked(reviewApplication).mockRejectedValue(ALREADY_REVIEWED)
    vi.mocked(getApplication).mockRejectedValue(OFFLINE)
    const { click } = await open()

    await click('Aceptar')

    expect(messages()).toEqual([['info', 'Ya habías respondido a Persona 1 Solbrisa.']])
  })
})

describe('si entretanto entra otra cuenta', () => {
  it.each([
    ['no se sabe si se guardó', OFFLINE],
    ['ya estaba respondida', ALREADY_REVIEWED],
  ])('una decisión que falla porque %s no avisa ahí', async (_case, failure) => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { click } = await open()
    await click('Aceptar')

    startNewSession()
    answer.reject(failure)
    await flushPromises()

    expect(messages()).toEqual([])
    expect(getApplication).not.toHaveBeenCalled()
  })

  it('tampoco si entra mientras se averigua la respuesta que vale', async () => {
    const standing = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockRejectedValueOnce(ALREADY_REVIEWED)
    vi.mocked(getApplication).mockReturnValueOnce(standing.promise)
    const { click } = await open()
    await click('Aceptar')

    startNewSession()
    standing.resolve({ ...applicant(1), status: 'ACCEPTED' })
    await flushPromises()

    expect(messages()).toEqual([])
  })
})

// Nobody can read a person in the time between the two clicks of a double click.
describe('el segundo clic de un doble clic al entrar al mazo', () => {
  it('en «Revisar postulantes» no decide sobre la primera persona', async () => {
    vi.mocked(getJobs).mockResolvedValue([
      {
        ...JOB,
        status: 'ACTIVE',
        counts: { PENDING: 2, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0 },
      },
    ])
    now = 10_000
    const { wrapper } = await mountEmployer('/empresa')
    const main = wrapper.get('main')
    await main
      .findAll('a')
      .find((link) => /Revisar postulantes/.test(link.text()))!
      .trigger('click')
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()
    const accept = () => main.findAll('button').find((button) => button.text() === 'Aceptar')!

    now += 200
    await accept().trigger('click')
    expect(reviewApplication).not.toHaveBeenCalled()

    now += 500
    await accept().trigger('click')
    expect(reviewApplication).toHaveBeenCalledExactlyOnceWith(applicant(1).id, 'ACCEPT')
  })

  it('en «Reintentar» tampoco', async () => {
    vi.mocked(getApplicants).mockRejectedValueOnce(OFFLINE)
    now = 10_000
    const { click, clickNow, name } = await open()

    await click('Reintentar')
    expect(name()).toBe('Persona 1 Solbrisa')
    now += 200
    await clickNow('Aceptar')

    expect(reviewApplication).not.toHaveBeenCalled()
  })
})

describe('en escritorio', () => {
  beforeEach(() => stubScreen({ desktop: true }))

  const panelOf = (main: Awaited<ReturnType<typeof open>>['main']) =>
    main.find('section[aria-label^="Detalle de"]')

  it('el detalle de la persona va al lado, y la tarjeta ya no lleva a otra pantalla', async () => {
    const { main, card } = await open()
    const { candidate, coverLetter, answers } = applicant(1)

    const panel = panelOf(main)
    expect(panel.attributes('aria-label')).toBe('Detalle de Persona 1 Solbrisa')
    expect(panel.findAll('h2').map((title) => title.text())).toEqual([
      'Lo que respondió',
      'Su carta',
      'Su perfil',
      'Experiencia',
      'Formación',
    ])
    for (const text of [
      'Postuló el 18 de diciembre de 2026',
      // With the region, which the card leaves out.
      'Ciudad Arcilla, Valle Norte, Costa Lumbre',
      coverLetter!,
      answers[0]!.questionText,
      candidate.experiences[0]!.description!,
      candidate.educations[0]!.degree,
    ]) {
      expect(panel.text()).toContain(text)
    }
    expect(card().find('a').exists()).toBe(false)
  })

  it('al decidir pasa a la persona que sigue, desde arriba, y después de la última no queda nada', async () => {
    vi.mocked(getApplicants).mockResolvedValue({
      items: [applicant(1), { ...applicant(2), coverLetter: 'La carta de la segunda.' }],
      nextCursor: null,
    })
    const { main, click } = await open()
    expect(window.scrollTo).not.toHaveBeenCalled()

    await click('Aceptar')
    expect(panelOf(main).attributes('aria-label')).toBe('Detalle de Persona 2 Solbrisa')
    expect(panelOf(main).text()).toContain('La carta de la segunda.')
    expect(panelOf(main).text()).not.toContain(applicant(1).coverLetter)
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0)
    await click('Rechazar')
    expect(panelOf(main).exists()).toBe(false)
    expect(main.get('h2').text()).toBe('No quedan postulantes por revisar')
  })

  it('su CV se abre desde ahí, y no con el segundo clic de una decisión', async () => {
    vi.mocked(getApplicants).mockResolvedValue({
      items: [applicant(1), { ...applicant(2), resumeFileId: 'cv-de-la-segunda' }],
      nextCursor: null,
    })
    vi.mocked(fetchFile).mockRejectedValue(OFFLINE)
    const { click, clickNow } = await open()

    await click('Aceptar')
    now += 200
    await clickNow('Ver su CV')
    expect(fetchFile).not.toHaveBeenCalled()

    await click('Ver su CV')
    expect(vi.mocked(fetchFile).mock.calls.map(([id]) => id)).toEqual(['cv-de-la-segunda'])
  })
})

it('en el teléfono no hay detalle al lado: la tarjeta lleva a él', async () => {
  const { main, card } = await open()

  expect(main.find('section[aria-label^="Detalle de"]').exists()).toBe(false)
  expect(card().get('a').text()).toBe('Ver detalle')
})
