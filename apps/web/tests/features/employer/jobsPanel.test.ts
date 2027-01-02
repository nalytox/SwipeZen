import type { ApplicationStatus, JobStatus } from '@swipzen/shared/common'
import type { JobOfferSummary } from '@swipzen/shared/employer'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getJobs } from '../../../src/api/employer/jobs'
import { getMatches } from '../../../src/api/employer/matches'
import { ApiRequestError } from '../../../src/api/client'
import { wordWidth } from '../../../src/components/swipe/titleSize'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'

vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/matches')

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

function job(
  number: number,
  status: JobStatus = 'ACTIVE',
  counts: Partial<Record<ApplicationStatus, number>> = {},
): JobOfferSummary {
  return {
    id: idOf(number),
    title: `Cargo ${number}`,
    status,
    counts: { PENDING: 0, ACCEPTED: 0, REJECTED: 0, WITHDRAWN: 0, MATCH: 0, ...counts },
  }
}

const editPath = (number: number) => `/empresa/ofertas/${idOf(number)}/editar`
const focused = () => document.activeElement?.textContent?.trim()

async function open(jobs?: JobOfferSummary[], path = '/empresa') {
  if (jobs) vi.mocked(getJobs).mockResolvedValue(jobs)
  const { wrapper, router } = await mountEmployer(path)
  const main = wrapper.get('main')
  // One array of titles per column.
  const columns = () => main.findAll('ul').map((ul) => ul.findAll('h2').map((h2) => h2.text()))
  return { wrapper, router, main, columns }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getJobs).mockResolvedValue([])
  // Some tests leave the panel for Matches.
  vi.mocked(getMatches).mockResolvedValue({ items: [], nextCursor: null })
})

enableAutoUnmount(afterEach)

describe('panel de ofertas', () => {
  it('avisa que carga y después muestra las ofertas, sin aviso de datos de ejemplo', async () => {
    const answer = deferred<JobOfferSummary[]>()
    vi.mocked(getJobs).mockReturnValueOnce(answer.promise)

    const { main } = await open()
    expect(main.get('h1').text()).toBe('Ofertas')
    expect(main.get('[role="status"]').text()).toBe('Buscando tus ofertas')

    answer.resolve([job(1)])
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.find('[role="note"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Cargo 1')
  })

  it('pone primero las que tienen a alguien por revisar y aparte el resto, en el orden de la API', async () => {
    const { main, columns } = await open([
      job(1, 'DRAFT'),
      job(2, 'ACTIVE', { PENDING: 3, ACCEPTED: 1 }),
      job(3, 'PAUSED', { MATCH: 1 }),
      job(4, 'CLOSED', { PENDING: 1 }),
    ])

    expect(columns()).toEqual([
      ['Cargo 2', 'Cargo 4'],
      ['Cargo 1', 'Cargo 3'],
    ])
    expect(main.text()).toContain('3 por revisar')
    expect(main.text()).toContain('Activa. 1 aceptada.')
    expect(main.text()).toContain('Pausada. 1 Match.')
    expect(main.text()).toContain('Borrador, sin publicar.')
  })

  it('el título abre la oferta y "Revisar postulantes" lleva al mazo', async () => {
    const { main } = await open([job(1, 'ACTIVE', { PENDING: 2 }), job(2)])
    const [toReview, other] = main.findAll('li')

    expect(toReview!.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Cargo 1', editPath(1)],
      ['Revisar postulantes de Cargo 1', `/empresa/ofertas/${idOf(1)}/postulantes`],
    ])
    expect(other!.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Cargo 2', editPath(2)],
    ])
    // Not only the title: a finger can press anywhere on the block.
    for (const title of main.findAll('h2 a')) expect(title.classes()).toContain('after:inset-0')
    expect(main.find('a[href="/empresa/ofertas/nueva"]').exists()).toBe(true)
  })

  it('mide la palabra más larga del título para no cortarla', async () => {
    const title = 'Electromecánico de mantención'
    const { main } = await open([
      { ...job(1, 'ACTIVE', { PENDING: 1 }), title },
      { ...job(2), title },
    ])

    for (const heading of main.findAll('h2')) {
      expect(heading.attributes('style')).toContain(`--word: ${wordWidth(title)}`)
    }
    expect(main.findAll('h2')).toHaveLength(2)
  })

  it('sin ofertas lo dice y lleva a crear la primera', async () => {
    const { main } = await open([])

    expect(main.get('h2').text()).toBe('Aún no tienes ofertas')
    expect(main.text()).toContain('Cuando publiques una, verás aquí quién postula.')
    const create = main.findAll('a').find((a) => a.text() === 'Crear la primera')!
    expect(create.attributes('href')).toBe('/empresa/ofertas/nueva')
  })

  it('si falla la carga deja reintentar, con el foco en el título', async () => {
    vi.mocked(getJobs).mockRejectedValueOnce(OFFLINE)

    const { main, columns } = await open([job(1)])
    const alert = main.get('[role="alert"]')
    expect(alert.text()).toContain('No pudimos cargar tus ofertas')
    expect(alert.text()).toContain(OFFLINE.message)

    await alert.get('button').trigger('click')
    await flushPromises()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(columns()).toEqual([['Cargo 1']])
    expect(focused()).toBe('Ofertas')
  })

  it('al salir mientras carga cancela la petición y no deja un error', async () => {
    const answer = deferred<JobOfferSummary[]>()
    vi.mocked(getJobs).mockReturnValueOnce(answer.promise)
    const { wrapper, router } = await open()
    const signal = vi.mocked(getJobs).mock.calls[0]![0]!
    expect(signal.aborted).toBe(false)

    await router.push('/empresa/matches')
    await flushPromises()
    expect(signal.aborted).toBe(true)

    answer.reject(new DOMException('Aborted', 'AbortError'))
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})

describe('filtro por estado', () => {
  const many = (count: number, status: JobStatus, from = 1) =>
    Array.from({ length: count }, (_, index) => job(from + index, status))

  it.each([
    ['seis ofertas en dos estados', [...many(5, 'ACTIVE'), job(6, 'PAUSED')]],
    ['siete ofertas en un solo estado', many(7, 'ACTIVE')],
  ])('no aparece con %s', async (_name, jobs) => {
    const { main } = await open(jobs)

    expect(main.find('select').exists()).toBe(false)
  })

  it('con siete en dos estados ofrece solo los que hay y filtra las dos columnas', async () => {
    const { main, columns } = await open([
      job(1, 'CLOSED', { PENDING: 1 }),
      job(2, 'ACTIVE', { PENDING: 1 }),
      job(3, 'CLOSED'),
      ...many(4, 'ACTIVE', 4),
    ])
    const select = main.get('select')

    expect(main.get('label').text()).toBe('Mostrar')
    expect(select.findAll('option:not(:disabled)').map((option) => option.text())).toEqual([
      'Todas',
      'Activas',
      'Cerradas',
    ])
    expect(select.get<HTMLOptionElement>('option:checked').text()).toBe('Todas')

    await select.setValue('CLOSED')
    await flushPromises()
    expect(columns()).toEqual([['Cargo 1'], ['Cargo 3']])
    // Choosing does not hide the filter, although fewer than seven are left.
    await select.setValue('ACTIVE')
    await flushPromises()
    expect(columns()).toEqual([['Cargo 2'], ['Cargo 4', 'Cargo 5', 'Cargo 6', 'Cargo 7']])
    await select.setValue('ALL')
    await flushPromises()
    expect(columns().flat()).toHaveLength(7)
    expect(getJobs).toHaveBeenCalledOnce()
  })

  it('nombra los cuatro estados en su orden', async () => {
    const { main } = await open([
      ...many(4, 'CLOSED'),
      job(5, 'DRAFT'),
      job(6, 'PAUSED'),
      job(7, 'ACTIVE'),
    ])

    expect(main.findAll('option:not(:disabled)').map((option) => option.text())).toEqual([
      'Todas',
      'Activas',
      'Pausadas',
      'Borradores',
      'Cerradas',
    ])
  })
})

describe('el filtro en la dirección', () => {
  const jobs = [
    job(1, 'CLOSED'),
    ...Array.from({ length: 6 }, (_, index) => job(index + 2, 'ACTIVE')),
  ]

  it('elegir un estado lo deja en la dirección sin sumar historial, y "Todas" lo quita', async () => {
    const { main, router } = await open(jobs)
    const push = vi.spyOn(router, 'push')
    const replace = vi.spyOn(router, 'replace')
    const choose = async (value: string) => {
      await main.get('select').setValue(value)
      await flushPromises()
    }

    await choose('CLOSED')
    expect(router.currentRoute.value.fullPath).toBe('/empresa?estado=cerradas')
    await choose('ALL')
    expect(router.currentRoute.value.fullPath).toBe('/empresa')
    expect(replace).toHaveBeenCalledTimes(2)
    expect(push).not.toHaveBeenCalled()
  })

  it('con el estado en la dirección parte filtrado', async () => {
    const { main, columns } = await open(jobs, '/empresa?estado=cerradas')
    expect(main.get('select').element.value).toBe('CLOSED')
    expect(columns()).toEqual([['Cargo 1']])
  })

  it.each([
    ['inventado', 'archivadas'],
    ['que ninguna oferta tiene', 'pausadas'],
  ])('un estado %s cuenta como sin filtro', async (_case, state) => {
    const { main, columns } = await open(jobs, `/empresa?estado=${state}`)
    expect(main.get('select').element.value).toBe('ALL')
    expect(columns().flat()).toHaveLength(7)
  })

  it('sin selector a la vista no filtra', async () => {
    const few = [job(1, 'CLOSED'), job(2, 'ACTIVE')]
    const { columns } = await open(few, '/empresa?estado=cerradas')
    expect(columns().flat()).toHaveLength(2)
  })
})
