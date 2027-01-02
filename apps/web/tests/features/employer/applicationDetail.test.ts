import { APPLICATION_STATUSES, type ApplicationForEmployer } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFile } from '../../../src/api/candidate/files'
import {
  getApplicants,
  getApplication,
  reviewApplication,
} from '../../../src/api/employer/applications'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { wordWidth } from '../../../src/components/swipe/titleSize'
import { getJobs } from '../../../src/api/employer/jobs'
import { getMatches } from '../../../src/api/employer/matches'
import { useToast } from '../../../src/composables/useToast'
import { isNative } from '../../../src/native/platform'
import { shareFile } from '../../../src/native/shareFile'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/candidate/files')
vi.mock('../../../src/api/employer/jobs')
vi.mock('../../../src/api/employer/matches')
vi.mock('../../../src/api/employer/applications')
vi.mock('../../../src/native/platform')
vi.mock('../../../src/native/shareFile')

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
const ALREADY = new ApiRequestError(409, 'ALREADY_REVIEWED', 'Ya fue evaluada.')
type Deferred = ReturnType<typeof deferred<ApplicationForEmployer>>
const [MAIRA, TEO] = SAMPLE_APPLICANTS as [ApplicationForEmployer, ApplicationForEmployer]
const pathOf = (id: string) => `/empresa/postulaciones/${id}`

// Stands in for performance.now: a click right after the person shows up does not count.
let now = 0

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ kind, message }) => [kind, message])

async function open(application: ApplicationForEmployer = MAIRA) {
  vi.mocked(getApplication).mockResolvedValue(application)
  return visit(application.id)
}

async function visit(id: string) {
  const { wrapper, router } = await mountEmployer(pathOf(id))
  // Long enough to see who it is.
  now += 1000
  const main = wrapper.get('main')
  const button = (text: string) => main.findAll('button').find((item) => item.text() === text)
  const click = async (text: string) => {
    await button(text)!.trigger('click')
    await flushPromises()
  }
  const headings = () => main.findAll('h2').map((h) => h.text())
  return { wrapper, router, main, button, click, headings }
}

beforeEach(() => {
  vi.resetAllMocks()
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.mocked(getApplicants).mockResolvedValue({ items: [], nextCursor: null })
  // Some tests leave this screen for Matches.
  vi.mocked(getJobs).mockResolvedValue([])
  vi.mocked(getMatches).mockResolvedValue({ items: [], nextCursor: null })
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('detalle de postulación', () => {
  it('avisa que carga y después muestra a la persona, sin aviso de ejemplo', async () => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(getApplication).mockReturnValueOnce(answer.promise)

    const { main } = await visit(MAIRA.id)
    expect(main.get('h1').text()).toBe('Postulación')
    expect(main.get('[role="status"]').text()).toBe('Cargando la postulación')

    answer.resolve(MAIRA)
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.find('[role="note"]').exists()).toBe(false)
    expect(main.findAll('h1').map((h) => h.text())).toEqual(['Maira Solbrisa'])
    expect(vi.mocked(getApplication).mock.calls[0]![0]).toBe(MAIRA.id)
  })

  it.each([
    ['en el título, pasa al nombre', 'h1'],
    ['en otra parte, no lo mueve', 'nav a'],
  ])('si al cargar el foco está %s', async (_case, selector) => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(getApplication).mockReturnValueOnce(answer.promise)
    const { wrapper, main } = await visit(MAIRA.id)
    const focused = wrapper.get<HTMLElement>(selector).element
    focused.focus()

    answer.resolve(MAIRA)
    await flushPromises()

    expect(document.activeElement).toBe(selector === 'h1' ? main.get('h1').element : focused)
  })

  it('muestra perfil, respuestas y carta, con el enlace a los postulantes', async () => {
    const { main } = await open()

    const text = main.text()
    const { candidate, jobOffer, coverLetter, answers } = MAIRA
    for (const expected of [
      `Postuló a ${jobOffer.title} el`,
      'Ciudad Arcilla, Valle Norte, Costa Lumbre',
      coverLetter!,
      candidate.bio!,
      `Maneja ${candidate.skills.join(', ')}.`,
      'Área de interés: Tecnología',
      candidate.experiences[0]!.position,
      'mar 2024 – actualidad',
      candidate.educations[0]!.degree,
      ...answers.map(({ questionText }) => questionText),
    ]) {
      expect(text).toContain(expected)
    }
    expect(text).not.toContain('No agregó una presentación.')
    expect(main.findAll('dd').map((dd) => dd.text())).toEqual(['Sí', 'Sí', 'Sí'])
    expect(main.get('a').attributes('href')).toBe(`/empresa/ofertas/${jobOffer.id}/postulantes`)
  })

  it('de alguien con quien hizo Match, el enlace vuelve a Matches', async () => {
    const { main } = await open({ ...MAIRA, status: 'MATCH' })

    expect(main.get('a').text()).toBe('Volver a Matches')
    expect(main.get('a').attributes('href')).toBe('/empresa/matches')
  })

  it.each([
    ['la sigue esperando', 'ACCEPTED', 'Volver a la lista', '/empresa/matches/por-confirmar'],
    ['se retiró entretanto', 'WITHDRAWN', 'Volver a la lista', '/empresa/matches/por-confirmar'],
    ['ya confirmó', 'MATCH', 'Volver a Matches', '/empresa/matches'],
  ] as const)(
    'si vino de "Por confirmar" y la persona %s, sabe volver',
    async (_case, status, text, href) => {
      vi.mocked(getApplication).mockResolvedValue({ ...MAIRA, status })
      const { main } = await visit(`${MAIRA.id}?desde=por-confirmar`)

      expect(main.get('a').text()).toBe(text)
      expect(main.get('a').attributes('href')).toBe(href)
    },
  )

  it.each([
    ['con la oferta que venía elegida en Matches', MAIRA.jobOffer.id, true],
    ['sin una oferta que no es la de la postulación', 'cualquiera', false],
  ])('vuelve a Matches %s', async (_case, offer, isKept) => {
    vi.mocked(getApplication).mockResolvedValue({ ...MAIRA, status: 'MATCH' })
    const { main } = await visit(`${MAIRA.id}?oferta=${offer}`)

    const query = isKept ? `?oferta=${offer}` : ''
    expect(main.get('a').attributes('href')).toBe(`/empresa/matches${query}`)
  })

  it('una experiencia que aún no empieza dice «desde», no «actualidad»', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-02T15:00:00Z'), toFake: ['Date'] })
    const [experience] = MAIRA.candidate.experiences
    const experiences = [{ ...experience!, startDate: '2028-03-01', endDate: null }]
    const { main } = await open({ ...MAIRA, candidate: { ...MAIRA.candidate, experiences } })

    expect(main.text()).toContain(', desde mar 2028')
    expect(main.text()).not.toContain('mar 2028 – actualidad')
  })

  it('sin preguntas no muestra "Lo que respondió"', async () => {
    const { headings } = await open({ ...MAIRA, answers: [] })

    expect(headings()).toEqual(['Su carta', 'Su perfil', 'Experiencia', 'Formación'])
  })

  it('sin presentación, habilidades ni área, "Su perfil" lo dice', async () => {
    const candidate = { ...MAIRA.candidate, bio: null, skills: [], areaOfInterest: null }
    const { main } = await open({ ...MAIRA, candidate })

    expect(main.text()).toContain('No agregó una presentación.')
  })

  it('respeta los saltos de línea de lo que escribió la persona', async () => {
    const { main } = await open()

    const { candidate, coverLetter } = MAIRA
    for (const written of [coverLetter, candidate.bio, candidate.experiences[0]!.description]) {
      const paragraph = main.findAll('p').find((p) => p.text() === written)!
      expect(paragraph.classes()).toContain('whitespace-pre-line')
    }
  })

  it('mide la palabra más larga del nombre para no cortarla', async () => {
    const lastName = 'Etcheverrigaray'
    const { main } = await open({ ...MAIRA, candidate: { ...MAIRA.candidate, lastName } })

    // jsdom rewrites the calc, so the expected size goes through it too.
    const expected = document.createElement('h1')
    expected.style.fontSize = `max(16px, min(2.625rem, (100cqw - 3rem) / ${wordWidth(`Maira ${lastName}`)}))`
    expect(main.get<HTMLElement>('h1').element.style.fontSize).toBe(expected.style.fontSize)
    expect(expected.style.fontSize).not.toBe('')
  })

  it.each([
    ['ACCEPTED', 'Falta que Maira Solbrisa confirme'],
    ['MATCH', 'Hiciste Match con Maira Solbrisa'],
    ['REJECTED', 'Rechazaste esta postulación'],
    ['WITHDRAWN', 'Maira Solbrisa se retiró'],
  ] as const)('con estado %s ya no se decide: dice en qué va', async (status, phrase) => {
    const { main, button } = await open({ ...MAIRA, status })

    expect(main.text()).toContain(phrase)
    expect(button('Rechazar')).toBeUndefined()
    expect(button('Aceptar')).toBeUndefined()
  })

  it.each(APPLICATION_STATUSES)(
    'con estado %s ofrece el CV solo si D-008 lo permite',
    async (status) => {
      const { button } = await open({ ...MAIRA, status })

      const visible = status !== 'REJECTED' && status !== 'WITHDRAWN'
      expect(button('Ver su CV') !== undefined).toBe(visible)
    },
  )

  it('una que no existe lo dice y lleva de vuelta', async () => {
    vi.mocked(getApplication).mockRejectedValue(NOT_FOUND)

    const { main } = await visit(MAIRA.id)

    expect(main.get('h2').text()).toBe('No encontramos esta postulación')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('a').attributes('href')).toBe('/empresa')
  })

  it('si falla la carga deja reintentar, sin perder el foco', async () => {
    vi.mocked(getApplication).mockRejectedValueOnce(OFFLINE).mockResolvedValueOnce(MAIRA)
    const { main, click } = await visit(MAIRA.id)

    const alert = main.get('[role="alert"]')
    expect(alert.text()).toContain('No pudimos cargar la postulación')
    expect(alert.text()).toContain(OFFLINE.message)

    await click('Reintentar')
    expect(main.get('h1').text()).toBe('Maira Solbrisa')
    expect(main.element.contains(document.activeElement)).toBe(true)
  })

  it('al cambiar de postulación vuelve a cargar y descarta la respuesta atrasada', async () => {
    const late = deferred<ApplicationForEmployer>()
    vi.mocked(getApplication).mockReturnValueOnce(late.promise).mockResolvedValueOnce(TEO)
    const { main, router } = await visit(MAIRA.id)
    const signal = vi.mocked(getApplication).mock.calls[0]![1]!

    await router.push(pathOf(TEO.id))
    await flushPromises()
    expect(signal.aborted).toBe(true)
    late.resolve(MAIRA)
    await flushPromises()

    expect(main.get('h1').text()).toBe('Teo Marlunar')
  })
})

describe('decidir en el detalle', () => {
  const reviewed = (status: 'ACCEPTED' | 'REJECTED'): ApplicationForEmployer => ({
    ...MAIRA,
    status,
    decidedAt: '2026-12-28T12:30:00.000Z',
  })

  // A browser takes the focus away from a button that gets disabled.
  const loseFocus = () => (document.activeElement as HTMLElement).blur()

  async function press(text: string) {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const screen = await open()
    const pressed = screen.button(text)!
    ;(pressed.element as HTMLElement).focus()
    await screen.click(text)
    return { ...screen, pressed, answer }
  }

  it.each([
    ['Aceptar', 'ACCEPT', 'ACCEPTED', 'Aceptaste a', 'Falta que Maira Solbrisa confirme'],
    ['Rechazar', 'REJECT', 'REJECTED', 'Rechazaste a', 'Rechazaste esta postulación'],
  ] as const)(
    '%s guarda, muestra el estado nuevo y deja el foco en el nombre',
    async (text, decision, status, notice, phrase) => {
      const { main, button, answer } = await press(text)
      expect(reviewApplication).toHaveBeenCalledExactlyOnceWith(MAIRA.id, decision)
      loseFocus()

      answer.resolve(reviewed(status))
      await flushPromises()

      expect(main.text()).toContain(phrase)
      expect(button('Aceptar')).toBeUndefined()
      expect(button('Rechazar')).toBeUndefined()
      expect(button('Ver su CV') !== undefined).toBe(status === 'ACCEPTED')
      expect(messages()).toEqual([['success', `${notice} Maira Solbrisa.`]])
      expect(document.activeElement).toBe(main.get('h1').element)
      expect(main.get('h1').attributes('tabindex')).toBe('-1')
      expect(main.get('h1').classes()).not.toContain('focus:outline-none')
    },
  )

  it.each([
    ['Aceptar', 'Rechazar'],
    ['Rechazar', 'Aceptar'],
  ])('mientras guarda, %s carga y %s no se puede tocar', async (text, other) => {
    const { button, pressed } = await press(text)

    expect(pressed.attributes('aria-busy')).toBe('true')
    expect(button(other)!.attributes('disabled')).toBeDefined()
    expect(button(other)!.attributes('aria-busy')).toBeUndefined()
    await pressed.trigger('click')
    await button(other)!.trigger('click')
    expect(reviewApplication).toHaveBeenCalledOnce()
  })

  it('si falla, los botones siguen y el foco vuelve al que se tocó', async () => {
    const { button, pressed, answer } = await press('Rechazar')
    loseFocus()

    answer.reject(OFFLINE)
    await flushPromises()

    expect(pressed.attributes('disabled')).toBeUndefined()
    expect(button('Aceptar')!.attributes('disabled')).toBeUndefined()
    expect(document.activeElement).toBe(pressed.element)
    expect(messages()).toEqual([
      ['error', 'No sabemos si se guardó tu decisión sobre Maira Solbrisa. Inténtalo de nuevo.'],
    ])
  })

  it.each([
    ['se guarda', (answer: Deferred) => answer.resolve(reviewed('ACCEPTED'))],
    ['falla', (answer: Deferred) => answer.reject(OFFLINE)],
  ])('si %s no le quita el foco a quien ya lo movió', async (_name, settle) => {
    const { main, answer } = await press('Aceptar')
    const link = main.get<HTMLElement>('a').element
    link.focus()

    settle(answer)
    await flushPromises()

    expect(document.activeElement).toBe(link)
  })

  it.each([
    ['ALREADY_REVIEWED', 'Ya habías respondido a Maira Solbrisa.', 'REJECTED'],
    ['INVALID_TRANSITION', 'Maira Solbrisa retiró su postulación.', 'WITHDRAWN'],
  ] as const)('con %s avisa y vuelve a cargar', async (code, notice, status) => {
    const { main, button, answer } = await press('Aceptar')
    vi.mocked(getApplication).mockResolvedValue({ ...MAIRA, status })
    loseFocus()

    answer.reject(new ApiRequestError(409, code, 'mensaje de la API'))
    await flushPromises()

    expect(messages()).toEqual([['info', notice]])
    expect(getApplication).toHaveBeenCalledTimes(2)
    expect(button('Aceptar')).toBeUndefined()
    expect(main.element.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it.each([
    [
      'guardada',
      (answer: Deferred) => answer.resolve(reviewed('ACCEPTED')),
      'success',
      'Aceptaste a',
    ],
    ['fallida', (answer: Deferred) => answer.reject(ALREADY), 'info', 'Ya habías respondido a'],
  ])(
    'una respuesta %s que llega después de cambiar de postulación no la pisa',
    async (_name, settle, kind, notice) => {
      const { main, router, button, answer } = await press('Aceptar')
      vi.mocked(getApplication).mockResolvedValue(TEO)
      await router.push(pathOf(TEO.id))
      await flushPromises()
      expect(button('Aceptar')!.attributes('disabled')).toBeUndefined()
      expect(button('Rechazar')!.attributes('disabled')).toBeUndefined()

      settle(answer)
      await flushPromises()

      expect(main.get('h1').text()).toBe('Teo Marlunar')
      expect(button('Aceptar')).toBeDefined()
      expect(getApplication).toHaveBeenCalledTimes(2)
      expect(messages()).toEqual([[kind, `${notice} Maira Solbrisa.`]])
    },
  )

  it('si falla mientras se mira otra, al volver los botones se pueden usar', async () => {
    const { router, button, answer } = await press('Aceptar')
    vi.mocked(getApplication).mockResolvedValueOnce(TEO)
    await router.push(pathOf(TEO.id))
    await flushPromises()
    answer.reject(OFFLINE)
    await flushPromises()

    await router.push(pathOf(MAIRA.id))
    await flushPromises()

    for (const text of ['Aceptar', 'Rechazar']) {
      expect(button(text)!.attributes('disabled')).toBeUndefined()
      expect(button(text)!.attributes('aria-busy')).toBeUndefined()
    }
  })

  it('si se guarda mientras se mira otra, no le mueve el foco', async () => {
    const { main, router, answer } = await press('Aceptar')
    vi.mocked(getApplication).mockResolvedValueOnce(TEO)
    await router.push(pathOf(TEO.id))
    await flushPromises()
    loseFocus()

    answer.resolve(reviewed('ACCEPTED'))
    await flushPromises()

    expect(main.get('h1').text()).toBe('Teo Marlunar')
    expect(document.activeElement).toBe(document.body)
  })

  it('al volver a la misma, una carga atrasada no deshace la decisión guardada', async () => {
    const { main, router, button, answer } = await press('Aceptar')
    const stale = deferred<ApplicationForEmployer>()
    vi.mocked(getApplication).mockResolvedValueOnce(TEO).mockReturnValueOnce(stale.promise)
    await router.push(pathOf(TEO.id))
    await router.push(pathOf(MAIRA.id))
    await flushPromises()

    answer.resolve(reviewed('ACCEPTED'))
    await flushPromises()
    stale.resolve(MAIRA)
    await flushPromises()

    expect(main.text()).toContain('Falta que Maira Solbrisa confirme')
    expect(button('Aceptar')).toBeUndefined()
  })

  it('si la persona ya salió, el aviso aparece y no se vuelve a cargar', async () => {
    const { router, answer } = await press('Aceptar')
    await router.push('/empresa/matches')

    answer.reject(ALREADY)
    await flushPromises()

    expect(messages()).toEqual([['info', 'Ya habías respondido a Maira Solbrisa.']])
    expect(getApplication).toHaveBeenCalledOnce()
  })

  it('si la persona ya salió, el aviso no le pide intentarlo de nuevo', async () => {
    const { router, answer } = await press('Aceptar')
    await router.push('/empresa/matches')

    answer.reject(OFFLINE)
    await flushPromises()

    expect(messages()).toEqual([
      ['error', 'No sabemos si se guardó tu decisión sobre Maira Solbrisa.'],
    ])
  })
})

describe('si entretanto entra otra cuenta', () => {
  it.each(['se guarda', 'falla'])('una decisión que %s no avisa ahí', async (end) => {
    const answer = deferred<ApplicationForEmployer>()
    vi.mocked(reviewApplication).mockReturnValueOnce(answer.promise)
    const { router, click } = await open()
    await click('Aceptar')

    await router.push('/empresa/matches')
    startNewSession()
    if (end === 'se guarda') answer.resolve({ ...MAIRA, status: 'ACCEPTED' })
    else answer.reject(OFFLINE)
    await flushPromises()

    expect(messages()).toEqual([])
  })
})

describe('CV del postulante', () => {
  const downloads: [string, string][] = []
  let tab: { closed: boolean; opener: Window | null }
  let openTab: ReturnType<typeof vi.fn<typeof window.open>>

  beforeEach(() => {
    downloads.length = 0
    tab = { closed: false, opener: window }
    openTab = vi.fn<typeof window.open>(() => tab as Window)
    vi.spyOn(window, 'open').mockImplementation(openTab)
    URL.createObjectURL = vi.fn(() => 'blob:cv')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      // The router handles clicks on its own links: only downloads count.
      if (this.download) downloads.push([this.getAttribute('href')!, this.download])
    })
    vi.mocked(fetchFile).mockResolvedValue(new Blob(['<p>hola</p>'], { type: 'text/html' }))
  })

  it('se abre en otra pestaña, siempre como PDF y sin acceso a la nuestra', async () => {
    const { click } = await open()

    await click('Ver su CV')

    expect(vi.mocked(fetchFile).mock.calls[0]![0]).toBe(MAIRA.resumeFileId)
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]![0] as Blob
    expect(blob.type).toBe('application/pdf')
    expect(openTab).toHaveBeenCalledExactlyOnceWith('blob:cv', '_blank')
    expect(tab.opener).toBeNull()
    expect(downloads).toEqual([])
  })

  it('la URL sirve mientras la pestaña siga abierta, y se libera al cerrarla', async () => {
    const { click } = await open()
    vi.useFakeTimers()
    await click('Ver su CV')

    vi.advanceTimersByTime(10 * 60_000)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    tab.closed = true
    vi.advanceTimersByTime(5_000)
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:cv')
  })

  it('si el navegador bloquea la pestaña, se descarga con el nombre de la persona', async () => {
    openTab.mockReturnValue(null)
    const { click } = await open()
    vi.useFakeTimers()

    await click('Ver su CV')

    expect(downloads).toEqual([['blob:cv', 'CV de Maira Solbrisa.pdf']])
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(60_000)
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:cv')
  })

  it('mientras llega el botón carga y no lo pide dos veces; después recupera el foco, sin mover la página', async () => {
    const file = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(file.promise)
    const { button, click } = await open()
    const view = button('Ver su CV')!
    const focus = vi.spyOn(view.element, 'focus')

    await click('Ver su CV')
    expect(view.attributes('aria-busy')).toBe('true')
    await view.trigger('click')
    expect(fetchFile).toHaveBeenCalledOnce()

    // A browser takes the focus away from a button that gets disabled.
    ;(document.activeElement as HTMLElement | null)?.blur()
    file.resolve(new Blob(['%PDF']))
    await flushPromises()
    expect(view.attributes('aria-busy')).toBeUndefined()
    expect(document.activeElement).toBe(view.element)
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })
  })

  it('si falla, un aviso dice por qué y se puede volver a pedir', async () => {
    vi.mocked(fetchFile).mockRejectedValueOnce(OFFLINE)
    const { click } = await open()

    await click('Ver su CV')
    expect(messages()).toEqual([['error', `No pudimos abrir su CV. ${OFFLINE.message}`]])
    expect(openTab).not.toHaveBeenCalled()

    await click('Ver su CV')
    expect(openTab).toHaveBeenCalledOnce()
  })

  it.each([
    ['salió de la pantalla', '/empresa/matches'],
    ['pasó a otra postulación', pathOf(TEO.id)],
  ])('si la persona ya %s, no se abre nada', async (_name, path) => {
    const file = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(file.promise)
    const { router, click } = await open()
    await click('Ver su CV')
    const signal = vi.mocked(fetchFile).mock.calls[0]![1]!

    vi.mocked(getApplication).mockResolvedValue(TEO)
    await router.push(path)
    await flushPromises()
    expect(signal.aborted).toBe(true)

    file.resolve(new Blob(['%PDF']))
    await flushPromises()
    expect(openTab).not.toHaveBeenCalled()
    expect(downloads).toEqual([])
    expect(messages()).toEqual([])
  })
})

describe('CV del postulante en la app', () => {
  const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

  beforeEach(() => {
    vi.mocked(isNative).mockReturnValue(true)
    vi.mocked(fetchFile).mockResolvedValue(pdf)
    vi.spyOn(window, 'open')
    URL.createObjectURL = vi.fn(() => 'blob:cv')
  })

  it('abre el menú de compartir con el nombre de la persona, porque el WebView no abre enlaces blob:', async () => {
    const { click } = await open()

    await click('Ver su CV')

    await vi.waitFor(() =>
      expect(shareFile).toHaveBeenCalledExactlyOnceWith(pdf, 'CV de Maira Solbrisa.pdf'),
    )
    expect(window.open).not.toHaveBeenCalled()
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(messages()).toEqual([])
  })

  it('el botón sigue cargando mientras el teléfono prepara el archivo', async () => {
    const sharing = deferred<void>()
    vi.mocked(shareFile).mockReturnValue(sharing.promise)
    const { button, click } = await open()
    const view = button('Ver su CV')!

    await click('Ver su CV')
    await vi.waitFor(() => expect(shareFile).toHaveBeenCalled())
    expect(view.attributes('aria-busy')).toBe('true')

    sharing.resolve()
    await flushPromises()
    expect(view.attributes('aria-busy')).toBeUndefined()
  })

  it('si el teléfono no puede abrirlo, el aviso es el mismo', async () => {
    vi.mocked(shareFile).mockRejectedValue(new Error('sin espacio'))
    const { click } = await open()

    await click('Ver su CV')

    await vi.waitFor(() => expect(messages()).toHaveLength(1))
    expect(messages()[0]![0]).toBe('error')
    expect(messages()[0]![1]).toMatch(/^No pudimos abrir su CV\./)
  })

  it.each([
    ['salió de la pantalla', '/empresa/matches'],
    ['pasó a otra postulación', pathOf(TEO.id)],
  ])('si la persona ya %s, no se abre nada', async (_name, path) => {
    const file = deferred<Blob>()
    vi.mocked(fetchFile).mockReturnValue(file.promise)
    const { router, click } = await open()
    await click('Ver su CV')

    vi.mocked(getApplication).mockResolvedValue(TEO)
    await router.push(path)
    file.resolve(pdf)
    await flushPromises()

    expect(shareFile).not.toHaveBeenCalled()
    expect(messages()).toEqual([])
  })
})

describe('el segundo clic de un doble clic', () => {
  it.each([
    ['Ver detalle', () => visit(MAIRA.id)],
    [
      'Reintentar',
      async () => {
        vi.mocked(getApplication).mockRejectedValueOnce(OFFLINE)
        const screen = await visit(MAIRA.id)
        await screen.click('Reintentar')
        now += 1000
        return screen
      },
    ],
  ])('en «%s» no decide sobre la persona que recién aparece', async (_link, enter) => {
    vi.mocked(getApplication).mockResolvedValue(MAIRA)
    vi.mocked(reviewApplication).mockResolvedValue({ ...MAIRA, status: 'ACCEPTED' })
    const { click } = await enter()
    const shownAt = now - 1000

    now = shownAt + 200
    await click('Aceptar')
    expect(reviewApplication).not.toHaveBeenCalled()

    now = shownAt + 700
    await click('Aceptar')
    expect(reviewApplication).toHaveBeenCalledExactlyOnceWith(MAIRA.id, 'ACCEPT')
  })
})
