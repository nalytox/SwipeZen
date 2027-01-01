import { JOB_CATEGORIES } from '@swipzen/shared/common'
import type { CandidateProfile, Resume } from '@swipzen/shared/candidate'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startNewSession } from '../../../src/api/client'
import { getOwnProfile, getResumes, saveOwnProfile } from '../../../src/api/candidate/profile'
import { useToast } from '../../../src/composables/useToast'
import { isNative } from '../../../src/native/platform'
import { createAuthGuard } from '../../../src/router/guards'
import { useAuthStore } from '../../../src/stores/auth'
import { deferred } from '../../deferred'
import { mountProfile, NOT_FOUND, OFFLINE, PROFILE } from './mountProfile'

vi.mock('../../../src/api/candidate/profile')
vi.mock('../../../src/native/platform')

const RESUME: Resume = {
  id: '88888888-8888-4888-8888-888888888888',
  fileId: '99999999-9999-4999-8999-999999999999',
  originalName: 'cv.pdf',
  size: 48213,
  isCurrent: true,
  createdAt: '2026-12-20T15:30:00.000Z',
}

const { toasts, dismiss } = useToast()

// jsdom does not have it.
const scrollIntoView = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = scrollIntoView
  // The view updates its lists in place, so each test needs its own copy.
  vi.mocked(getOwnProfile).mockResolvedValue(structuredClone(PROFILE))
  vi.mocked(getResumes).mockResolvedValue([])
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const { id } of [...toasts.value]) dismiss(id)
})

describe('ficha del candidato', () => {
  it('mientras carga muestra el aviso de carga', async () => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)

    const { main } = await mountProfile()
    expect(main.get('[role="status"]').text()).toBe('Cargando tu perfil')
    expect(main.find('form').exists()).toBe(false)

    answer.resolve(PROFILE)
    await flushPromises()
    expect(main.find('[role="status"]').exists()).toBe(false)
    expect(main.text()).toContain('Rocío Paredes')
  })

  it('muestra los datos guardados y el correo de la cuenta, sin aviso de ejemplo', async () => {
    const { main, value } = await mountProfile()

    expect(main.get('h1').text()).toBe('Tu perfil')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.text()).toContain('Técnica en refrigeración')
    expect(main.text()).toContain('Reparo cámaras de frío desde 2019.')
    expect(value('Correo')).toBe('rocio@example.com')
    expect(value('Teléfono')).toBe('+56 9 0000 0000')
    expect(value('Ubicación')).toBe("San Fernando, O'Higgins, Chile")
    expect(value('Área de interés')).toBe('Operaciones y producción')
    expect(main.findAll('ul[aria-label="Habilidades"] li').map((li) => li.text())).toEqual([
      'Soldadura',
      'Lectura de planos',
    ])
    expect(main.find('[role="note"]').exists()).toBe(false)
  })

  it('con el mínimo completo y sin CV, dice que solo falta el CV', async () => {
    const { main } = await mountProfile()

    expect(main.text()).toContain('Para postular solo te falta subir tu CV.')
    expect(main.text()).not.toContain('te falta completar')
    expect(main.text()).not.toContain('Tienes todo')
  })

  it('con el mínimo y un CV, dice que está todo', async () => {
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    const { main } = await mountProfile()

    expect(main.text()).toContain('Tienes todo para postular.')
    expect(main.text()).not.toContain('te falta')
  })

  it('sin el mínimo nombra solo lo que falta', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({
      ...PROFILE,
      phone: null,
      country: ' ',
      region: null,
      bio: null,
      profession: null,
    })

    const { main, value } = await mountProfile()

    expect(main.text()).toContain('Para postular te falta completar: Teléfono, País y Profesión.')
    expect(main.text()).toContain('También te falta subir tu CV.')
    expect(main.text()).not.toContain('Tienes todo')
    expect(value('Teléfono')).toBe('Sin completar')
  })

  it('sin el mínimo pero con CV, no lo pide', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, phone: null })
    vi.mocked(getResumes).mockResolvedValue([RESUME])

    const { main } = await mountProfile()

    expect(main.text()).toContain('Para postular te falta completar: Teléfono.')
    expect(main.text()).not.toContain('subir tu CV')
  })

  it('si no se puede cargar, avisa y deja reintentar', async () => {
    vi.mocked(getOwnProfile).mockRejectedValueOnce(OFFLINE)

    const { main, click } = await mountProfile()
    expect(main.get('[role="alert"]').text()).toContain('No pudimos conectar con el servidor.')
    expect(main.find('form').exists()).toBe(false)

    await click('Reintentar')
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(document.activeElement).toBe(main.get('h1').element)
  })
})

describe('seguir con la postulación', () => {
  const OFFER_ID = '00000000-0000-4000-8000-000000000001'
  const LINK = 'Seguir con tu postulación'
  const links = ({ main }: Awaited<ReturnType<typeof mountProfile>>) =>
    main.findAll('a').filter((link) => link.text() === LINK)
  const open = (value: string) => mountProfile(`/candidato/perfil?postular=${value}`)

  it('con todo completo lleva de vuelta a la oferta', async () => {
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    const screen = await open(OFFER_ID)

    expect(links(screen).map((link) => link.attributes('href'))).toEqual([
      `/candidato/ofertas/${OFFER_ID}/postular`,
    ])
  })

  it('aparece recién al completar lo que faltaba, y no mientras se edita', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, phone: null })
    vi.mocked(getResumes).mockResolvedValue([RESUME])
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const screen = await open(OFFER_ID)
    expect(links(screen)).toHaveLength(0)

    await screen.click('Editar perfil')
    expect(links(screen)).toHaveLength(0)
    await screen.submit()
    expect(links(screen)).toHaveLength(1)
  })

  it('no aparece sin CV ni mientras no se sabe si lo hay', async () => {
    expect(links(await open(OFFER_ID))).toHaveLength(0)

    vi.mocked(getResumes).mockReturnValue(deferred<Resume[]>().promise)
    expect(links(await open(OFFER_ID))).toHaveLength(0)
  })

  it.each(['', 'abc', '../matches', `${OFFER_ID}&postular=${OFFER_ID}`])(
    'ignora «?postular=%s»',
    async (value) => {
      vi.mocked(getResumes).mockResolvedValue([RESUME])
      const screen = await open(value)

      expect(links(screen)).toHaveLength(0)
      expect(screen.main.text()).toContain('Tienes todo para postular.')
    },
  )
})

describe('Cerrar sesión', () => {
  it('está junto al título mientras carga, con error, en la ficha y al editar', async () => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)
    const { main, click } = await mountProfile()
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    answer.reject(OFFLINE)
    await flushPromises()
    expect(main.find('[role="alert"]').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    await click('Reintentar')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.get('header button').text()).toBe('Cerrar sesión')

    await click('Editar perfil')
    expect(main.find('form').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })

  it('está junto al título de quien todavía no tiene perfil', async () => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)

    const { main } = await mountProfile()

    expect(main.find('form').exists()).toBe(true)
    expect(main.get('header button').text()).toBe('Cerrar sesión')
  })
})

describe('completar el perfil por primera vez', () => {
  beforeEach(() => {
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
  })

  it('una cuenta nueva ve el formulario vacío, sin Cancelar ni experiencia', async () => {
    const { main, button, field } = await mountProfile()

    expect(main.find('[role="alert"]').exists()).toBe(false)
    for (const label of [
      'Nombre *',
      'Apellido *',
      'Teléfono',
      'Ciudad',
      'Región',
      'País',
      'Comuna',
      'Profesión',
      'Área de interés',
      'Habilidades',
      'Sobre ti',
    ]) {
      expect(field(label).element.value, label).toBe('')
    }
    expect(button('Cancelar')).toBeUndefined()
    expect(button('Editar perfil')).toBeUndefined()
    expect(button('Agregar experiencia')).toBeUndefined()
  })

  it('guarda todos los campos, limpia las habilidades y muestra la ficha', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, experiences: [], educations: [] })
    const { main, button, field, submit } = await mountProfile()

    await field('Nombre *').setValue(' Rocío ')
    await field('Apellido *').setValue('Paredes')
    await field('Teléfono').setValue('+56 9 0000 0000')
    await field('Ciudad').setValue('San Fernando')
    await field('País').setValue('Chile')
    await field('Comuna').setValue('06301')
    await field('Profesión').setValue('Técnica en refrigeración')
    await field('Área de interés').setValue('Operaciones y producción')
    await field('Habilidades').setValue(' Soldadura, , Lectura de planos,soldadura, ')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Rocío',
      lastName: 'Paredes',
      phone: '+56 9 0000 0000',
      city: 'San Fernando',
      region: null,
      country: 'Chile',
      comunaCode: '06301',
      profession: 'Técnica en refrigeración',
      areaOfInterest: 'Operaciones y producción',
      skills: ['Soldadura', 'Lectura de planos'],
      bio: null,
    })
    expect(main.find('form').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(main.text()).toContain('Aún no agregas experiencia.')
    expect(main.text()).toContain('Aún no agregas formación.')
    expect(toasts.value).toMatchObject([{ kind: 'success', message: 'Guardamos tu perfil.' }])
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
  })

  it('con datos inválidos no llama a la API y lleva el foco al primer error', async () => {
    const { field, description, submit } = await mountProfile()

    await field('Apellido *').setValue('Paredes')
    await field('Teléfono').setValue('123')
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Nombre *')).toBe('Este campo es obligatorio.')
    expect(description('Teléfono')).toContain('Escribe un teléfono válido')
    expect(document.activeElement).toBe(field('Nombre *').element)
  })

  it.each([
    ['una demasiado larga', `Soldadura, ${'a'.repeat(41)}`, 'Usa hasta 40 caracteres.'],
    [
      'más de veinte',
      Array.from({ length: 21 }, (_, i) => `h${i}`).join(','),
      'Agrega hasta 20 habilidades.',
    ],
  ])('el error de las habilidades se ve en su campo: %s', async (_case, skills, message) => {
    const { field, description, submit } = await mountProfile()

    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')
    await field('Habilidades').setValue(skills)
    await submit()

    expect(saveOwnProfile).not.toHaveBeenCalled()
    expect(description('Habilidades')).toContain(message)
    expect(document.activeElement).toBe(field('Habilidades').element)
  })

  it('si la API falla, muestra el mensaje, conserva lo escrito y deja reintentar', async () => {
    vi.mocked(saveOwnProfile).mockRejectedValueOnce(OFFLINE).mockResolvedValueOnce(PROFILE)
    const { main, button, field, submit } = await mountProfile()

    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')
    await field('Sobre ti').setValue('Reparo cámaras de frío.')
    await submit()

    expect(main.get('[role="alert"]').text()).toBe('No pudimos conectar con el servidor.')
    expect(field('Sobre ti').element.value).toBe('Reparo cámaras de frío.')
    expect(document.activeElement).toBe(button('Guardar perfil')!.element)
    expect(toasts.value).toEqual([])

    await submit()
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
  })

  it('enviar dos veces seguidas guarda una sola vez', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(deferred<CandidateProfile>().promise)
    const { main, field } = await mountProfile()
    await field('Nombre *').setValue('Rocío')
    await field('Apellido *').setValue('Paredes')

    const form = main.get('form')
    await Promise.all([form.trigger('submit'), form.trigger('submit')])

    expect(saveOwnProfile).toHaveBeenCalledTimes(1)
  })
})

describe('editar el perfil', () => {
  it('parte de lo guardado, toma el foco y manda también lo que no cambió', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue({ ...PROFILE, city: 'Rancagua' })
    const { main, button, click, field, value, submit } = await mountProfile()

    await click('Editar perfil')
    expect(main.find('dl').exists()).toBe(false)
    expect(document.activeElement).toBe(field('Nombre *').element)
    expect(field('Habilidades').element.value).toBe('Soldadura, Lectura de planos')
    await field('Ciudad').setValue('Rancagua')
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledExactlyOnceWith({
      firstName: 'Rocío',
      lastName: 'Paredes',
      phone: '+56 9 0000 0000',
      city: 'Rancagua',
      region: "O'Higgins",
      country: 'Chile',
      comunaCode: '06301',
      profession: 'Técnica en refrigeración',
      areaOfInterest: 'Operaciones y producción',
      skills: ['Soldadura', 'Lectura de planos'],
      bio: 'Reparo cámaras de frío desde 2019.',
    })
    expect(value('Ubicación')).toBe("Rancagua, O'Higgins, Chile")
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
  })

  it('Cancelar vuelve a la ficha y descarta los cambios', async () => {
    const { main, button, click, field } = await mountProfile()

    await click('Editar perfil')
    await field('Nombre *').setValue('Otra')
    await click('Cancelar')

    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(document.activeElement).toBe(button('Editar perfil')!.element)
    expect(saveOwnProfile).not.toHaveBeenCalled()
    await click('Editar perfil')
    expect(field('Nombre *').element.value).toBe('Rocío')
  })

  it('parte de lo último guardado, aunque haya sido en otra pestaña', async () => {
    const { main, click, field } = await mountProfile()
    const answer = deferred<CandidateProfile>()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)

    await click('Editar perfil')
    expect(main.find('form').exists()).toBe(false)
    expect(main.get('[role="status"]').text()).toBe('Cargando tu perfil')
    expect(document.activeElement).toBe(main.get('h1').element)

    answer.resolve({ ...PROFILE, phone: '+56 9 1111 1111' })
    await flushPromises()
    expect(field('Teléfono').element.value).toBe('+56 9 1111 1111')
    expect(document.activeElement).toBe(field('Nombre *').element)
  })

  it('si no puede traer lo último, se queda en la ficha y avisa', async () => {
    const { main, button, click } = await mountProfile()
    vi.mocked(getOwnProfile).mockRejectedValueOnce(OFFLINE)

    await click('Editar perfil')
    expect(main.find('form').exists()).toBe(false)
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(main.get('h2').text()).toBe('Rocío Paredes')
    expect(toasts.value).toMatchObject([
      {
        kind: 'error',
        message: 'No pudimos abrir tu perfil. No pudimos conectar con el servidor.',
      },
    ])
    expect(document.activeElement).toBe(button('Editar perfil')!.element)

    await click('Editar perfil')
    expect(main.find('form').exists()).toBe(true)
  })

  it.each(['salió', 'terminó la sesión'])('si %s, no avisa que no pudo abrirlo', async (what) => {
    const answer = deferred<CandidateProfile>()
    const { click, leave } = await mountProfile()
    vi.mocked(getOwnProfile).mockReturnValueOnce(answer.promise)
    await click('Editar perfil')

    if (what === 'salió') leave()
    else useAuthStore().user = null
    answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toEqual([])
  })

  it('la comuna dice para qué es, va en orden alfabético y se puede quitar', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, description, submit } = await mountProfile()

    await click('Editar perfil')
    expect(field('Comuna').element.value).toBe('06301')
    expect(description('Comuna')).toBe(
      'Para filtrar ofertas por distancia. Las empresas no la ven.',
    )
    const names = field('Comuna')
      .findAll('option:not([disabled])')
      .map((option) => option.text())
    expect(names).toHaveLength(347)
    expect(names.slice(0, 2)).toEqual(['Sin especificar', 'Algarrobo, Valparaíso'])
    expect(names).toContain("Rancagua, O'Higgins")
    // Ñ after N, and an accent does not send a name to the end.
    expect(names.indexOf('Ñuñoa, Metropolitana')).toBeLessThan(names.indexOf("Olivar, O'Higgins"))
    expect(names.at(-1)).toBe('Zapallar, Valparaíso')

    await field('Comuna').setValue('')
    await submit()
    expect(vi.mocked(saveOwnProfile).mock.calls[0]![0].comunaCode).toBeNull()
  })

  it('ofrece las categorías de la lista y deja quitar la elegida', async () => {
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, submit } = await mountProfile()

    await click('Editar perfil')
    const options = field('Área de interés').findAll('option:not([disabled])')
    expect(options.map((option) => option.text())).toEqual(['Sin especificar', ...JOB_CATEGORIES])
    await field('Área de interés').setValue('')
    await submit()

    expect(vi.mocked(saveOwnProfile).mock.calls[0]![0].areaOfInterest).toBeNull()
  })

  it('un área que ya no está en la lista se avisa y no impide guardar', async () => {
    vi.mocked(getOwnProfile).mockResolvedValue({ ...PROFILE, areaOfInterest: 'Tecnología' })
    vi.mocked(saveOwnProfile).mockResolvedValue(PROFILE)
    const { click, field, description, value, submit } = await mountProfile()
    expect(value('Área de interés')).toBe('Tecnología')

    await click('Editar perfil')
    expect(field('Área de interés').element.value).toBe('')
    expect(description('Área de interés')).toBe(
      'Tenías «Tecnología», que ya no está en la lista. Elige otra.',
    )
    await submit()

    expect(saveOwnProfile).toHaveBeenCalledTimes(1)
  })

  it('mientras guarda no deja escribir, sin perder el foco ni lo escrito', async () => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const { main, click, field, submit } = await mountProfile()
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    await field('Comuna').setValue('')
    field('Sobre ti').element.focus()
    // A field loses the focus when it is disabled, which jsdom does not do. A select has nothing else.
    const locked = () =>
      main
        .get('form')
        .findAll<HTMLInputElement>('input, textarea, select')
        .map(({ element }) =>
          element.matches('select') ? element.disabled : element.readOnly && !element.disabled,
        )
    expect(locked()).not.toContain(true)

    await submit()
    expect(locked()).not.toContain(false)
    expect(document.activeElement).toBe(field('Sobre ti').element)

    answer.reject(OFFLINE)
    await flushPromises()
    expect(locked()).not.toContain(true)
    expect(field('Sobre ti').element.value).toBe('Otro texto')
    expect(field('Comuna').element.value).toBe('')
  })

  it.each([
    ['con clic en el botón, el foco vuelve a él', 'Guardar perfil'],
    ['con Enter en un campo, el foco sigue en ese campo', 'Nombre *'],
    ['y la persona ya lo movió, no se lo quita', 'menú'],
  ])('si falla el guardado %s', async (_case, where) => {
    const answer = deferred<CandidateProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const { main, click, button, field, submit } = await mountProfile()
    await click('Editar perfil')
    const save = button('Guardar perfil')!.element
    const link = document.querySelector<HTMLElement>('nav a')!
    if (where === 'Nombre *') field(where).element.focus()
    else save.focus()
    await submit()
    if (where === 'menú') link.focus()
    // As a browser does with a button that gets disabled.
    if (where === 'Guardar perfil') save.blur()

    answer.reject(OFFLINE)
    await flushPromises()
    const expected = { 'Guardar perfil': save, 'Nombre *': field('Nombre *').element, menú: link }
    expect(document.activeElement).toBe(expected[where as keyof typeof expected])
    // Next to the button, which can be off screen.
    expect(scrollIntoView.mock.contexts).toEqual([main.get('[role="alert"]').element])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })
})

describe('salir con el perfil a medio escribir', () => {
  const answer = (discard: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(discard)
  const reload = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented ? 'pregunta' : 'recarga'
  }

  beforeEach(() => {
    // The next screens ask for their data: they stay loading.
    vi.stubGlobal('fetch', () => new Promise(() => {}))
  })

  it('pregunta antes de ir a otra pantalla', async () => {
    const confirm = answer(false)
    const { router, click, field } = await mountProfile()
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledExactlyOnceWith('¿Descartar lo que escribiste?')
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
    expect(field('Sobre ti').element.value).toBe('Otro texto')

    confirm.mockReturnValue(true)
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('pregunta antes de recargar, y ya no después de salir', async () => {
    const { click, field, leave } = await mountProfile()
    await click('Editar perfil')
    expect(reload()).toBe('recarga')

    await field('Sobre ti').setValue('Otro texto')
    expect(reload()).toBe('pregunta')
    leave()
    expect(reload()).toBe('recarga')
  })

  it.each([
    ['sin cambios', async () => {}],
    [
      'si ya no hay sesión',
      async ({ field }: Awaited<ReturnType<typeof mountProfile>>) => {
        await field('Sobre ti').setValue('Otro texto')
        useAuthStore().user = null
      },
    ],
  ])('%s no pregunta', async (_case, prepare) => {
    const confirm = answer(false)
    const screen = await mountProfile()
    await screen.click('Editar perfil')
    await prepare(screen)

    expect(reload()).toBe('recarga')
    await screen.router.push('/candidato/postulaciones')
    await flushPromises()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('mientras guarda pregunta al recargar, que corta el envío, pero no al salir', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(new Promise(() => {}))
    const confirm = answer(false)
    const { router, click, field, submit } = await mountProfile()
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    await submit()

    expect(reload()).toBe('pregunta')
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('si el destino lleva a otra pantalla, pregunta una sola vez', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const auth = useAuthStore()
    auth.accessToken = 'token'
    router.beforeEach(createAuthGuard(auth))
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    await router.push('/ingresar')

    expect(router.currentRoute.value.name).toBe('candidate.home')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('si ya aceptó, no pregunta de nuevo mientras baja la otra pantalla, salvo que falle', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const first = deferred<never>()
    const second = deferred<never>()
    router.addRoute({ path: '/lenta', component: () => first.promise })
    router.addRoute({ path: '/otra', component: () => second.promise })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    const arrivals = [router.push('/lenta').catch(() => 'falló')]
    await flushPromises()
    expect(reload()).toBe('recarga')
    arrivals.push(router.push('/otra').catch(() => 'falló'))
    await flushPromises()
    // The one that was replaced says nothing about the one on its way.
    first.reject(new Error('offline'))
    await flushPromises()
    expect(reload()).toBe('recarga')
    expect(confirm).toHaveBeenCalledTimes(1)

    second.reject(new Error('offline'))
    await Promise.all(arrivals)
    expect(field('Sobre ti').element.value).toBe('Otro texto')
    expect(reload()).toBe('pregunta')
    confirm.mockReturnValue(false)
    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
  })

  it('si aceptó y eligió otra pantalla, la primera al terminar de bajar no hace que pregunte de nuevo', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const first = deferred<{ template: string }>()
    router.addRoute({ path: '/lenta', component: () => first.promise })
    router.addRoute({ path: '/otra', component: () => new Promise<never>(() => {}) })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    const canceled = router.push('/lenta')
    await flushPromises()
    void router.push('/otra')
    await flushPromises()

    first.resolve({ template: '<p />' })
    await canceled
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
    expect(reload()).toBe('recarga')
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('si aceptó y se arrepiente volviendo a tocar Perfil, protege otra vez lo escrito', async () => {
    answer(true)
    const { router, click, field } = await mountProfile()
    router.addRoute({ path: '/lenta', component: () => new Promise<never>(() => {}) })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    void router.push('/lenta')
    await flushPromises()

    await router.push('/candidato/perfil')

    expect(reload()).toBe('pregunta')
  })
})

describe('salir mientras se guarda el perfil', () => {
  const FAILED = 'No guardamos tu perfil. No pudimos conectar con el servidor.'

  async function mountSaving() {
    const answer = deferred<CandidateProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const screen = await mountProfile()
    await screen.click('Editar perfil')
    await screen.submit()
    return { ...screen, answer }
  }

  it('si falla, lo avisa', async () => {
    const { leave, answer } = await mountSaving()
    leave()
    answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toMatchObject([{ kind: 'error', message: FAILED }])
  })

  it('si falla mientras la otra pantalla se descarga, lo avisa al llegar', async () => {
    const { router, answer } = await mountSaving()
    const download = deferred<{ template: string }>()
    router.addRoute({ path: '/lenta', component: () => download.promise })
    const arrival = router.push('/lenta')
    await flushPromises()

    answer.reject(OFFLINE)
    await flushPromises()
    expect(toasts.value).toEqual([])

    download.resolve({ template: '<p />' })
    await arrival
    await flushPromises()
    expect(toasts.value).toMatchObject([{ kind: 'error', message: FAILED }])
  })

  it.each(['falla', 'sale bien'])('si %s con otra sesión ya abierta, no avisa', async (result) => {
    const { leave, answer } = await mountSaving()
    leave()
    startNewSession()
    if (result === 'falla') answer.reject(OFFLINE)
    else answer.resolve(PROFILE)
    await flushPromises()

    expect(toasts.value).toEqual([])
  })
})

describe('salir con el perfil a medio escribir', () => {
  const answer = (discard: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(discard)
  const reload = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented ? 'pregunta' : 'recarga'
  }

  beforeEach(() => {
    // The next screens ask for their data: they stay loading.
    vi.stubGlobal('fetch', () => new Promise(() => {}))
  })

  it('pregunta antes de ir a otra pantalla', async () => {
    const confirm = answer(false)
    const { router, click, field } = await mountProfile()
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledExactlyOnceWith('¿Descartar lo que escribiste?')
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
    expect(field('Sobre ti').element.value).toBe('Otro texto')

    confirm.mockReturnValue(true)
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('pregunta antes de recargar, y ya no después de salir', async () => {
    const { click, field, leave } = await mountProfile()
    await click('Editar perfil')
    expect(reload()).toBe('recarga')

    await field('Sobre ti').setValue('Otro texto')
    expect(reload()).toBe('pregunta')
    leave()
    expect(reload()).toBe('recarga')
  })

  it.each([
    ['sin cambios', async () => {}],
    [
      'si ya no hay sesión',
      async ({ field }: Awaited<ReturnType<typeof mountProfile>>) => {
        await field('Sobre ti').setValue('Otro texto')
        useAuthStore().user = null
      },
    ],
  ])('%s no pregunta', async (_case, prepare) => {
    const confirm = answer(false)
    const screen = await mountProfile()
    await screen.click('Editar perfil')
    await prepare(screen)

    expect(reload()).toBe('recarga')
    await screen.router.push('/candidato/postulaciones')
    await flushPromises()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('mientras guarda pregunta al recargar, que corta el envío, pero no al salir', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(new Promise(() => {}))
    const confirm = answer(false)
    const { router, click, field, submit } = await mountProfile()
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    await submit()

    expect(reload()).toBe('pregunta')
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('si el destino lleva a otra pantalla, pregunta una sola vez', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const auth = useAuthStore()
    auth.accessToken = 'token'
    router.beforeEach(createAuthGuard(auth))
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    await router.push('/ingresar')

    expect(router.currentRoute.value.name).toBe('candidate.home')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('si ya aceptó, no pregunta de nuevo mientras baja la otra pantalla, salvo que falle', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const first = deferred<never>()
    const second = deferred<never>()
    router.addRoute({ path: '/lenta', component: () => first.promise })
    router.addRoute({ path: '/otra', component: () => second.promise })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')

    const arrivals = [router.push('/lenta').catch(() => 'falló')]
    await flushPromises()
    expect(reload()).toBe('recarga')
    arrivals.push(router.push('/otra').catch(() => 'falló'))
    await flushPromises()
    // The one that was replaced says nothing about the one on its way.
    first.reject(new Error('offline'))
    await flushPromises()
    expect(reload()).toBe('recarga')
    expect(confirm).toHaveBeenCalledTimes(1)

    second.reject(new Error('offline'))
    await Promise.all(arrivals)
    expect(field('Sobre ti').element.value).toBe('Otro texto')
    expect(reload()).toBe('pregunta')
    confirm.mockReturnValue(false)
    await router.push('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
  })

  it('si aceptó y eligió otra pantalla, la primera al terminar de bajar no hace que pregunte de nuevo', async () => {
    const confirm = answer(true)
    const { router, click, field } = await mountProfile()
    const first = deferred<{ template: string }>()
    router.addRoute({ path: '/lenta', component: () => first.promise })
    router.addRoute({ path: '/otra', component: () => new Promise<never>(() => {}) })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    const canceled = router.push('/lenta')
    await flushPromises()
    void router.push('/otra')
    await flushPromises()

    first.resolve({ template: '<p />' })
    await canceled
    expect(router.currentRoute.value.path).toBe('/candidato/perfil')
    expect(reload()).toBe('recarga')
    await router.push('/candidato/postulaciones')
    expect(router.currentRoute.value.path).toBe('/candidato/postulaciones')
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('si aceptó y se arrepiente volviendo a tocar Perfil, protege otra vez lo escrito', async () => {
    answer(true)
    const { router, click, field } = await mountProfile()
    router.addRoute({ path: '/lenta', component: () => new Promise<never>(() => {}) })
    await click('Editar perfil')
    await field('Sobre ti').setValue('Otro texto')
    void router.push('/lenta')
    await flushPromises()

    await router.push('/candidato/perfil')

    expect(reload()).toBe('pregunta')
  })
})

describe('salir mientras se guarda el perfil', () => {
  const FAILED = 'No guardamos tu perfil. No pudimos conectar con el servidor.'

  async function mountSaving() {
    const answer = deferred<CandidateProfile>()
    vi.mocked(saveOwnProfile).mockReturnValue(answer.promise)
    const screen = await mountProfile()
    await screen.click('Editar perfil')
    await screen.submit()
    return { ...screen, answer }
  }

  it('si falla, lo avisa', async () => {
    const { leave, answer } = await mountSaving()
    leave()
    answer.reject(OFFLINE)
    await flushPromises()

    expect(toasts.value).toMatchObject([{ kind: 'error', message: FAILED }])
  })

  it('si falla mientras la otra pantalla se descarga, lo avisa al llegar', async () => {
    const { router, answer } = await mountSaving()
    const download = deferred<{ template: string }>()
    router.addRoute({ path: '/lenta', component: () => download.promise })
    const arrival = router.push('/lenta')
    await flushPromises()

    answer.reject(OFFLINE)
    await flushPromises()
    expect(toasts.value).toEqual([])

    download.resolve({ template: '<p />' })
    await arrival
    await flushPromises()
    expect(toasts.value).toMatchObject([{ kind: 'error', message: FAILED }])
  })

  it.each(['falla', 'sale bien'])('si %s con otra sesión ya abierta, no avisa', async (result) => {
    const { leave, answer } = await mountSaving()
    leave()
    startNewSession()
    if (result === 'falla') answer.reject(OFFLINE)
    else answer.resolve(PROFILE)
    await flushPromises()

    expect(toasts.value).toEqual([])
  })
})

describe('el botón Atrás de Android mientras se edita', () => {
  const pressBack = async () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    document.dispatchEvent(event)
    await flushPromises()
    // If nobody cancels it, native/start.ts goes to the previous page.
    return event.defaultPrevented ? 'se queda' : 'sale'
  }
  const answer = (discard: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(discard)

  beforeEach(() => {
    vi.mocked(isNative).mockReturnValue(true)
  })

  it('sin cambios vuelve a la ficha sin preguntar, y desde ahí sale', async () => {
    const confirm = answer(false)
    const { main, click } = await mountProfile()
    await click('Editar perfil')

    expect(await pressBack()).toBe('se queda')
    expect(main.find('form').exists()).toBe(false)
    expect(confirm).not.toHaveBeenCalled()
    expect(await pressBack()).toBe('sale')
  })

  it('con cambios pregunta antes de perderlos', async () => {
    const confirm = answer(false)
    const { main, click, field } = await mountProfile()
    await click('Editar perfil')
    await field('Nombre *').setValue('Otra')

    expect(await pressBack()).toBe('se queda')
    expect(confirm).toHaveBeenCalledWith('¿Descartar lo que escribiste?')
    expect(field('Nombre *').element.value).toBe('Otra')

    confirm.mockReturnValue(true)
    expect(await pressBack()).toBe('se queda')
    expect(main.get('h2').text()).toBe('Rocío Paredes')
  })

  it('mientras guarda no hace nada', async () => {
    vi.mocked(saveOwnProfile).mockReturnValue(new Promise(() => {}))
    const { main, click, submit } = await mountProfile()
    await click('Editar perfil')
    await submit()

    expect(await pressBack()).toBe('se queda')
    expect(main.find('form').exists()).toBe(true)
  })

  it('en el primer perfil no hay ficha detrás: sale, y pregunta una sola vez si ya escribió', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    vi.mocked(getOwnProfile).mockRejectedValue(NOT_FOUND)
    const confirm = answer(false)
    const { router, field } = await mountProfile('/candidato/postulaciones')
    await router.push('/candidato/perfil')
    await flushPromises()
    const path = () => router.currentRoute.value.path
    // As native/start.ts does.
    const goBack = async () => {
      if ((await pressBack()) === 'sale') router.back()
      await flushPromises()
    }

    await field('Nombre *').setValue('Rocío')
    await goBack()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(path()).toBe('/candidato/perfil')
    expect(field('Nombre *').element.value).toBe('Rocío')

    confirm.mockReturnValue(true)
    await goBack()
    expect(confirm).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(path()).toBe('/candidato/postulaciones'))
  })

  it('en el navegador Escape no cierra el formulario', async () => {
    vi.mocked(isNative).mockReturnValue(false)
    const { main, click } = await mountProfile()
    await click('Editar perfil')
    expect(await pressBack()).toBe('sale')
    expect(main.find('form').exists()).toBe(true)
  })
})
