import type { ApplicationForEmployer, Paginated } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../../../src/api/client'
import { getAccepted } from '../../../src/api/employer/applications'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/employer/applications')

type Page = Paginated<ApplicationForEmployer>

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const [SAMPLE] = SAMPLE_APPLICANTS as [ApplicationForEmployer]
const idOf = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`

const accepted = (number: number): ApplicationForEmployer => ({
  ...SAMPLE,
  id: idOf(number),
  status: 'ACCEPTED',
  candidate: { ...SAMPLE.candidate, firstName: 'Persona', lastName: String(number) },
  jobOffer: { id: idOf(100), title: `Cargo ${number}` },
})
const pageOf = (numbers: number[], nextCursor: string | null = null): Page => ({
  items: numbers.map(accepted),
  nextCursor,
})

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()

async function open() {
  const { wrapper } = await mountEmployer('/empresa/matches/por-confirmar')
  const main = wrapper.get('main')
  const link = (text: string) => main.findAll('a').find((a) => a.text() === text)
  const button = (text: string) => main.findAll('button').find((b) => b.text() === text)
  const click = async (text: string) => {
    const target = button(text)!
    // As a real click does, which trigger() leaves out.
    target.element.focus()
    await target.trigger('click')
    await flushPromises()
  }
  const names = () => main.findAll('li h2').map((h2) => h2.text())
  return { wrapper, main, link, button, click, names }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getAccepted).mockResolvedValue(pageOf([1, 2]))
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('por confirmar', () => {
  it('avisa que carga y muestra a quién se aceptó y para qué oferta, en el orden de la API', async () => {
    const answer = deferred<Page>()
    vi.mocked(getAccepted).mockReturnValueOnce(answer.promise)
    const { main, names, link, button } = await open()
    expect(main.get('h1').text()).toBe('Por confirmar')
    expect(main.get('[role="status"]').text()).toBe('Buscando a quién falta confirmar')
    expect(main.text()).not.toContain('Aceptaste a estas personas')

    answer.resolve(pageOf([2, 1]))
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.text()).toContain(
      'Aceptaste a estas personas. Cuando confirmen, verás su contacto en Matches.',
    )
    expect(names()).toEqual(['Persona 2', 'Persona 1'])
    expect(main.findAll('li')[0]!.text()).toContain('Cargo 2')
    expect(link('Volver a Matches')!.attributes('href')).toBe('/empresa/matches')
    expect(button('Ver más')).toBeUndefined()
  })

  it('el nombre lleva a su postulación, que sabe volver acá', async () => {
    const { link } = await open()
    expect(link('Persona 2')!.attributes('href')).toBe(
      `/empresa/postulaciones/${idOf(2)}?desde=por-confirmar`,
    )
  })

  it('sin nadie lo dice y lleva a Ofertas', async () => {
    vi.mocked(getAccepted).mockResolvedValue(pageOf([]))
    const { main, link } = await open()
    expect(main.get('h2').text()).toBe('Nadie por confirmar')
    expect(main.text()).toContain('Cuando aceptes a alguien, aparecerá aquí hasta que confirme.')
    expect(main.text()).not.toContain('Aceptaste a estas personas')
    expect(link('Ir a Ofertas')!.attributes('href')).toBe('/empresa')
  })

  it('si falla la carga deja reintentar, con el foco en el título', async () => {
    vi.mocked(getAccepted).mockRejectedValueOnce(OFFLINE)
    const { main, click, names } = await open()
    expect(main.get('[role="alert"]').text()).toContain('No pudimos cargar la lista')
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await click('Reintentar')
    expect(names()).toEqual(['Persona 1', 'Persona 2'])
    expect(focused()).toBe('Por confirmar')
  })

  it('"Ver más" agrega la página siguiente y enfoca a la primera persona nueva', async () => {
    const answer = deferred<Page>()
    vi.mocked(getAccepted)
      .mockResolvedValueOnce(pageOf([1, 2], 'cursor-2'))
      .mockReturnValueOnce(answer.promise)
    const { click, names, button } = await open()
    const more = button('Ver más')!
    await click('Ver más')
    expect(getAccepted).toHaveBeenLastCalledWith('cursor-2', expect.any(AbortSignal))
    expect(more.attributes('disabled')).toBeDefined()

    answer.resolve(pageOf([3]))
    await flushPromises()
    expect(names()).toEqual(['Persona 1', 'Persona 2', 'Persona 3'])
    expect(focused()).toBe('Persona 3')
    expect(button('Ver más')).toBeUndefined()
  })

  it('si "Ver más" falla avisa, conserva la lista y deja reintentar', async () => {
    vi.mocked(getAccepted)
      .mockResolvedValueOnce(pageOf([1, 2], 'cursor-2'))
      .mockRejectedValueOnce(OFFLINE)
    const { click, names } = await open()
    await click('Ver más')
    expect(messages()).toEqual(['No pudimos cargar a más personas. Inténtalo de nuevo.'])
    expect(names()).toEqual(['Persona 1', 'Persona 2'])
    expect(focused()).toBe('Ver más')
  })

  it('al salir cancela lo que venía', async () => {
    const { wrapper } = await open()
    const signal = vi.mocked(getAccepted).mock.calls[0]![1]!
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })
})
