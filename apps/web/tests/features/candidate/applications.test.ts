import type { ApplicationForCandidate, ApplicationStatus } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getApplications, withdrawApplication } from '../../../src/api/candidate/applications'
import { ApiRequestError } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountExplore, NOT_FOUND, offerCard, OFFLINE } from './mountExplore'

vi.mock('../../../src/api/candidate/applications')
vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/profile')

const application = (number: number, status: ApplicationStatus): ApplicationForCandidate => ({
  id: `00000000-0000-4000-9000-${String(number).padStart(12, '0')}`,
  status,
  submittedAt: '2026-12-20T12:00:00.000Z',
  decidedAt: null,
  jobOffer: offerCard(number, { companyName: `Empresa ${number}` }),
})
const ALL = [
  application(1, 'PENDING'),
  application(2, 'ACCEPTED'),
  application(3, 'MATCH'),
  application(4, 'REJECTED'),
  application(5, 'WITHDRAWN'),
  application(6, 'PENDING'),
]
const TRANSITION = new ApiRequestError(409, 'INVALID_TRANSITION', 'Ya no se puede.')
const CHANGED = 'Tu postulación a «Cargo 1» ya había cambiado.'

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const dialogButton = (name: string) => {
  const found = [...dialog()!.querySelectorAll('button')].find(
    (item) => item.textContent!.trim() === name,
  )
  if (!found) throw new Error(`No hay «${name}» en la confirmación`)
  return found
}
async function press(name: string) {
  const button = dialogButton(name)
  button.focus()
  button.click()
  await flushPromises()
}

async function open() {
  const screen = await mountExplore('/candidato/postulaciones')
  return {
    ...screen,
    names: () => screen.main.findAll('li').map((item) => item.get('h2').text()),
    row: (text: string) => screen.main.findAll('li').find((item) => item.text().includes(text))!,
  }
}

const RETIRE_1 = 'Retirar postulación a Cargo 1 de Empresa 1'
const DECLINE_2 = 'Declinar Cargo 2 de Empresa 2'

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getApplications).mockResolvedValue(ALL)
  vi.mocked(withdrawApplication).mockImplementation((id) =>
    Promise.resolve({ ...ALL.find((item) => item.id === id)!, status: 'WITHDRAWN' }),
  )
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('postulaciones', () => {
  it('avisa que carga y muestra primero las que esperan a la persona', async () => {
    const answer = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(answer.promise)
    const { main, titles, names } = await open()
    expect(titles()).toEqual(['Postulaciones'])
    expect(main.get('[role="status"]').text()).toBe('Buscando tus postulaciones')

    answer.resolve(ALL)
    await flushPromises()
    expect(names()).toEqual([
      'Le interesas a Empresa 2',
      'Cargo 1',
      'Cargo 3',
      'Cargo 4',
      'Cargo 5',
      'Cargo 6',
    ])
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.find('[role="note"]').exists()).toBe(false)
  })

  it.each([
    [1, 'Empresa 1 aún no responde', [RETIRE_1]],
    [3, 'Hiciste Match con Empresa 3', []],
    [4, 'Empresa 4 no siguió contigo', []],
    [5, 'Te retiraste de Empresa 5', []],
  ])('la del cargo %i dice en qué va, y solo la pendiente se retira', async (n, phrase, names) => {
    const { row } = await open()
    const item = row(`Cargo ${n}`)
    expect(item.text()).toContain(phrase)
    expect(item.findAll('button').map((button) => button.attributes('aria-label'))).toEqual(names)
  })

  it('la aceptada se puede declinar, y confirmar el Match viene pronto', async () => {
    const { row, click } = await open()
    const block = row('Cargo 2')
    expect(block.text()).toContain('Te toca a ti')
    expect(block.findAll('button').map((button) => button.text())).toEqual([
      'Declinar',
      'Confirmar Match',
    ])

    await click('Confirmar Match con Empresa 2 por Cargo 2')
    expect(messages()).toEqual(['Disponible pronto'])
  })

  it('sin postulaciones lo dice y lleva a Explorar', async () => {
    vi.mocked(getApplications).mockResolvedValue([])
    const { main, link } = await open()
    expect(main.get('h2').text()).toBe('Aún no postulas')
    expect(link('Ir a Explorar')!.attributes('href')).toBe('/candidato')
  })

  it('si falla la carga deja reintentar', async () => {
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    const { main, click, names } = await open()
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await click('Reintentar')
    expect(names()).toHaveLength(6)
    expect(focused()).toBe('Postulaciones')
  })

  it('al salir cancela la carga', async () => {
    vi.mocked(getApplications).mockReturnValueOnce(deferred<ApplicationForCandidate[]>().promise)
    const { wrapper } = await open()
    const signal = vi.mocked(getApplications).mock.calls[0]![0]!
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })
})

describe('retirar', () => {
  it('pide confirmar, y al cancelar no envía nada y vuelve al botón', async () => {
    const { click, button } = await open()
    await click(RETIRE_1)
    expect(dialog()!.querySelector('h2')!.textContent!.trim()).toBe('Retirar postulación')
    expect(dialog()!.textContent).toContain('Cargo 1')
    expect(dialog()!.textContent).toContain('Empresa 1')
    expect(dialog()!.textContent).toContain('y no podrás volver a postular a esta oferta.')
    expect(dialog()!.contains(document.activeElement)).toBe(true)

    await press('Cancelar')
    expect(dialog()).toBeNull()
    expect(withdrawApplication).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(button(RETIRE_1)!.element)
  })

  it('se envía una sola vez, no se cierra mientras espera y queda retirada en su lugar', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
    const { click, names, row } = await open()
    const before = names()
    await click(RETIRE_1)
    const confirm = dialogButton('Retirar')
    // Both in the same tick, before the button is shown as disabled.
    confirm.click()
    confirm.click()
    await flushPromises()
    expect(withdrawApplication).toHaveBeenCalledExactlyOnceWith(ALL[0]!.id)
    expect(confirm.getAttribute('aria-busy')).toBe('true')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(dialog()).not.toBeNull()

    answer.resolve({ ...ALL[0]!, status: 'WITHDRAWN' })
    await flushPromises()
    expect(dialog()).toBeNull()
    expect(names()).toEqual(before)
    expect(row('Cargo 1').text()).toContain('Te retiraste de Empresa 1')
    expect(row('Cargo 1').find('button').exists()).toBe(false)
    expect(focused()).toBe('Cargo 1')
    expect(messages()).toEqual(['Retiramos tu postulación.'])
    expect(getApplications).toHaveBeenCalledOnce()
  })

  it('declinar la aceptada la pasa a la lista, en el orden de la API', async () => {
    const { click, names, row } = await open()
    await click(DECLINE_2)
    expect(dialog()!.querySelector('h2')!.textContent!.trim()).toBe('Declinar oferta')
    await press('Declinar')

    expect(withdrawApplication).toHaveBeenCalledExactlyOnceWith(ALL[1]!.id)
    expect(names().slice(0, 3)).toEqual(['Cargo 1', 'Cargo 2', 'Cargo 3'])
    expect(row('Cargo 2').text()).toContain('Te retiraste de Empresa 2')
    expect(focused()).toBe('Cargo 2')
  })

  it.each([
    ['ya no se puede', TRANSITION],
    ['ya no existe', NOT_FOUND],
  ])('si la API dice que %s, recarga la lista y avisa', async (_name, error) => {
    vi.mocked(withdrawApplication).mockRejectedValueOnce(error)
    const { click, row, main } = await open()
    await click(RETIRE_1)
    const reload = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(reload.promise)
    await press('Retirar')

    // Nothing to withdraw until it arrives, so an old answer cannot undo a withdrawal.
    expect(dialog()).toBeNull()
    expect(main.findAll('li')).toHaveLength(0)
    expect(focused()).toBe('Postulaciones')

    reload.resolve([application(1, 'REJECTED')])
    await flushPromises()
    expect(messages()).toEqual([CHANGED])
    expect(row('Cargo 1').text()).toContain('Empresa 1 no siguió contigo')
    expect(focused()).toBe('Postulaciones')
  })

  it('si el retiro anterior sí llegó, reintentar dice que ya está retirada', async () => {
    vi.mocked(withdrawApplication).mockRejectedValueOnce(OFFLINE).mockRejectedValueOnce(TRANSITION)
    const { click, row } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    vi.mocked(getApplications).mockResolvedValueOnce([application(1, 'WITHDRAWN')])
    await press('Retirar')
    expect(messages()).toEqual(['Tu postulación a «Cargo 1» ya está retirada.'])
    expect(row('Cargo 1').text()).toContain('Te retiraste de Empresa 1')
  })

  it('cancelar después de un error recarga la lista, por si el retiro sí llegó', async () => {
    vi.mocked(withdrawApplication).mockRejectedValueOnce(OFFLINE)
    const { click, row } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    vi.mocked(getApplications).mockResolvedValueOnce([application(1, 'WITHDRAWN')])
    await press('Cancelar')
    expect(dialog()).toBeNull()
    expect(row('Cargo 1').text()).toContain('Te retiraste de Empresa 1')
    expect(focused()).toBe('Postulaciones')
    expect(messages()).toEqual([])
  })

  it('el botón de confirmar describe que es definitivo', async () => {
    const { click } = await open()
    await click(RETIRE_1)
    const description = dialogButton('Retirar').getAttribute('aria-describedby')!
    expect(document.getElementById(description)!.textContent).toContain('no podrás volver')
  })

  it('si esa recarga falla deja reintentar', async () => {
    vi.mocked(withdrawApplication).mockRejectedValueOnce(TRANSITION)
    const { click, names } = await open()
    await click(RETIRE_1)
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    await press('Retirar')
    await click('Reintentar')
    expect(names()).toHaveLength(6)
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['con un error del servidor', new ApiRequestError(500, 'INTERNAL', 'Falló.')],
  ])('%s la confirmación sigue abierta y reintenta desde el mismo botón', async (_name, error) => {
    vi.mocked(withdrawApplication).mockRejectedValueOnce(error)
    const { click, row } = await open()
    await click(RETIRE_1)
    await press('Retirar')

    expect(dialog()!.querySelector('[role="alert"]')!.textContent).toBe(error.message)
    expect(row('Cargo 1').text()).toContain('aún no responde')
    expect(document.activeElement).toBe(dialogButton('Retirar'))

    await press('Retirar')
    expect(dialog()).toBeNull()
    expect(row('Cargo 1').text()).toContain('Te retiraste')
  })

  it('tras un error no le quita el foco a quien ya lo movió', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
    const { click } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    dialogButton('Cerrar').focus()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(document.activeElement).toBe(dialogButton('Cerrar'))
  })

  it.each(['resuelve', 'falla', 'ya cambió'])(
    'si sale de la pantalla y después %s, no pasa nada',
    async (end) => {
      const answer = deferred<ApplicationForCandidate>()
      vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
      const { click, router, titles } = await open()
      await click(RETIRE_1)
      await press('Retirar')
      await router.push('/candidato/matches')
      await flushPromises()
      expect(dialog()).toBeNull()
      const active = document.activeElement

      if (end === 'resuelve') answer.resolve({ ...ALL[0]!, status: 'WITHDRAWN' })
      else answer.reject(end === 'falla' ? OFFLINE : TRANSITION)
      await flushPromises()
      expect(titles()).toEqual(['Matches'])
      expect(document.activeElement).toBe(active)
      expect(messages()).toEqual([])
      expect(getApplications).toHaveBeenCalledOnce()
    },
  )
})
