import { APPLICATION_STATUSES, type ApplicationForEmployer } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFile } from '../../../src/api/candidate/files'
import { getApplicants, getApplication } from '../../../src/api/employer/applications'
import { ApiRequestError } from '../../../src/api/client'
import { wordWidth } from '../../../src/components/swipe/titleSize'
import { useToast } from '../../../src/composables/useToast'
import { deferred } from '../../deferred'
import { mountEmployer } from './mountEmployer'
import { SAMPLE_APPLICANTS } from './sampleApplicants'

vi.mock('../../../src/api/candidate/files')
vi.mock('../../../src/api/employer/applications')

const OFFLINE = new ApiRequestError(0, 'INTERNAL', 'No pudimos conectar con el servidor.')
const NOT_FOUND = new ApiRequestError(404, 'NOT_FOUND', 'No encontramos lo que buscas.')
const [MAIRA, TEO] = SAMPLE_APPLICANTS as [ApplicationForEmployer, ApplicationForEmployer]
const pathOf = (id: string) => `/empresa/postulaciones/${id}`

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)

async function open(application: ApplicationForEmployer = MAIRA) {
  vi.mocked(getApplication).mockResolvedValue(application)
  return visit(application.id)
}

async function visit(id: string) {
  const { wrapper, router } = await mountEmployer(pathOf(id))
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
  vi.mocked(getApplicants).mockResolvedValue({ items: [], nextCursor: null })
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

  it.each(['Rechazar', 'Aceptar'])('%s todavía avisa que llega después', async (action) => {
    const { click } = await open()

    await click(action)

    expect(messages()).toEqual(['Disponible pronto'])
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
    expect(messages()).toEqual([`No pudimos abrir su CV. ${OFFLINE.message}`])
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
