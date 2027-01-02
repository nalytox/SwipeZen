import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import type { ApplicationForCandidate, ErrorCode, JobOfferPublic } from '@swipzen/shared/common'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply, getApplications } from '../../../src/api/candidate/applications'
import { getFeed, getOffer, getPending, swipeOffer } from '../../../src/api/candidate/feed'
import { getOwnProfile, getResumes } from '../../../src/api/candidate/profile'
import { ApiRequestError, startNewSession } from '../../../src/api/client'
import { useToast } from '../../../src/composables/useToast'
import { useAuthStore } from '../../../src/stores/auth'
import { deferred } from '../../deferred'
import {
  ALREADY_SWIPED,
  JOB_NOT_OPEN,
  mountExplore,
  NOT_FOUND,
  offerCard,
  OFFLINE,
  page,
  publicOffer,
  stubScreen,
} from './mountExplore'
import { PROFILE } from './mountProfile'

vi.mock('../../../src/api/candidate/applications')
vi.mock('../../../src/api/candidate/feed')
vi.mock('../../../src/api/candidate/matches')
vi.mock('../../../src/api/candidate/profile')

const TRAVEL = '11111111-aaaa-4aaa-8aaa-111111111111'
const PORTFOLIO = '22222222-aaaa-4aaa-8aaa-222222222222'
const SHIFTS = '33333333-aaaa-4aaa-8aaa-333333333333'
const QUESTIONS = [
  { id: PORTFOLIO, text: '¿Tienes portafolio?', position: 2, isRequired: false },
  { id: TRAVEL, text: '¿Puedes viajar?', position: 1, isRequired: true },
  { id: SHIFTS, text: '¿Puedes hacer turnos?', position: 3, isRequired: true },
]
const OFFER = publicOffer(1, { questions: QUESTIONS })
const pathOf = (offer: JobOfferPublic) => `/candidato/ofertas/${offer.id}/postular`
const PATH = pathOf(OFFER)
const RESUME: Resume = {
  id: '88888888-8888-4888-8888-888888888888',
  fileId: '99999999-9999-4999-8999-999999999999',
  originalName: 'cv-rocio.pdf',
  size: 48213,
  isCurrent: true,
  createdAt: '2026-12-20T15:30:00.000Z',
}
const APPLICATION: ApplicationForCandidate = {
  id: '5d19b1f7-12c5-4533-83cf-9508df22dec9',
  status: 'PENDING',
  submittedAt: '2026-12-27T12:00:00.000Z',
  decidedAt: null,
  jobOffer: offerCard(1),
}
const failure = (status: number, code: ErrorCode, message = 'Mensaje de la API.') =>
  new ApiRequestError(status, code, message)

const { toasts, dismiss } = useToast()
const messages = () => toasts.value.map(({ message }) => message)
const focused = () => document.activeElement?.textContent?.trim()
const STORAGE_KEY = 'swipzen.applyDrafts'
const draftKeys = () =>
  Object.keys(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{"drafts":{}}').drafts)

// The first download of a screen may take longer than what a test waits for it.
beforeAll(async () => {
  await Promise.all([
    import('../../../src/features/candidate/applications/ApplicationsView.vue'),
    import('../../../src/features/candidate/deck/DeckView.vue'),
    import('../../../src/features/candidate/pending/PendingView.vue'),
    import('../../../src/features/candidate/profile/ProfileView.vue'),
  ])
}, 60_000)

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  stubScreen()
  vi.mocked(getOffer).mockResolvedValue(OFFER)
  vi.mocked(getOwnProfile).mockResolvedValue(PROFILE)
  vi.mocked(getResumes).mockResolvedValue([
    {
      ...RESUME,
      id: '77777777-7777-4777-8777-777777777777',
      originalName: 'viejo.pdf',
      isCurrent: false,
    },
    RESUME,
  ])
  vi.mocked(getFeed).mockResolvedValue(page([]))
  vi.mocked(getPending).mockResolvedValue([])
  vi.mocked(getApplications).mockResolvedValue([])
  vi.mocked(apply).mockResolvedValue(APPLICATION)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  for (const { id } of [...toasts.value]) dismiss(id)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function open(path = PATH, options?: Parameters<typeof mountExplore>[1]) {
  const screen = await mountExplore(path, options)
  const { main } = screen
  const submit = async () => {
    await main.get('form').trigger('submit')
    await flushPromises()
  }
  const answer = async (question: string, value: 'Sí' | 'No') => {
    const group = main.findAll('fieldset').find((item) => item.get('legend').text() === question)
    if (!group) throw new Error(`No está la pregunta «${question}»`)
    const label = group.findAll('label').find((item) => item.text() === value)!
    await label.get('input').setValue(true)
  }
  return {
    ...screen,
    submit,
    answer,
    checked: () =>
      main
        .findAll<HTMLInputElement>('fieldset input')
        .filter(({ element }) => element.checked)
        .map(({ element }) => element.closest('label')!.textContent!.trim()),
    toLastStep: async () => {
      await answer('¿Puedes viajar?', 'Sí')
      await answer('¿Puedes hacer turnos?', 'No')
      for (let step = 1; step < 5; step++) await submit()
      expect(screen.titles()).toEqual(['Confirma tu postulación'])
    },
  }
}

// The next screen takes a while to download.
function holdDownload(router: Awaited<ReturnType<typeof open>>['router'], name: string) {
  const download = deferred<void>()
  router.beforeResolve((to) => (to.name === name ? download.promise : undefined))
  return download
}

describe('abrir el asistente', () => {
  it('avisa que carga y no muestra datos de ejemplo', async () => {
    const offer = deferred<JobOfferPublic>()
    vi.mocked(getOffer).mockReturnValueOnce(offer.promise)
    const { main, titles } = await open()
    expect(main.get('[role="status"]').text()).toBe('Cargando tu postulación')
    expect(titles()).toEqual(['Postular'])

    offer.resolve(OFFER)
    await flushPromises()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(main.find('[role="status"], [role="note"]').exists()).toBe(false)
  })

  it('el menú tiene encendida «Explorar»', async () => {
    const { wrapper } = await open()
    const lit = wrapper.get('nav').findAll('[aria-current]')
    expect(lit.map((link) => link.text())).toEqual(['Explorar'])
  })

  it('una oferta que no está lo dice y vuelve con los filtros', async () => {
    vi.mocked(getOffer).mockRejectedValue(NOT_FOUND)
    const { main, link } = await open(`${PATH}?area=Salud`)

    expect(main.text()).toContain('No encontramos esta oferta')
    expect(link('Volver a explorar')!.attributes('href')).toBe('/candidato?area=Salud')
  })

  it.each([
    ['la oferta', getOffer],
    ['el perfil', getOwnProfile],
    ['los CV', getResumes],
  ])('si falla %s deja reintentar y el foco llega al título', async (_name, request) => {
    vi.mocked(request).mockRejectedValueOnce(OFFLINE)
    const { main, click, titles } = await open()
    expect(main.get('[role="alert"]').text()).toContain(OFFLINE.message)

    await click('Reintentar')
    expect(titles()).toEqual(['Tres preguntas'])
    expect(focused()).toBe('Tres preguntas')
  })

  it('no le quita el foco a lo que la persona eligió mientras cargaba', async () => {
    const offer = deferred<JobOfferPublic>()
    vi.mocked(getOffer).mockReturnValueOnce(offer.promise)
    const { wrapper } = await open()
    const link = wrapper.get<HTMLElement>('nav a').element
    link.focus()

    offer.resolve(OFFER)
    await flushPromises()
    expect(document.activeElement).toBe(link)
  })
})

describe('una oferta a la que ya postuló', () => {
  const expectDuplicate = ({ main, titles, link }: Awaited<ReturnType<typeof open>>) => {
    expect(titles()).toEqual(['Ya postulaste'])
    expect(focused()).toBe('Ya postulaste')
    expect(main.text()).toContain('Solo se puede postular una vez a cada oferta.')
    expect(main.find('form').exists()).toBe(false)
    expect(link('Ver postulaciones')).toBeDefined()
  }

  it.each(['PENDING', 'WITHDRAWN'] as const)('en %s lo dice al abrir', async (status) => {
    vi.mocked(getApplications).mockResolvedValue([{ ...APPLICATION, status }])
    expectDuplicate(await open())
  })

  it('lo dice aunque después haya borrado su CV', async () => {
    vi.mocked(getApplications).mockResolvedValue([APPLICATION])
    vi.mocked(getResumes).mockResolvedValue([])
    expectDuplicate(await open())
  })

  it('volver atrás después de enviar no abre el asistente', async () => {
    const screen = await open()
    await screen.toLastStep()
    await screen.submit()
    vi.mocked(getApplications).mockResolvedValue([APPLICATION])
    await screen.follow('Ver postulaciones')
    await vi.waitFor(() =>
      expect(screen.router.currentRoute.value.name).toBe('candidate.applications'),
    )

    await screen.go(-1)
    expectDuplicate(screen)
  })

  it('al cambiar solo la dirección, cada oferta muestra lo suyo', async () => {
    const other = publicOffer(2, { questions: QUESTIONS })
    vi.mocked(getOffer).mockImplementation(async (id) => (id === other.id ? other : OFFER))
    const screen = await open()
    await screen.toLastStep()
    await screen.submit()
    vi.mocked(getApplications).mockResolvedValue([APPLICATION])

    await screen.router.push(pathOf(other))
    await flushPromises()
    expect(screen.titles()).toEqual(['Tres preguntas'])

    await screen.router.push(PATH)
    await flushPromises()
    expect(screen.titles()).toEqual(['Ya postulaste'])
  })

  it('borra el borrador que quedó de esa oferta', async () => {
    const first = await open()
    await first.answer('¿Puedes viajar?', 'Sí')
    first.wrapper.unmount()
    expect(draftKeys()).toEqual([OFFER.id])

    vi.mocked(getApplications).mockResolvedValue([APPLICATION])
    expectDuplicate(await open())
    expect(draftKeys()).toEqual([])
  })

  it('una lista vieja que llega tarde no vuelve a abrir el asistente', async () => {
    const other = publicOffer(2, { questions: QUESTIONS })
    vi.mocked(getOffer).mockImplementation(async (id) => (id === other.id ? other : OFFER))
    const { router, titles } = await open()
    const late = deferred<ApplicationForCandidate[]>()
    vi.mocked(getApplications).mockReturnValueOnce(late.promise)
    await router.push(pathOf(other))
    await flushPromises()
    vi.mocked(getApplications).mockResolvedValue([APPLICATION])
    await router.push(PATH)
    await flushPromises()
    expect(titles()).toEqual(['Ya postulaste'])

    late.resolve([])
    await flushPromises()
    expect(titles()).toEqual(['Ya postulaste'])
  })

  it('un fallo viejo que llega tarde no tapa el asistente', async () => {
    const other = publicOffer(2, { questions: QUESTIONS })
    vi.mocked(getOffer).mockImplementation(async (id) => (id === other.id ? other : OFFER))
    const { router, titles, main } = await open()
    const late = deferred<Resume[]>()
    vi.mocked(getResumes).mockReturnValueOnce(late.promise)
    await router.push(pathOf(other))
    await flushPromises()
    await router.push(PATH)
    await flushPromises()

    late.reject(OFFLINE)
    await flushPromises()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(main.find('[role="alert"]').exists()).toBe(false)
  })

  it('si no se puede saber, deja postular', async () => {
    vi.mocked(getApplications).mockRejectedValue(OFFLINE)
    const { titles } = await open()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(messages()).toEqual([])
  })
})

describe('lo que falta para postular', () => {
  const toProfile = `/candidato/perfil?postular=${OFFER.id}`

  it.each<[string, Partial<CandidateProfile>, Resume[], string]>([
    [
      'datos',
      { phone: null, profession: ' ' },
      [RESUME],
      'Para postular te falta completar: Teléfono y Profesión.',
    ],
    ['el CV', {}, [], 'Para postular solo te falta subir tu CV.'],
    [
      'un CV vigente',
      {},
      [{ ...RESUME, isCurrent: false }],
      'Para postular solo te falta subir tu CV.',
    ],
    [
      'las dos cosas',
      { city: null },
      [],
      'Para postular te falta completar: Ciudad. También te falta subir tu CV.',
    ],
  ])(
    'sin %s lo dice antes de las preguntas y lleva a Perfil',
    async (_n, changes, resumes, text) => {
      vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, ...changes })
      vi.mocked(getResumes).mockResolvedValue(resumes)
      const { main, titles, link } = await open()

      expect(titles()).toEqual(['Antes de postular'])
      expect(focused()).toBe('Antes de postular')
      expect(main.text()).toContain(text)
      expect(main.find('form').exists()).toBe(false)
      expect(link('Ir a Perfil')!.attributes('href')).toBe(toProfile)
    },
  )

  it('una cuenta sin perfil ve todo lo que falta', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
    vi.mocked(getResumes).mockResolvedValue([])
    const { main } = await open()

    expect(main.text()).toContain(
      'Para postular te falta completar: Nombre, Apellido, Teléfono, Ciudad, País y Profesión. También te falta subir tu CV.',
    )
  })

  it('al volver de Perfil sigue donde iba y el foco llega al título', async () => {
    const screen = await open()
    await screen.toLastStep()
    vi.mocked(apply).mockRejectedValueOnce(failure(422, 'RESUME_REQUIRED'))
    vi.mocked(getResumes).mockResolvedValueOnce([])
    await screen.submit()
    expect(screen.titles()).toEqual(['Antes de postular'])
    expect(focused()).toBe('Antes de postular')

    await screen.follow('Ir a Perfil')
    await vi.waitFor(() => expect(screen.link('Seguir con tu postulación')).toBeDefined())
    await screen.follow('Seguir con tu postulación')
    await vi.waitFor(() => expect(screen.titles()).toEqual(['Confirma tu postulación']))
    expect(focused()).toBe('Confirma tu postulación')
  })

  it('si la API dice que falta algo y ya no falta, muestra su mensaje y conserva el paso', async () => {
    const screen = await open()
    await screen.toLastStep()
    vi.mocked(apply).mockRejectedValueOnce(failure(422, 'PROFILE_INCOMPLETE'))
    await screen.submit()

    expect(screen.titles()).toEqual(['Confirma tu postulación'])
    expect(messages()).toEqual(['Mensaje de la API.'])
  })
})

describe('preguntas', () => {
  it('van por posición, dicen quién las hace y cuáles son opcionales', async () => {
    const { main } = await open()

    expect(main.findAll('legend').map((legend) => legend.text())).toEqual([
      '¿Puedes viajar?',
      '¿Tienes portafolio? (opcional)',
      '¿Puedes hacer turnos?',
    ])
    expect(main.get('header').text()).toContain('Las hace Nube Canela Software.')
  })

  it('con una sola lo dice en singular', async () => {
    vi.mocked(getOffer).mockResolvedValue(publicOffer(1, { questions: [QUESTIONS[1]!] }))
    const { main, titles } = await open()

    expect(titles()).toEqual(['Una pregunta'])
    expect(main.get('header').text()).toContain('La hace Nube Canela Software.')
  })

  it('sin preguntas lo dice, deja avanzar y se envía sin respuestas', async () => {
    vi.mocked(getOffer).mockResolvedValue(publicOffer(1, { questions: [] }))
    const { main, titles, submit } = await open()
    expect(titles()).toEqual(['Sin preguntas'])
    expect(main.text()).toContain('Esta oferta no tiene preguntas')
    expect(main.get('header').text()).not.toContain('hace')

    for (let step = 1; step < 5; step++) await submit()
    expect(main.text()).toContain('podrá ver tu perfil y tu CV.')
    await submit()
    expect(apply).toHaveBeenCalledExactlyOnceWith({
      jobOfferId: OFFER.id,
      answers: [],
      coverLetter: null,
    })
  })

  it('el botón cuenta las obligatorias que faltan y lleva el foco a la primera', async () => {
    const { main, answer, click, titles, button } = await open()
    const submit = () => main.get('button[type="submit"]')
    expect(submit().text()).toBe('Te faltan 2 respuestas')
    expect(submit().attributes('disabled')).toBeUndefined()

    await answer('¿Puedes viajar?', 'No')
    expect(submit().text()).toBe('Te falta una respuesta')

    await main.get('form').trigger('submit')
    await flushPromises()
    expect(titles()).toEqual(['Tres preguntas'])
    const missing = main.findAll('fieldset')[2]!
    expect(missing.element.contains(document.activeElement)).toBe(true)
    expect(missing.text()).toContain('Responde esta pregunta para continuar.')
    expect(main.findAll('fieldset')[1]!.text()).not.toContain('Responde esta')

    await answer('¿Puedes hacer turnos?', 'Sí')
    expect(button('Siguiente')).toBeDefined()
    expect(main.text()).not.toContain('Responde esta')
    await click('Siguiente')
    expect(titles()).toEqual(['Revisa tus respuestas'])
  })
})

describe('más tarde', () => {
  it('la deja en Por completar aunque todavía no estuviera ahí', async () => {
    const saved = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(saved.promise)
    const { click, router } = await open()
    await click('Más tarde')
    await click('Más tarde')
    expect(swipeOffer).toHaveBeenCalledExactlyOnceWith(OFFER.id, 'RIGHT')

    saved.resolve()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
    expect(messages()).toEqual([])
  })

  it('si va a Explorar mientras se guarda, la oferta no aparece ahí', async () => {
    vi.mocked(getFeed).mockResolvedValue(page([offerCard(1), offerCard(2)]))
    vi.mocked(swipeOffer).mockReturnValueOnce(deferred<void>().promise)
    const { click, router, wrapper } = await open()
    await click('Más tarde')
    await router.push('/candidato')
    await flushPromises()

    expect(wrapper.get('[data-swipe-card]').text()).toContain('Cargo 2')
  })

  it('si ya estaba, va directo', async () => {
    vi.mocked(getPending).mockResolvedValue([{ offer: offerCard(1), isOpen: true }])
    const { click, router } = await open()
    await click('Más tarde')

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
    expect(swipeOffer).not.toHaveBeenCalled()
  })

  it.each([
    ['ya descartada', ALREADY_SWIPED, 'Ya habías decidido sobre esta oferta.'],
    ['pausada', JOB_NOT_OPEN, '«Cargo 1» ya no está disponible.'],
  ])('una %s avisa y vuelve a Explorar, porque ahí no va a estar', async (_name, error, notice) => {
    vi.mocked(swipeOffer).mockRejectedValueOnce(error)
    const { click, router } = await open(`${PATH}?area=Salud`)
    await click('Más tarde')

    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/candidato?area=Salud'))
    expect(messages()).toEqual([notice])
  })

  it('sin conexión avisa, se queda y deja reintentar', async () => {
    vi.mocked(getPending).mockRejectedValueOnce(OFFLINE)
    const { click, router, titles } = await open()
    await click('Más tarde')
    expect(titles()).toEqual(['Tres preguntas'])
    expect(messages()).toEqual([
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Inténtalo de nuevo.',
    ])

    await click('Más tarde')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
  })

  it.each<[string, (pending: ReturnType<typeof deferred<[]>>) => void, string[]]>([
    ['se guarda', (pending) => pending.resolve([]), []],
    [
      'falla antes de enviarla',
      (pending) => pending.reject(OFFLINE),
      [
        'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
      ],
    ],
  ])(
    'si %s mientras se descarga otra pantalla, no la saca de esa',
    async (_name, settle, notices) => {
      const pending = deferred<[]>()
      vi.mocked(getPending).mockReturnValueOnce(pending.promise)
      const { click, router } = await open()
      const push = vi.spyOn(router, 'push')
      await click('Más tarde')
      const download = holdDownload(router, 'candidate.matches')
      const leaving = router.push('/candidato/matches')
      await flushPromises()

      settle(pending)
      await flushPromises()
      download.resolve()
      await leaving
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('candidate.matches')
      expect(push).toHaveBeenCalledOnce()
      expect(messages()).toEqual(notices)
    },
  )

  it.each([
    [
      'sin respuesta',
      OFFLINE,
      'No sabemos si se guardó tu decisión sobre «Cargo 1». Si vuelve a aparecer, decide de nuevo.',
    ],
    ['porque cerró', JOB_NOT_OPEN, '«Cargo 1» ya no está disponible.'],
  ])(
    'si ya está en otra pantalla y falla %s, le avisa sin moverla',
    async (_name, error, notice) => {
      const saved = deferred<void>()
      vi.mocked(swipeOffer).mockReturnValueOnce(saved.promise)
      const { click, router } = await open()
      await click('Más tarde')
      await router.push('/candidato/matches')
      saved.reject(error)
      await flushPromises()
      expect(messages()).toEqual([notice])
      expect(router.currentRoute.value.name).toBe('candidate.matches')
    },
  )

  it('si siguió a otro paso mientras esperaba, se queda ahí y el botón sigue sirviendo', async () => {
    const pending = deferred<[]>()
    vi.mocked(getPending).mockReturnValueOnce(pending.promise)
    const { click, answer, submit, titles, router } = await open()
    const push = vi.spyOn(router, 'push')
    await answer('¿Puedes viajar?', 'Sí')
    await answer('¿Puedes hacer turnos?', 'No')
    await click('Más tarde')
    await submit()
    await click('Anterior')

    pending.resolve([])
    await flushPromises()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(push).not.toHaveBeenCalled()

    await click('Más tarde')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
  })

  it('si entra otra cuenta antes de guardarla, no la guarda en la nueva', async () => {
    const pending = deferred<[]>()
    vi.mocked(getPending).mockReturnValueOnce(pending.promise)
    const { click, router } = await open()
    await click('Más tarde')
    await router.push('/candidato/matches')
    startNewSession()
    pending.resolve([])
    await flushPromises()
    expect(swipeOffer).not.toHaveBeenCalled()
  })

  it.each<[string, (saved: ReturnType<typeof deferred<void>>) => void]>([
    ['se guarda', (saved) => saved.resolve()],
    ['falla', (saved) => saved.reject(OFFLINE)],
  ])('si %s con otra sesión ya abierta, no navega ni avisa', async (_name, settle) => {
    const saved = deferred<void>()
    vi.mocked(swipeOffer).mockReturnValueOnce(saved.promise)
    const { click, router } = await open()
    const push = vi.spyOn(router, 'push')
    await click('Más tarde')
    startNewSession()
    settle(saved)
    await flushPromises()
    expect(push).not.toHaveBeenCalled()
    expect(messages()).toEqual([])
  })

  async function goOnWhileItDownloads() {
    const screen = await open()
    await screen.answer('¿Puedes viajar?', 'Sí')
    await screen.answer('¿Puedes hacer turnos?', 'No')
    const download = deferred<void>()
    const stop = screen.router.beforeResolve(() => download.promise)
    await screen.click('Más tarde')
    await screen.submit()
    expect(screen.titles()).toEqual(['Revisa tus respuestas'])
    return { ...screen, download, stop }
  }

  it('si siguió a otro paso mientras se descargaba Por completar, se queda ahí', async () => {
    const { download, stop, titles, click, router } = await goOnWhileItDownloads()
    download.resolve()
    await flushPromises()
    stop()
    expect(router.currentRoute.value.name).toBe('candidate.apply')
    expect(titles()).toEqual(['Revisa tus respuestas'])

    await click('Anterior')
    await click('Más tarde')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
  })

  it('si siguió a otro paso y Por completar no se descarga, no le avisa', async () => {
    const { download, titles } = await goOnWhileItDownloads()
    download.reject(new TypeError('Failed to fetch dynamically imported module'))
    await flushPromises()
    expect(titles()).toEqual(['Revisa tus respuestas'])
    expect(messages()).toEqual([])
  })

  it('si después elige Por completar en el menú, la lleva', async () => {
    const { download, wrapper, router } = await goOnWhileItDownloads()
    const link = wrapper.findAll('nav a').find((item) => item.text() === 'Por completar')!
    await link.trigger('click')
    // Both are on their way when the first one ends.
    await flushPromises()
    download.resolve()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
  })

  it('si Por completar no se descarga, avisa y deja reintentar', async () => {
    const { click, titles, router } = await open()
    const stop = router.beforeResolve(() => {
      throw new TypeError('Failed to fetch dynamically imported module')
    })
    await click('Más tarde')
    await vi.waitFor(() =>
      expect(messages()).toEqual(['No pudimos abrir la pantalla. Inténtalo de nuevo.']),
    )
    expect(titles()).toEqual(['Tres preguntas'])

    stop()
    await click('Más tarde')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('candidate.pending'))
  })
})

describe('los cinco pasos', () => {
  it('cada uno dice cuál es, enfoca su título y muestra lo propio', async () => {
    const { main, answer, submit, titles, field } = await open()
    await answer('¿Puedes viajar?', 'Sí')
    await answer('¿Puedes hacer turnos?', 'No')

    await submit()
    expect(titles()).toEqual(['Revisa tus respuestas'])
    expect(focused()).toBe('Revisa tus respuestas')
    expect(main.get('header').text()).toContain('Paso 2 de 5')
    expect(main.text()).toContain('¿Puedes viajar?Sí')
    expect(main.text()).toContain('¿Tienes portafolio?Sin responder')
    expect(main.text()).toContain('¿Puedes hacer turnos?No')

    await submit()
    expect(titles()).toEqual(['Carta de interés'])
    expect(focused()).toBe('Carta de interés')
    expect(main.get('header').text()).toContain('Paso 3 de 5')
    const letter = field('Cuenta por qué te interesa esta oferta (opcional)')
    expect(letter.attributes('maxlength')).toBe('2000')
    await letter.setValue('Me gusta el equipo.')
    expect(main.text()).toContain('19 de 2000')

    await submit()
    expect(titles()).toEqual(['Resumen'])
    expect(main.get('header').text()).toContain('Paso 4 de 5')
    for (const text of ['Cargo 1', 'Nube Canela Software', 'Me gusta el equipo.', 'cv-rocio.pdf']) {
      expect(main.text()).toContain(text)
    }
    expect(main.text()).not.toContain('viejo.pdf')

    await submit()
    expect(titles()).toEqual(['Confirma tu postulación'])
    expect(focused()).toBe('Confirma tu postulación')
    expect(main.get('header').text()).toContain('Paso 5 de 5')
    expect(main.text()).toContain(
      'Nube Canela Software podrá ver tu perfil, tu CV, tus respuestas y tu carta.',
    )
    // The phone and the email are usually written in the CV.
    expect(main.text()).toContain(
      'El correo y el teléfono de tu perfil solo se comparten si hay un Match, pero tu CV se ve completo.',
    )
    expect(apply).not.toHaveBeenCalled()

    await submit()
    expect(apply).toHaveBeenCalledExactlyOnceWith({
      jobOfferId: OFFER.id,
      answers: [
        { questionId: TRAVEL, answer: true },
        { questionId: SHIFTS, answer: false },
      ],
      coverLetter: 'Me gusta el equipo.',
    })
  })

  it('«Anterior» conserva las respuestas y la carta', async () => {
    const { click, checked, submit, answer, titles, field, button } = await open()
    expect(button('Anterior')).toBeUndefined()
    await answer('¿Puedes viajar?', 'No')
    await answer('¿Puedes hacer turnos?', 'No')
    await submit()
    await submit()
    await field('Cuenta por qué te interesa esta oferta (opcional)').setValue('Hola')
    await click('Anterior')
    await click('Anterior')

    expect(titles()).toEqual(['Tres preguntas'])
    expect(focused()).toBe('Tres preguntas')
    expect(checked()).toEqual(['No', 'No'])
    await submit()
    await submit()
    expect(field('Cuenta por qué te interesa esta oferta (opcional)').element.value).toBe('Hola')
  })

  it('al volver a la pestaña muestra el CV vigente, sin perder el paso', async () => {
    const { main, answer, submit } = await open()
    await answer('¿Puedes viajar?', 'Sí')
    await answer('¿Puedes hacer turnos?', 'No')
    for (let step = 1; step < 4; step++) await submit()
    expect(main.text()).toContain('cv-rocio.pdf')

    vi.mocked(getResumes).mockResolvedValueOnce([{ ...RESUME, originalName: 'cv-nuevo.pdf' }])
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(main.text()).toContain('cv-nuevo.pdf')

    vi.mocked(getResumes).mockRejectedValueOnce(OFFLINE)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(main.text()).toContain('cv-nuevo.pdf')
  })

  it('un doble clic avanza un solo paso', async () => {
    const { main, answer, titles } = await open()
    await answer('¿Puedes viajar?', 'Sí')
    await answer('¿Puedes hacer turnos?', 'Sí')
    const button = main.get('button[type="submit"]').element
    for (const detail of [1, 2]) {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
      await flushPromises()
    }

    expect(titles()).toEqual(['Revisa tus respuestas'])
  })
})

describe('borrador', () => {
  it('recargar conserva el paso, las respuestas y la carta', async () => {
    const first = await open()
    await first.answer('¿Puedes viajar?', 'Sí')
    await first.answer('¿Puedes hacer turnos?', 'No')
    await first.submit()
    await first.submit()
    await first.field('Cuenta por qué te interesa esta oferta (opcional)').setValue('Hola')
    first.wrapper.unmount()

    const second = await open()
    expect(second.titles()).toEqual(['Carta de interés'])
    expect(second.field('Cuenta por qué te interesa esta oferta (opcional)').element.value).toBe(
      'Hola',
    )
    await second.click('Anterior')
    await second.click('Anterior')
    expect(second.checked()).toEqual(['Sí', 'No'])
  })

  it('cada oferta tiene el suyo, también al cambiar solo la dirección', async () => {
    const other = publicOffer(2, { questions: QUESTIONS })
    vi.mocked(getOffer).mockImplementation(async (id) => (id === other.id ? other : OFFER))
    const { answer, checked, router } = await open()
    await answer('¿Puedes viajar?', 'Sí')

    await router.push(pathOf(other))
    await flushPromises()
    expect(checked()).toEqual([])

    await router.push(PATH)
    await flushPromises()
    expect(checked()).toEqual(['Sí'])
  })

  it('otra cuenta empieza desde cero', async () => {
    const first = await open()
    await first.answer('¿Puedes viajar?', 'Sí')
    first.wrapper.unmount()

    const { checked } = await open(PATH, { userId: '00000000-0000-4000-8000-0000000000aa' })
    expect(checked()).toEqual([])
  })

  it('un paso guardado no se salta una obligatoria, y lo que ya no se pregunta no se envía', async () => {
    const first = await open()
    await first.toLastStep()
    first.wrapper.unmount()
    vi.mocked(getOffer).mockResolvedValue(
      publicOffer(1, {
        questions: [
          QUESTIONS[1]!,
          {
            id: '44444444-aaaa-4aaa-8aaa-444444444444',
            text: '¿Conduces?',
            position: 2,
            isRequired: true,
          },
        ],
      }),
    )

    const { titles, checked, answer, submit } = await open()
    expect(titles()).toEqual(['Dos preguntas'])
    expect(checked()).toEqual(['Sí'])
    await answer('¿Conduces?', 'No')
    for (let step = 1; step <= 5; step++) await submit()
    expect(vi.mocked(apply).mock.calls[0]![0].answers).toEqual([
      { questionId: TRAVEL, answer: true },
      { questionId: '44444444-aaaa-4aaa-8aaa-444444444444', answer: false },
    ])
  })

  it('una pregunta con otro texto se vuelve a responder, aunque conserve su id', async () => {
    const first = await open()
    await first.toLastStep()
    first.wrapper.unmount()
    const [portfolio, travel, shifts] = QUESTIONS
    vi.mocked(getOffer).mockResolvedValue(
      publicOffer(1, {
        questions: [portfolio!, { ...travel!, text: '¿Puedes mudarte?' }, shifts!],
      }),
    )

    const { main, titles, checked } = await open()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(checked()).toEqual(['No'])
    expect(main.get('[role="alert"]').text()).toContain('La empresa cambió las preguntas.')
  })

  it('si las preguntas cambiaron vuelve al primer paso, aunque las nuevas sean opcionales', async () => {
    const first = await open()
    await first.toLastStep()
    first.wrapper.unmount()
    vi.mocked(getOffer).mockResolvedValue(
      publicOffer(1, { questions: [{ ...QUESTIONS[0]!, text: '¿Conduces?' }] }),
    )

    const { main, titles } = await open()
    expect(titles()).toEqual(['Una pregunta'])
    expect(main.get('[role="alert"]').text()).toContain('La empresa cambió las preguntas.')
  })

  it.each([
    ['no es JSON', () => '{'],
    ['tiene otra forma', () => '{"userId":3}'],
    ['trae un paso que no existe', (saved: string) => saved.replace('"step":4', '"step":9')],
    [
      'trae una respuesta que no es Sí o No',
      (saved: string) => saved.replace(':true', ':"quizás"'),
    ],
  ])('si lo guardado %s empieza desde cero', async (_name, damage) => {
    const first = await open()
    await first.toLastStep()
    first.wrapper.unmount()
    const saved = sessionStorage.getItem(STORAGE_KEY)!
    expect(damage(saved)).not.toBe(saved)
    sessionStorage.setItem(STORAGE_KEY, damage(saved))

    const { titles, checked, toLastStep, submit } = await open()
    expect(titles()).toEqual(['Tres preguntas'])
    expect(checked()).toEqual([])
    await toLastStep()
    await submit()
    expect(titles()).toEqual(['Postulación enviada'])
  })

  it.each(['lleno', 'bloqueado'])('con sessionStorage %s funciona igual', async (state) => {
    const refuse = () => {
      throw new DOMException('No.', state === 'lleno' ? 'QuotaExceededError' : 'SecurityError')
    }
    const storage =
      state === 'lleno'
        ? vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
        : vi.spyOn(globalThis, 'sessionStorage', 'get').mockImplementation(refuse)

    const { toLastStep, submit, titles, router } = await open()
    await toLastStep()
    expect(storage).toHaveBeenCalled()
    // Without leaving the app it is still there.
    await router.push('/candidato/matches')
    await flushPromises()
    await router.push(PATH)
    await flushPromises()
    expect(titles()).toEqual(['Confirma tu postulación'])
    await submit()
    expect(titles()).toEqual(['Postulación enviada'])
  })
})

describe('enviar', () => {
  it('espera la respuesta, se envía una sola vez y termina con enlaces a Postulaciones y Explorar', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const { main, toLastStep, button, titles, link } = await open()
    await toLastStep()
    const form = main.get('form')
    // Both in the same tick, before the button is shown as disabled.
    void form.trigger('submit')
    void form.trigger('submit')
    await flushPromises()
    await form.trigger('submit')

    expect(apply).toHaveBeenCalledOnce()
    expect(button('Confirmar postulación')).toBeUndefined()
    const sending = main.get('button[type="submit"]')
    expect(sending.attributes('aria-busy')).toBe('true')
    expect(button('Anterior')!.attributes('disabled')).toBeDefined()
    expect(draftKeys()).toEqual([OFFER.id])

    answer.resolve(APPLICATION)
    await flushPromises()
    expect(titles()).toEqual(['Postulación enviada'])
    expect(focused()).toBe('Postulación enviada')
    expect(main.text()).toContain('Cargo 1')
    expect(link('Ir a Explorar')!.attributes('href')).toBe('/candidato')
    expect(link('Ver postulaciones')!.attributes('href')).toBe('/candidato/postulaciones')
    expect(draftKeys()).toEqual([])
  })

  it.each([
    ['ya enviada', 409, 'APPLICATION_DUPLICATE', 'Ya postulaste', 'una vez a cada oferta'],
    ['pausada', 409, 'JOB_NOT_OPEN', 'Ya no está disponible', 'ya no está abierta'],
    ['borrada', 404, 'NOT_FOUND', 'Ya no está disponible', 'ya no está abierta'],
  ] as const)('%s: lo dice y borra el borrador', async (_name, status, code, title, text) => {
    vi.mocked(apply).mockRejectedValueOnce(failure(status, code))
    const { main, toLastStep, submit, titles, link } = await open()
    await toLastStep()
    await submit()

    expect(titles()).toEqual([title])
    expect(focused()).toBe(title)
    expect(main.text()).toContain(text)
    expect(main.find('form').exists()).toBe(false)
    expect(link('Ir a Explorar')).toBeDefined()
    expect(link('Ver postulaciones') !== undefined).toBe(code === 'APPLICATION_DUPLICATE')
    expect(draftKeys()).toEqual([])
  })

  it('si la empresa cambió las preguntas las recarga, avisa y conserva lo que sirve', async () => {
    const { main, toLastStep, submit, titles, checked, answer, field, click } = await open()
    await toLastStep()
    await click('Anterior')
    await click('Anterior')
    await field('Cuenta por qué te interesa esta oferta (opcional)').setValue('Hola')
    await submit()
    await submit()
    vi.mocked(apply).mockRejectedValueOnce(failure(400, 'VALIDATION_ERROR'))
    vi.mocked(getOffer).mockResolvedValue(
      publicOffer(1, {
        questions: [
          QUESTIONS[1]!,
          {
            id: '44444444-aaaa-4aaa-8aaa-444444444444',
            text: '¿Conduces?',
            position: 2,
            isRequired: false,
          },
        ],
      }),
    )
    await submit()

    expect(titles()).toEqual(['Dos preguntas'])
    expect(focused()).toBe('Dos preguntas')
    expect(main.get('[role="alert"]').text()).toBe(
      'La empresa cambió las preguntas. Revisa tus respuestas.',
    )
    expect(checked()).toEqual(['Sí'])

    await answer('¿Conduces? (opcional)', 'Sí')
    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    for (let step = 2; step <= 5; step++) await submit()
    expect(vi.mocked(apply).mock.calls[1]![0]).toMatchObject({
      answers: [{ answer: true }, { answer: true }],
      coverLetter: 'Hola',
    })
    expect(titles()).toEqual(['Postulación enviada'])
  })

  // The API deletes the questions and creates them again: even one that did not change has a new id.
  describe('si la empresa guarda de nuevo sus preguntas', () => {
    const saved = (list: { text: string; isRequired: boolean }[]) =>
      publicOffer(1, {
        questions: list.map(({ text, isRequired }, index) => ({
          id: `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${index}`,
          text,
          isRequired,
          position: index + 1,
        })),
      })
    const SAME = QUESTIONS.toSorted((a, b) => a.position - b.position)

    it('con una más, quedan las respuestas a las que no cambiaron', async () => {
      const { main, toLastStep, submit, checked, titles } = await open()
      await toLastStep()
      vi.mocked(apply).mockRejectedValueOnce(failure(400, 'VALIDATION_ERROR'))
      const offer = saved([...SAME, { text: '¿Conduces?', isRequired: false }])
      vi.mocked(getOffer).mockResolvedValue(offer)
      await submit()
      expect(titles()).toEqual(['Cuatro preguntas'])
      expect(main.get('[role="alert"]').text()).toContain('La empresa cambió las preguntas.')
      expect(checked()).toEqual(['Sí', 'No'])

      for (let step = 1; step <= 5; step++) await submit()
      expect(vi.mocked(apply).mock.calls[1]![0].answers).toEqual([
        { questionId: offer.questions[0]!.id, answer: true },
        { questionId: offer.questions[2]!.id, answer: false },
      ])
    })

    it('en otro orden, el borrador sigue donde estaba y no avisa', async () => {
      const first = await open()
      await first.toLastStep()
      first.wrapper.unmount()
      vi.mocked(getOffer).mockResolvedValue(saved(SAME.toReversed()))

      const { main, titles, submit } = await open()
      expect(titles()).toEqual(['Confirma tu postulación'])
      expect(main.find('[role="alert"]').exists()).toBe(false)
      await submit()
      expect(vi.mocked(apply).mock.calls[0]![0].answers.map(({ answer }) => answer)).toEqual([
        false,
        true,
      ])
    })

    it('con dos del mismo texto no adivina: avisa y las vuelve a preguntar', async () => {
      const TWICE = [
        { text: '¿Viajas?', isRequired: false },
        { text: '¿Viajas?', isRequired: false },
      ]
      vi.mocked(getOffer).mockResolvedValue(publicOffer(1, { questions: saved(TWICE).questions }))
      const first = await open()
      await first.answer('¿Viajas? (opcional)', 'Sí')
      for (let step = 1; step < 5; step++) await first.submit()
      first.wrapper.unmount()
      const again = saved(TWICE).questions.map((question, index) => ({
        ...question,
        id: `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${index}`,
      }))
      vi.mocked(getOffer).mockResolvedValue(publicOffer(1, { questions: again }))

      const { main, titles, checked } = await open()
      expect(titles()).toEqual(['Dos preguntas'])
      expect(main.get('[role="alert"]').text()).toContain('La empresa cambió las preguntas.')
      expect(checked()).toEqual([])
    })

    it('si una sin responder pasa a obligatoria, lo avisa', async () => {
      const first = await open()
      await first.toLastStep()
      first.wrapper.unmount()
      vi.mocked(getOffer).mockResolvedValue(
        saved(SAME.map((question) => ({ ...question, isRequired: true }))),
      )

      const { main, titles, checked } = await open()
      expect(titles()).toEqual(['Tres preguntas'])
      expect(main.get('[role="alert"]').text()).toContain('La empresa cambió las preguntas.')
      expect(checked()).toEqual(['Sí', 'No'])
    })

    it('si los textos cambian de id entre ellos, cada respuesta sigue a su texto', async () => {
      const first = await open()
      await first.toLastStep()
      first.wrapper.unmount()
      const [travel, portfolio, shifts] = SAME
      vi.mocked(getOffer).mockResolvedValue(
        publicOffer(1, {
          questions: [
            { ...travel!, text: shifts!.text },
            portfolio!,
            { ...shifts!, text: travel!.text },
          ],
        }),
      )

      const { submit } = await open()
      await submit()
      expect(vi.mocked(apply).mock.calls[0]![0].answers).toEqual([
        { questionId: travel!.id, answer: false },
        { questionId: shifts!.id, answer: true },
      ])
    })
  })

  it('si la API la rechaza sin guardarla, dice que no se envió', async () => {
    vi.mocked(apply).mockRejectedValueOnce(failure(429, 'RATE_LIMITED'))
    const { main, toLastStep, submit } = await open()
    await toLastStep()
    await submit()
    expect(main.get('[role="alert"]').text()).toBe(
      'No pudimos enviar tu postulación. Mensaje de la API.',
    )
    expect(draftKeys()).toEqual([OFFER.id])
  })

  it('si falla y la persona ya movió el foco, no se lo quita', async () => {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const { wrapper, toLastStep, submit, main } = await open()
    await toLastStep()
    await submit()
    const elsewhere = wrapper.get<HTMLElement>('nav a').element
    elsewhere.focus()
    answer.reject(OFFLINE)
    await flushPromises()
    expect(main.find('[role="alert"]').exists()).toBe(true)
    expect(document.activeElement).toBe(elsewhere)
  })

  it('si llegó sin que se supiera, reintentar dice que ya postuló', async () => {
    vi.mocked(apply)
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(failure(409, 'APPLICATION_DUPLICATE'))
    const { toLastStep, submit, titles } = await open()
    await toLastStep()
    await submit()
    await submit()
    expect(titles()).toEqual(['Ya postulaste'])
  })

  it.each([
    ['sin conexión', OFFLINE],
    ['con un error del servidor', failure(500, 'INTERNAL')],
    ['con una respuesta que no se entiende', failure(201, 'INTERNAL')],
  ])('%s queda en el paso, avisa y deja reintentar desde el mismo botón', async (_name, error) => {
    vi.mocked(apply).mockRejectedValueOnce(error)
    const { main, toLastStep, click, titles, button } = await open()
    await toLastStep()
    await click('Confirmar postulación')

    expect(titles()).toEqual(['Confirma tu postulación'])
    expect(main.get('[role="alert"]').text()).toBe(
      `No sabemos si se envió tu postulación. ${error.message}`,
    )
    expect(document.activeElement).toBe(button('Confirmar postulación')!.element)
    expect(draftKeys()).toEqual([OFFER.id])

    await click('Confirmar postulación')
    expect(titles()).toEqual(['Postulación enviada'])
  })
})

describe('irse mientras se envía', () => {
  const OTHER = publicOffer(2, { questions: QUESTIONS })

  async function leaveWhileSending() {
    vi.mocked(getOffer).mockImplementation(async (id) => (id === OTHER.id ? OTHER : OFFER))
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const screen = await open()
    await screen.toLastStep()
    await screen.submit()
    await screen.router.push(pathOf(OTHER))
    await flushPromises()
    await screen.answer('¿Puedes viajar?', 'No')
    return { ...screen, response: answer }
  }

  it('si se envía avisa, y no la mueve ni toca el borrador de la otra oferta', async () => {
    const { response, router, titles, checked } = await leaveWhileSending()
    response.resolve(APPLICATION)
    await flushPromises()

    expect(router.currentRoute.value.path).toBe(pathOf(OTHER))
    expect(titles()).toEqual(['Tres preguntas'])
    expect(checked()).toEqual(['No'])
    expect(draftKeys()).toEqual([OTHER.id])
    expect(messages()).toEqual(['Enviamos tu postulación a «Cargo 1».'])
  })

  it.each<[ErrorCode, string, string[]]>([
    ['APPLICATION_DUPLICATE', 'Ya habías postulado a «Cargo 1».', [OTHER.id]],
    ['JOB_NOT_OPEN', '«Cargo 1» ya no está disponible.', [OTHER.id]],
    ['VALIDATION_ERROR', 'No pudimos enviar tu postulación a «Cargo 1».', [OFFER.id, OTHER.id]],
    ['PROFILE_INCOMPLETE', 'No pudimos enviar tu postulación a «Cargo 1».', [OFFER.id, OTHER.id]],
    ['INTERNAL', 'No pudimos enviar tu postulación a «Cargo 1».', [OFFER.id, OTHER.id]],
  ])('si falla con %s solo avisa', async (code, notice, drafts) => {
    const { response, titles, main } = await leaveWhileSending()
    const calls = vi.mocked(getOffer).mock.calls.length
    response.reject(failure(400, code))
    await flushPromises()

    expect(titles()).toEqual(['Tres preguntas'])
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(getOffer).toHaveBeenCalledTimes(calls)
    expect(messages()).toEqual([notice])
    expect(draftKeys().sort()).toEqual(drafts.sort())
  })

  async function leaveSlowly() {
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const screen = await open()
    await screen.toLastStep()
    await screen.submit()
    const download = holdDownload(screen.router, 'candidate.matches')
    const leaving = screen.router.push('/candidato/matches')
    await flushPromises()
    return { ...screen, response: answer, download, leaving }
  }

  // The API saves it before its answer arrives, also when the answer gets lost.
  it.each([
    ['se envía', null],
    ['se pierde la respuesta', OFFLINE],
  ])('si %s con Postulaciones o Por completar abierta, se ponen al día', async (_name, error) => {
    for (const path of ['/candidato/postulaciones', '/candidato/por-completar']) {
      vi.mocked(getApplications).mockResolvedValue([])
      vi.mocked(getPending).mockResolvedValue([{ offer: offerCard(1), isOpen: true }])
      const response = deferred<ApplicationForCandidate>()
      vi.mocked(apply).mockReturnValueOnce(response.promise)
      const { main, router, submit, toLastStep, wrapper } = await open()
      await toLastStep()
      await submit()
      await router.push(path)
      await flushPromises()
      expect(main.text()).not.toContain('Aún no postulas')

      vi.mocked(getApplications).mockResolvedValue([APPLICATION])
      vi.mocked(getPending).mockResolvedValue([])
      if (error) response.reject(error)
      else response.resolve(APPLICATION)
      await flushPromises()
      if (path.endsWith('postulaciones')) expect(main.get('li').text()).toContain('Cargo 1')
      else expect(main.text()).toContain('Nada por completar')
      wrapper.unmount()
      sessionStorage.clear()
    }
  })

  it.each<[string, ApiRequestError | null, string, string[]]>([
    ['se envía', null, 'Enviamos tu postulación a «Cargo 1».', []],
    [
      'falla',
      OFFLINE,
      'No sabemos si se envió tu postulación a «Cargo 1». Revísala en Postulaciones.',
      [OFFER.id],
    ],
    ['ya no está abierta', JOB_NOT_OPEN, '«Cargo 1» ya no está disponible.', []],
  ])(
    'si %s mientras la otra pantalla se descarga, avisa allá',
    async (_name, error, notice, drafts) => {
      const { response, download, leaving, router } = await leaveSlowly()
      if (error) response.reject(error)
      else response.resolve(APPLICATION)
      await flushPromises()
      // At once: a reload meanwhile must not bring back what was already sent.
      expect(draftKeys()).toEqual(drafts)

      download.resolve()
      await leaving
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('candidate.matches')
      expect(messages()).toEqual([notice])
    },
  )

  it('avisa aunque salte a postular a otra oferta antes de que la pantalla se descargue', async () => {
    vi.mocked(getOffer).mockImplementation(async (id) => (id === OTHER.id ? OTHER : OFFER))
    const answer = deferred<ApplicationForCandidate>()
    vi.mocked(apply).mockReturnValueOnce(answer.promise)
    const { router, toLastStep, submit, go, titles } = await open(PATH, { before: pathOf(OTHER) })
    await toLastStep()
    await submit()
    holdDownload(router, 'candidate.matches')
    void router.push('/candidato/matches')
    await flushPromises()
    answer.resolve(APPLICATION)
    await flushPromises()

    await go(-1)
    expect(router.currentRoute.value.path).toBe(pathOf(OTHER))
    expect(titles()).toEqual(['Tres preguntas'])
    expect(messages()).toEqual(['Enviamos tu postulación a «Cargo 1».'])
  })

  it('si la otra pantalla no se descarga, muestra el resultado aquí', async () => {
    const { response, download, leaving, titles } = await leaveSlowly()
    response.resolve(APPLICATION)
    download.reject(new TypeError('Failed to fetch dynamically imported module'))
    await expect(leaving).rejects.toThrow()
    await flushPromises()

    expect(titles()).toEqual(['Postulación enviada'])
    expect(messages()).toEqual([])
  })

  describe('al volver con el envío en camino', () => {
    async function comeBack() {
      const { response, ...screen } = await leaveWhileSending()
      await screen.router.push(PATH)
      await flushPromises()
      expect(screen.main.get('[role="status"]').text()).toBe('Enviando tu postulación')
      expect(screen.main.find('form').exists()).toBe(false)
      return { ...screen, response }
    }

    it('espera, y si se envió lo dice aunque la lista no cargue', async () => {
      const { response, titles } = await comeBack()
      vi.mocked(getApplications).mockRejectedValueOnce(OFFLINE)
      response.resolve(APPLICATION)
      await flushPromises()
      expect(titles()).toEqual(['Postulación enviada'])
    })

    it('si se envió pero se perdió la respuesta, dice que ya postuló', async () => {
      const { response, titles } = await comeBack()
      vi.mocked(getApplications).mockResolvedValueOnce([APPLICATION])
      response.reject(OFFLINE)
      await flushPromises()
      expect(titles()).toEqual(['Ya postulaste'])
    })

    it.each<[string, ApiRequestError, string]>([
      ['la oferta cerró', JOB_NOT_OPEN, 'Ya no está disponible'],
      ['ya había postulado', failure(409, 'APPLICATION_DUPLICATE'), 'Ya postulaste'],
    ])(
      'si se rechaza porque %s, lo dice en vez de empezar de nuevo',
      async (_name, error, title) => {
        const { response, titles } = await comeBack()
        response.reject(error)
        await flushPromises()
        expect(titles()).toEqual([title])
      },
    )

    it('si no se envió, sigue donde iba', async () => {
      const { response, titles } = await comeBack()
      response.reject(OFFLINE)
      await flushPromises()
      expect(titles()).toEqual(['Confirma tu postulación'])
    })

    it('si pasa a otra oferta mientras espera, no le muestra el resultado de esta', async () => {
      const { response, router, titles } = await comeBack()
      await router.push(pathOf(OTHER))
      await flushPromises()
      response.resolve(APPLICATION)
      await flushPromises()
      expect(titles()).toEqual(['Tres preguntas'])
    })
  })

  it('con otra cuenta adentro no le cuenta nada', async () => {
    const { response, router } = await leaveWhileSending()
    await router.push('/candidato/matches')
    useAuthStore().user = {
      id: '00000000-0000-4000-8000-0000000000aa',
      email: 'otra@example.com',
      role: 'CANDIDATE',
    }
    response.resolve(APPLICATION)
    await flushPromises()

    expect(messages()).toEqual([])
  })
})
