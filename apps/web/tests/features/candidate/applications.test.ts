import type {
  ApplicationForCandidate,
  ApplicationStatus,
  MatchDetail,
} from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  apply,
  getApplications,
  withdrawApplication,
} from '../../../src/api/candidate/applications'
import { confirmMatch, getMatch } from '../../../src/api/candidate/matches'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { sendApplication } from '../../../src/features/candidate/deck/decisions'
import { deferred } from '../../deferred'
import {
  matchDetail,
  mountExplore,
  NOT_FOUND,
  offerCard,
  OFFLINE,
  stubScreen,
} from './mountExplore'

vi.mock('../../../src/api/candidate/applications')
vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/matches')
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
const UNKNOWN = 'No sabemos si se retiró tu postulación a «Cargo 1». Revísala en Postulaciones.'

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

// The first download of a screen may take longer than what a test waits for it.
beforeAll(async () => {
  await import('../../../src/features/candidate/matches/MatchCreatedView.vue')
}, 60_000)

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

  it('la aceptada se puede declinar o confirmar', async () => {
    const { row } = await open()
    const block = row('Cargo 2')
    expect(block.text()).toContain('Te toca a ti')
    expect(block.findAll('button').map((button) => button.text())).toEqual([
      'Declinar',
      'Confirmar Match',
    ])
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

describe('con un envío todavía en camino', () => {
  // Sent from the wizard, which was left before the answer.
  async function openWhileSending(list: ApplicationForCandidate[]) {
    vi.mocked(getApplications).mockResolvedValue(list)
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const screen = await mountExplore('/candidato/matches')
    const input = { jobOfferId: offerCard(1).id, answers: [], coverLetter: null }
    void sendApplication(input).catch(() => {})
    await screen.router.push('/candidato/postulaciones')
    await flushPromises()
    return {
      ...screen,
      answer,
      names: () => screen.wrapper.findAll('li h2').map((h2) => h2.text()),
      text: () => screen.wrapper.get('main').text(),
      click: async (name: string) => {
        const button = screen.wrapper.findAll('main button').find((item) => item.text() === name)!
        await button.trigger('click')
        await flushPromises()
      },
    }
  }

  it('la lista vacía no dice que no hay nada hasta saberlo', async () => {
    const { answer, text } = await openWhileSending([])
    expect(text()).toContain('Enviando tu postulación')
    expect(text()).not.toContain('Aún no postulas')

    const list = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(list.promise)
    answer.reject(OFFLINE)
    await flushPromises()
    expect(text()).toContain('Buscando tus postulaciones')
    list.resolve([])
    await flushPromises()
    expect(text()).toContain('Aún no postulas')
  })

  it('si la lista no se puede pedir de nuevo lo avisa, y al reintentar vuelve a buscar', async () => {
    const { answer, text, click, names } = await openWhileSending([])
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    answer.resolve(ALL[0]!)
    await flushPromises()
    expect(text()).toContain(OFFLINE.message)

    const list = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(list.promise)
    await click('Reintentar')
    expect(text()).toContain('Buscando tus postulaciones')
    list.resolve([ALL[0]!])
    await flushPromises()
    expect(names()).toEqual(['Cargo 1'])
  })

  it('con el error de carga a la vista, terminar el envío no lo quita', async () => {
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    const { answer, text } = await openWhileSending([ALL[0]!])
    expect(text()).toContain('Reintentar')
    answer.resolve(ALL[0]!)
    await flushPromises()
    expect(text()).toContain('Reintentar')
    expect(getApplications).toHaveBeenCalledOnce()
  })

  it('la nueva se suma sin deshacer un retiro ni cerrar otra confirmación', async () => {
    const { answer, names, wrapper, click } = await openWhileSending([ALL[5]!])
    const list = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(list.promise)
    answer.resolve(ALL[0]!)
    await flushPromises()
    expect(names()).toEqual(['Cargo 6'])

    await click('Retirar postulación')
    await press('Retirar')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Te retiraste de Empresa 6'))
    // Built before the withdrawal.
    list.resolve([ALL[0]!, ALL[5]!])
    await flushPromises()
    expect(names()).toEqual(['Cargo 1', 'Cargo 6'])
    expect(wrapper.text()).toContain('Te retiraste de Empresa 6')
  })

  it('si no se puede actualizar, conserva la lista y lo avisa', async () => {
    const { answer, names } = await openWhileSending([ALL[5]!])
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    answer.reject(OFFLINE)
    await flushPromises()
    expect(names()).toEqual(['Cargo 6'])
    expect(messages()).toEqual([`No pudimos actualizar la lista. ${OFFLINE.message}`])
  })

  it.each(['trae la lista vacía', 'falla'])(
    'una respuesta anterior que %s mientras llega la nueva no cuenta',
    async (end) => {
      const old = deferred<ApplicationForCandidate[]>()
      const latest = deferred<ApplicationForCandidate[]>()
      const answer = deferred<ApplicationForCandidate>()
      vi.mocked(getApplications)
        .mockReturnValueOnce(old.promise)
        .mockReturnValueOnce(latest.promise)
      vi.mocked(apply).mockReturnValueOnce(answer.promise)
      const { main, names } = await open()
      void sendApplication({ jobOfferId: offerCard(1).id, answers: [], coverLetter: null })
      await flushPromises()
      answer.resolve(ALL[0]!)
      await flushPromises()

      if (end === 'falla') old.reject(OFFLINE)
      else old.resolve([])
      await flushPromises()
      expect(main.get('[role="status"]').text()).toBe('Buscando tus postulaciones')
      latest.resolve([ALL[0]!])
      await flushPromises()
      expect(names()).toEqual(['Cargo 1'])
    },
  )

  it.each([
    ['un retiro', 'WITHDRAWN', 'Tu postulación a «Cargo 2» ya está retirada.'],
    ['un Match', 'MATCH', 'Tu Match con Empresa 2 por «Cargo 2» ya está confirmado.'],
  ] as const)(
    'si termina mientras se recarga tras %s que ya estaba hecho, el aviso llega igual',
    async (_name, status, notice) => {
      const { answer, names, wrapper } = await openWhileSending([ALL[1]!])
      vi.mocked(withdrawApplication).mockRejectedValueOnce(TRANSITION)
      vi.mocked(confirmMatch).mockRejectedValueOnce(TRANSITION)
      // As fetch does.
      vi.mocked(getApplications).mockImplementationOnce(
        (signal) =>
          new Promise((_resolve, reject) => {
            signal!.addEventListener('abort', () => reject(signal!.reason))
          }),
      )
      const latest = deferred<ApplicationForCandidate[]>()
      vi.mocked(getApplications).mockReturnValueOnce(latest.promise)
      const label = status === 'MATCH' ? CONFIRM_2 : DECLINE_2
      await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
      if (status === 'WITHDRAWN') await press('Declinar')
      await flushPromises()

      answer.resolve(ALL[0]!)
      await flushPromises()
      latest.resolve([ALL[0]!, application(2, status)])
      await flushPromises()
      expect(names()).toEqual(['Cargo 1', 'Cargo 2'])
      expect(messages()).toEqual([notice])
    },
  )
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

  it.each<[string, ApiRequestError | null, string[]]>([
    ['resuelve', null, []],
    ['falla', OFFLINE, [UNKNOWN]],
    ['ya cambió', TRANSITION, [UNKNOWN]],
  ])(
    'si sale de la pantalla y después %s, no la mueve, y avisa solo si no se retiró',
    async (_name, error, notices) => {
      const answer = deferred<ApplicationForCandidate>()
      vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
      const { click, router, titles } = await open()
      await click(RETIRE_1)
      await press('Retirar')
      await router.push('/candidato/matches')
      await flushPromises()
      expect(dialog()).toBeNull()
      const active = document.activeElement

      if (error) answer.reject(error)
      else answer.resolve({ ...ALL[0]!, status: 'WITHDRAWN' })
      await flushPromises()
      expect(titles()).toEqual(['Matches'])
      expect(document.activeElement).toBe(active)
      expect(messages()).toEqual(notices)
      expect(getApplications).toHaveBeenCalledOnce()
    },
  )

  it('si falla mientras la otra pantalla se descarga, avisa al llegar', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    const download = deferred<void>()
    router.beforeResolve(() => download.promise)
    const leaving = router.push('/candidato/matches')
    await flushPromises()

    answer.reject(OFFLINE)
    await flushPromises()
    expect(messages()).toEqual([])

    download.resolve()
    await leaving
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('candidate.matches')
    expect(messages()).toEqual([UNKNOWN])
  })

  it('si sale y vuelve antes de la respuesta, la lista queda al día al terminar', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
    const { click, router, row, button } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    await router.push('/candidato/matches')
    await router.push('/candidato/postulaciones')
    await flushPromises()
    expect(row('Cargo 1').text()).toContain('aún no responde')
    expect(button(RETIRE_1)!.attributes('disabled')).toBeDefined()
    expect(button('Retirar postulación a Cargo 6 de Empresa 6')!.attributes('disabled')).toBe(
      undefined,
    )

    const withdrawn = application(1, 'WITHDRAWN')
    vi.mocked(getApplications).mockResolvedValue([withdrawn, ...ALL.slice(1)])
    answer.resolve(withdrawn)
    await flushPromises()
    expect(row('Cargo 1').text()).toContain('Te retiraste')
    expect(button(RETIRE_1)).toBeUndefined()
  })

  it('al retirar no pide la lista de nuevo', async () => {
    const { click } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    expect(getApplications).toHaveBeenCalledOnce()
  })

  it('si falla con otra sesión ya abierta, no avisa', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(withdrawApplication).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(RETIRE_1)
    await press('Retirar')
    await router.push('/candidato/matches')
    startNewSession()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(messages()).toEqual([])
  })
})

const CONFIRM_2 = 'Confirmar Match con Empresa 2 por Cargo 2'
const CONFIRM_7 = 'Confirmar Match con Empresa 7 por Cargo 7'
const MATCH = matchDetail(2)
const UNSENT = 'No sabemos si tu Match con Empresa 2 quedó confirmado. Inténtalo de nuevo.'
const UNKNOWN_MATCH =
  'No sabemos si tu Match con Empresa 2 quedó confirmado. Revísalo en Postulaciones.'
const ALREADY = 'Tu Match con Empresa 2 por «Cargo 2» ya está confirmado.'

describe('confirmar el Match', () => {
  beforeEach(() => {
    stubScreen()
    vi.mocked(getApplications).mockResolvedValue([...ALL, application(7, 'ACCEPTED')])
    vi.mocked(confirmMatch).mockResolvedValue(MATCH)
    vi.mocked(getMatch).mockResolvedValue(MATCH)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('se envía una sola vez, sin otra acción mientras espera, y lleva a Hay Match', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { button, router, wrapper } = await open()
    // All in the same tick, before the buttons are shown as disabled.
    for (const name of [CONFIRM_2, CONFIRM_2, CONFIRM_7, DECLINE_2, RETIRE_1]) {
      button(name)!.element.click()
    }
    await flushPromises()

    expect(confirmMatch).toHaveBeenCalledExactlyOnceWith(ALL[1]!.id)
    expect(dialog()).toBeNull()
    expect(button(CONFIRM_2)!.attributes('aria-busy')).toBe('true')
    expect(button(CONFIRM_7)!.attributes('aria-busy')).toBeUndefined()
    for (const name of [CONFIRM_2, CONFIRM_7, DECLINE_2, RETIRE_1]) {
      expect(button(name)!.attributes('disabled')).toBeDefined()
    }
    expect(router.currentRoute.value.name).toBe('candidate.applications')

    answer.resolve(MATCH)
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(`/candidato/matches/${MATCH.id}`),
    )
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Hay Match')
    expect(messages()).toEqual([])
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['con un error del servidor', new ApiRequestError(500, 'INTERNAL', 'Falló.')],
  ])('%s avisa, deja el bloque como estaba y reintenta desde el botón', async (_name, error) => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(error)
    const { button, click, router } = await open()
    await click(CONFIRM_2)

    expect(messages()).toEqual([UNSENT])
    expect(toasts.value[0]!.kind).toBe('error')
    expect(document.activeElement).toBe(button(CONFIRM_2)!.element)
    expect(button(CONFIRM_2)!.attributes('aria-busy')).toBeUndefined()
    expect(button(DECLINE_2)!.attributes('disabled')).toBeUndefined()
    expect(getApplications).toHaveBeenCalledOnce()

    await click(CONFIRM_2)
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.match'))
  })

  it.each([
    ['falla', OFFLINE],
    ['ya cambió', TRANSITION],
  ])('si %s no le quita el foco a quien ya lo movió', async (_name, error) => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, wrapper } = await open()
    await click(CONFIRM_2)
    const entry = wrapper.get<HTMLElement>('nav a').element
    entry.focus()
    answer.reject(error)
    await flushPromises()
    expect(messages()).toHaveLength(1)
    expect(document.activeElement).toBe(entry)
  })

  it.each([
    ['ya no se puede', TRANSITION],
    ['ya no existe', NOT_FOUND],
  ])('si la API dice que %s, recarga la lista y avisa', async (_name, error) => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(error)
    const { click, row } = await open()
    vi.mocked(getApplications).mockResolvedValueOnce([application(2, 'WITHDRAWN')])
    await click(CONFIRM_2)

    expect(messages()).toEqual(['Tu postulación a «Cargo 2» ya había cambiado.'])
    expect(toasts.value[0]!.kind).toBe('error')
    expect(row('Cargo 2').text()).toContain('Te retiraste de Empresa 2')
    expect(focused()).toBe('Postulaciones')
  })

  it('si un intento anterior sí llegó, lo dice sin tono de error', async () => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(OFFLINE).mockRejectedValueOnce(TRANSITION)
    const { click, row, button } = await open()
    await click(CONFIRM_2)
    vi.mocked(getApplications).mockResolvedValueOnce([
      application(2, 'MATCH'),
      application(7, 'ACCEPTED'),
    ])
    await click(CONFIRM_2)

    expect(messages()).toEqual([UNSENT, ALREADY])
    expect(toasts.value[1]!.kind).toBe('success')
    expect(row('Cargo 2').text()).toContain('Hiciste Match con Empresa 2')
    // The others are available again.
    expect(button(CONFIRM_7)!.attributes('disabled')).toBeUndefined()
  })

  it('si no se puede abrir Hay Match, la lista dice que quedó confirmado', async () => {
    const { click, router, row } = await open()
    router.beforeResolve(() => {
      throw new Error('No se pudo descargar la pantalla')
    })
    router.onError(() => {})
    vi.mocked(getApplications).mockResolvedValueOnce([application(2, 'MATCH')])
    await click(CONFIRM_2)
    await vi.waitFor(() => expect(messages()).toEqual([ALREADY]))
    expect(row('Cargo 2').text()).toContain('Hiciste Match con Empresa 2')
  })

  const ENDS: [string, string][] = [
    ['resuelve', ALREADY],
    ['falla', UNKNOWN_MATCH],
    ['ya cambió', UNKNOWN_MATCH],
  ]

  it.each(ENDS)(
    'si sale de la pantalla y después %s, le avisa sin moverla',
    async (end, notice) => {
      const answer = deferred<MatchDetail>()
      vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
      const { click, router, titles } = await open()
      await click(CONFIRM_2)
      await router.push('/candidato/matches')
      await flushPromises()

      if (end === 'resuelve') answer.resolve(MATCH)
      else answer.reject(end === 'falla' ? OFFLINE : TRANSITION)
      await flushPromises()
      expect(titles()).toEqual(['Matches'])
      expect(messages()).toEqual([notice])
      expect(getMatch).not.toHaveBeenCalled()
      expect(getApplications).toHaveBeenCalledOnce()
    },
  )

  it('si reintenta tras un fallo, sale y ya no se puede, no dice que cambió', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockRejectedValueOnce(OFFLINE).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(CONFIRM_2)
    await click(CONFIRM_2)
    await router.push('/candidato/matches')
    // The first try had arrived.
    answer.reject(TRANSITION)
    await flushPromises()
    expect(messages()).toEqual([UNSENT, UNKNOWN_MATCH])
  })

  it('si entra otra cuenta mientras la lista se recarga, no le avisa', async () => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(TRANSITION)
    const { click, router } = await open()
    const reload = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(reload.promise)
    await click(CONFIRM_2)
    startNewSession()
    await router.push('/candidato/matches')
    reload.reject(OFFLINE)
    await flushPromises()
    expect(messages()).toEqual([])
  })

  it('si mientras tanto abrió otro Match, también se entera', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(CONFIRM_2)
    await router.push(`/candidato/matches/${matchDetail(3).id}`)
    answer.resolve(MATCH)
    await flushPromises()
    expect(messages()).toEqual([ALREADY])
  })

  it('si sale y entra otra cuenta, no le cuenta nada', async () => {
    for (const end of ['resuelve', 'falla']) {
      const answer = deferred<MatchDetail>()
      vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
      const { click, router, wrapper } = await open()
      await click(CONFIRM_2)
      await router.push('/candidato/matches')
      startNewSession()
      if (end === 'resuelve') answer.resolve(MATCH)
      else answer.reject(OFFLINE)
      await flushPromises()
      expect(messages()).toEqual([])
      wrapper.unmount()
    }
  })

  it.each<[string, ApiRequestError | null, ApplicationStatus, string, string]>([
    ['resuelve', null, 'MATCH', 'Hiciste Match con Empresa 2', ALREADY],
    ['se pierde la respuesta', OFFLINE, 'MATCH', 'Hiciste Match con Empresa 2', UNKNOWN_MATCH],
    ['no se guardó', OFFLINE, 'ACCEPTED', 'Le interesas a Empresa 2', UNKNOWN_MATCH],
  ])(
    'si sale, vuelve y después %s, la lista queda al día',
    async (_name, error, status, phrase, notice) => {
      const answer = deferred<MatchDetail>()
      vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
      const { click, router, row, button } = await open()
      await click(CONFIRM_2)
      await router.push('/candidato/matches')
      await router.push('/candidato/postulaciones')
      await flushPromises()
      expect(row('Cargo 2').text()).toContain('Le interesas a Empresa 2')
      for (const name of [CONFIRM_2, DECLINE_2]) {
        expect(button(name)!.attributes('disabled')).toBeDefined()
      }
      expect(button(CONFIRM_7)!.attributes('disabled')).toBeUndefined()

      vi.mocked(getApplications).mockResolvedValue([ALL[0]!, application(2, status)])
      if (error) answer.reject(error)
      else answer.resolve(MATCH)
      await flushPromises()
      expect(row('Cargo 2').text()).toContain(phrase)
      expect(button(CONFIRM_2)?.attributes('disabled')).toBeUndefined()
      expect(router.currentRoute.value.name).toBe('candidate.applications')
      expect(messages()).toEqual([notice])
    },
  )

  it('si el bloque con el foco cambia al ponerse al día, el foco pasa al título', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, router, button } = await open()
    await click(CONFIRM_2)
    await router.push('/candidato/matches')
    await router.push('/candidato/postulaciones')
    await flushPromises()
    button(CONFIRM_7)!.element.focus()
    vi.mocked(getApplications).mockResolvedValue([
      application(2, 'MATCH'),
      application(7, 'REJECTED'),
    ])
    answer.resolve(MATCH)
    await flushPromises()
    expect(focused()).toBe('Postulaciones')
  })

  it.each(ENDS)(
    'si %s mientras la otra pantalla todavía se descarga, le avisa al llegar',
    async (end, notice) => {
      const answer = deferred<MatchDetail>()
      vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
      const { click, router } = await open()
      await click(CONFIRM_2)
      const download = deferred<void>()
      router.beforeResolve(() => download.promise)
      const leaving = router.push('/candidato/matches')
      await flushPromises()

      if (end === 'resuelve') answer.resolve(MATCH)
      else answer.reject(end === 'falla' ? OFFLINE : TRANSITION)
      await flushPromises()
      expect(messages()).toEqual([])
      download.resolve()
      await leaving
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('candidate.matches')
      expect(messages()).toEqual([notice])
      expect(getMatch).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['resuelve', 'antes'],
    ['resuelve', 'después'],
    ['falla', 'antes'],
    ['falla', 'después'],
  ])('si %s %s de que falle la descarga de la otra pantalla, no se pierde', async (end, order) => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(CONFIRM_2)
    const download = deferred<void>()
    const stop = router.beforeResolve(() => download.promise)
    router.onError(() => {})
    const leaving = router.push('/candidato/matches').catch(() => {})
    await flushPromises()
    const respond = () => (end === 'falla' ? answer.reject(OFFLINE) : answer.resolve(MATCH))
    const failDownload = async () => {
      download.reject(new Error('No se pudo descargar la pantalla'))
      await leaving
      stop()
    }

    if (order === 'antes') respond()
    else await failDownload()
    await flushPromises()
    if (order === 'antes') await failDownload()
    else respond()

    if (end === 'falla') await vi.waitFor(() => expect(messages()).toEqual([UNSENT]))
    else await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.match'))
  })

  it.each(['resuelve', 'falla'])(
    'si ya iba a otra pantalla al confirmar y %s cuando llegó, se queda en ella',
    async (end) => {
      const answer = deferred<MatchDetail>()
      vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
      const { click, router } = await open()
      const download = deferred<void>()
      router.beforeResolve(() => download.promise)
      const leaving = router.push('/candidato/matches')
      await flushPromises()
      await click(CONFIRM_2)
      download.resolve()
      await leaving
      await flushPromises()

      if (end === 'resuelve') answer.resolve(MATCH)
      else answer.reject(OFFLINE)
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('candidate.matches')
      expect(messages()).toEqual([end === 'resuelve' ? ALREADY : UNKNOWN_MATCH])
      expect(getMatch).not.toHaveBeenCalled()
    },
  )

  it('si se va a otra pantalla mientras se abre Hay Match, se queda en la que eligió y lo sabe', async () => {
    const { click, router } = await open()
    const download = deferred<void>()
    router.beforeResolve((to) => (to.name === 'candidate.match' ? download.promise : undefined))
    router.onError(() => {})
    await click(CONFIRM_2)
    await router.push('/candidato/matches')
    download.reject(new Error('No se pudo descargar la pantalla'))
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('candidate.matches')
    expect(messages()).toEqual([ALREADY])
    expect(getApplications).toHaveBeenCalledOnce()
  })

  it('si no se puede abrir Hay Match ni recargar la lista, dice que quedó confirmado', async () => {
    const { click, router, main } = await open()
    router.beforeResolve(() => {
      throw new Error('No se pudo descargar la pantalla')
    })
    router.onError(() => {})
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    await click(CONFIRM_2)
    await vi.waitFor(() => expect(messages()).toEqual([ALREADY]))
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)
  })

  it('si ya no se puede y la lista no recarga, no inventa qué pasó', async () => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(TRANSITION)
    const { click, main } = await open()
    vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
    await click(CONFIRM_2)
    expect(messages()).toEqual([])
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)
  })

  it('si se arrepiente de salir, el resultado llega igual', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(CONFIRM_2)
    const download = deferred<void>()
    router.beforeResolve((to) => (to.name === 'candidate.matches' ? download.promise : undefined))
    const leaving = router.push('/candidato/matches')
    await flushPromises()
    await router.push('/candidato/postulaciones')
    download.resolve()
    await leaving
    answer.reject(OFFLINE)
    await vi.waitFor(() => expect(messages()).toEqual([UNSENT]))
  })

  it('si cambia de destino, espera al último antes de decidir', async () => {
    const answer = deferred<MatchDetail>()
    vi.mocked(confirmMatch).mockReturnValueOnce(answer.promise)
    const { click, router } = await open()
    await click(CONFIRM_2)
    const downloads = { matches: deferred<void>(), pending: deferred<void>() }
    router.beforeResolve((to) =>
      to.name === 'candidate.matches' ? downloads.matches.promise : downloads.pending.promise,
    )
    const first = router.push('/candidato/matches')
    await flushPromises()
    const second = router.push('/candidato/por-completar')
    await flushPromises()
    answer.reject(OFFLINE)
    downloads.matches.resolve()
    await first
    await flushPromises()
    expect(messages()).toEqual([])
    downloads.pending.resolve()
    await second
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('candidate.pending')
    expect(messages()).toEqual([UNKNOWN_MATCH])
  })

  it('si sale mientras la lista se recarga, le avisa en la otra pantalla', async () => {
    vi.mocked(confirmMatch).mockRejectedValueOnce(TRANSITION)
    const { click, router } = await open()
    const reload = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(reload.promise)
    await click(CONFIRM_2)
    await router.push('/candidato/matches')
    reload.resolve([application(2, 'WITHDRAWN')])
    await flushPromises()
    expect(messages()).toEqual([UNKNOWN_MATCH])
  })
})
